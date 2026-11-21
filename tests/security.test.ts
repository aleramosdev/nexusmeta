import { describe, expect, it, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import request from 'supertest';
import { parseSqlUtcDate, toSqlUtcDate } from '../BD/adapters/SqlDialectHelper.js';
import { authController } from '../BE/controllers/authController.js';
import { authRepository } from '../BE/repositories/authRepository.js';
import { emailService } from '../BE/services/emailService.js';
import { cryptoService } from '../BE/services/security/cryptoService.js';
import {
  computeTotpCode,
  generateTotpSecret,
  hashOneTimeToken,
  verifyTotpCode,
} from '../BE/services/security/totpService.js';
import { scanBufferForQrCode } from '../BE/services/security/qrScannerService.js';
import { scoreChunkRelevance, tokenizePtBr } from '../BE/services/ai/knowledgeService.js';
import { buildCsvDocument, escapeCsvCell } from '../BE/services/audit/csvHelper.js';
import { createApp } from '../BE/server.js';

describe('CryptoService (AES-256-GCM + Hashing)', () => {
  it('criptografa com prefixo enc:v2: (HKDF), usa IVs unicos e descriptografa corretamente', () => {
    const secret = 'AIzaSyTestSecretKey_123456789';
    const enc1 = cryptoService.encrypt(secret);
    const enc2 = cryptoService.encrypt(secret);

    expect(enc1).toMatch(/^enc:v2:/);
    expect(enc2).toMatch(/^enc:v2:/);
    expect(enc1).not.toBe(enc2);
    expect(cryptoService.decrypt(enc1)).toBe(secret);
    expect(cryptoService.decrypt(enc2)).toBe(secret);
    expect(cryptoService.rotateCiphertextToV2(enc1)).toBe(enc1);
  });

  it('nao descriptografa payload adulterado', () => {
    const enc = cryptoService.encrypt('sk-live-secret')!;
    const tampered = `${enc.slice(0, -4)}AAAA`;
    expect(cryptoService.decrypt(tampered)).toBe('');
  });

  it('mascara chaves API e valida HMAC-SHA256 em tempo constante', () => {
    expect(cryptoService.maskKey('AIzaSy1234567890ABCD')).toBe('AIzaSy...ABCD');
    const sig = cryptoService.hmacSha256('my_secret', 'payload_json');
    expect(cryptoService.timingSafeEqualHex(sig, sig)).toBe(true);
    expect(cryptoService.timingSafeEqualHex(sig, 'deadbeef')).toBe(false);
  });
});

describe('TOTP 2FA Service (RFC 6238)', () => {
  it('gera segredo Base32 e valida codigo de 6 digitos dentro da janela de tolerancia', () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBeGreaterThanOrEqual(24);
    const code = computeTotpCode(secret, 0);
    const offsetCode = computeTotpCode(secret, 2);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, `${code.slice(0, 3)} ${code.slice(3)}`)).toBe(true);
    expect(verifyTotpCode(secret, offsetCode)).toBe(true);
    expect(verifyTotpCode(secret, '00000')).toBe(false);
    expect(verifyTotpCode(generateTotpSecret(), code)).toBe(false);
  });

  it('parseSqlUtcDate interpreta DATETIME SQL sem sufixo Z sempre como UTC', () => {
    const parsed = parseSqlUtcDate('2026-11-21 15:30:00');
    expect(parsed?.toISOString()).toBe('2026-11-21T15:30:00.000Z');
    expect(parseSqlUtcDate(null)).toBeNull();
  });

  it('impede ativar 2FA por e-mail sem codigo de teste confirmado e evita trava no login se SMTP falhar', async () => {
    const passHash = await bcrypt.hash('Secret123!', 4);
    const findByIdSpy = vi.spyOn(authRepository, 'findUserById').mockResolvedValue({
      id: 'u-2fa-1',
      username: 'tester',
      email: 'tester@example.com',
      name: 'Tester',
      password_hash: passHash,
      role: 'SUPER_ADMIN',
      tenant_id: 't-1',
      is_active: 1,
      two_factor_enabled: 0,
      two_factor_method: 'email',
      two_factor_secret: null,
      login_otp_hash: null,
      login_otp_expires_at: null,
    });
    const set2faSpy = vi.spyOn(authRepository, 'setTwoFactorEnabled').mockResolvedValue();
    const updateOtpSpy = vi.spyOn(authRepository, 'updateLoginOtp').mockResolvedValue();

    // 1) Tentar ativar 2FA por e-mail sem confirmar código -> deve falhar
    await expect(
      authController.toggleTwoFactor(
        {
          user: { userId: 'u-2fa-1', username: 'tester', email: 'tester@example.com', role: 'SUPER_ADMIN' },
          body: { enabled: true, method: 'email', currentPassword: 'Secret123!', code: '' },
        } as any,
        { json: vi.fn() } as any
      )
    ).rejects.toThrow(/Enviar Código de Teste/i);
    expect(set2faSpy).not.toHaveBeenCalled();

    // 2) Com OTP válido salvo -> deve ativar com sucesso
    const validOtp = '654321';
    findByIdSpy.mockResolvedValueOnce({
      id: 'u-2fa-1',
      username: 'tester',
      email: 'tester@example.com',
      name: 'Tester',
      password_hash: passHash,
      role: 'SUPER_ADMIN',
      tenant_id: 't-1',
      is_active: 1,
      two_factor_enabled: 0,
      two_factor_method: 'email',
      two_factor_secret: null,
      login_otp_hash: hashOneTimeToken(validOtp),
      login_otp_expires_at: toSqlUtcDate(new Date(Date.now() + 5 * 60_000)),
    });
    const toggleRes = { json: vi.fn() } as any;
    await authController.toggleTwoFactor(
      {
        user: { userId: 'u-2fa-1', username: 'tester', email: 'tester@example.com', role: 'SUPER_ADMIN' },
        body: { enabled: true, method: 'email', currentPassword: 'Secret123!', code: '654 321' },
      } as any,
      toggleRes
    );
    expect(set2faSpy).toHaveBeenCalledWith('u-2fa-1', true, 'email');
    expect(toggleRes.json).toHaveBeenCalledWith({
      success: true,
      twoFactorEnabled: true,
      twoFactorMethod: 'email',
    });

    // 3) Login com 2FA por e-mail quando SMTP falha e sem TOTP -> erro 503 claro
    const findIdentSpy = vi.spyOn(authRepository, 'findUserByIdentifier').mockResolvedValue({
      id: 'u-2fa-1',
      username: 'tester',
      email: 'tester@example.com',
      name: 'Tester',
      password_hash: passHash,
      role: 'SUPER_ADMIN',
      tenant_id: 't-1',
      is_active: 1,
      two_factor_enabled: 1,
      two_factor_method: 'email',
      two_factor_secret: null,
    });
    const emailSpy = vi
      .spyOn(emailService, 'sendMailDetailed')
      .mockResolvedValue({ ok: false, provider: 'google_smtp', error: 'Connection timeout' });

    await expect(
      authController.login(
        { body: { identifier: 'tester', password: 'Secret123!' }, headers: {}, ip: '127.0.0.1' } as any,
        { json: vi.fn() } as any
      )
    ).rejects.toMatchObject({ status: 503, code: 'EMAIL_DELIVERY_FAILED' });

    // 4) Login com 2FA por e-mail quando SMTP falha mas TOTP existe -> failover automático para TOTP
    findIdentSpy.mockResolvedValueOnce({
      id: 'u-2fa-1',
      username: 'tester',
      email: 'tester@example.com',
      name: 'Tester',
      password_hash: passHash,
      role: 'SUPER_ADMIN',
      tenant_id: 't-1',
      is_active: 1,
      two_factor_enabled: 1,
      two_factor_method: 'email',
      two_factor_secret: generateTotpSecret(),
    });
    const loginRes = { json: vi.fn() } as any;
    await authController.login(
      { body: { identifier: 'tester', password: 'Secret123!' }, headers: {}, ip: '127.0.0.1' } as any,
      loginRes
    );
    expect(loginRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        requires2FA: true,
        twoFactorMethod: 'totp',
        notice: expect.stringMatching(/App Autenticador/i),
      })
    );

    findByIdSpy.mockRestore();
    findIdentSpy.mockRestore();
    set2faSpy.mockRestore();
    updateOtpSpy.mockRestore();
    emailSpy.mockRestore();
  });
});

describe('Offline QR Scanner (Zero AI Tokens)', () => {
  it('decodifica link oculto dentro de imagem PNG sem chamar IA externa', async () => {
    const inviteUrl = 'https://chat.whatsapp.com/TestInviteNexusWA2026';
    const pngBuffer = await QRCode.toBuffer(inviteUrl, { type: 'png', width: 320, margin: 2 });
    const decoded = await scanBufferForQrCode(pngBuffer);
    expect(decoded).toBe(inviteUrl);
  });

  it('retorna null com seguranca para buffer vazio ou invalido', async () => {
    expect(await scanBufferForQrCode(Buffer.from('not-an-image'))).toBeNull();
    expect(await scanBufferForQrCode(Buffer.alloc(0))).toBeNull();
  });
});

describe('Knowledge RAG PT-BR & CSV Helper', () => {
  it('tokeniza removendo acentos e stopwords e pontua trecho mais relevante', () => {
    const qTokens = tokenizePtBr('Qual o preço da assinatura mensal para o grupo?');
    expect(qTokens).toContain('preco');
    expect(qTokens).toContain('assinatura');
    expect(qTokens).not.toContain('para');

    const sRelevant = scoreChunkRelevance(qTokens, 'Plano mensal da comunidade custa R$ 49,90.', true);
    const sUnrelated = scoreChunkRelevance(qTokens, 'Horário de funcionamento da padaria aos domingos.', false);
    expect(sRelevant).toBeGreaterThan(sUnrelated);
  });

  it('gera CSV compativel com Excel PT-BR (BOM UTF-8 + separador ponto-e-virgula)', () => {
    expect(escapeCsvCell('Olá "Mundo"\nLinha 2')).toBe('"Olá ""Mundo"" Linha 2"');
    const csv = buildCsvDocument(['Nome', 'Status'], [['Maria;Silva', 'Ativo']]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Nome";"Status"');
    expect(csv).toContain('"Maria;Silva";"Ativo"');
  });
});

describe('HTTP API Guards & Endpoints (Supertest)', () => {
  const app = createApp();

  it('GET /api/health responde status:ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('POST /api/auth/register bloqueia auto-cadastro com 403', async () => {
    const res = await request(app).post('/api/auth/register').send({ email: 'a@b.com', password: '123' });
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it('rotas privadas exigem token JWT (401)', async () => {
    const [meRes, credRes, ragRes] = await Promise.all([
      request(app).get('/api/auth/me'),
      request(app).get('/api/credentials'),
      request(app).get('/api/ai/knowledge'),
    ]);
    expect(meRes.status).toBe(401);
    expect(credRes.status).toBe(401);
    expect(ragRes.status).toBe(401);
  });

  it('rota inexistente sob /api/* retorna 404 estruturado', async () => {
    const res = await request(app).get('/api/rota-que-nao-existe-999');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
