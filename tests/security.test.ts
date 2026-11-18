import { describe, expect, it } from 'vitest';
import QRCode from 'qrcode';
import request from 'supertest';
import { cryptoService } from '../BE/services/security/cryptoService.js';
import {
  computeTotpCode,
  generateTotpSecret,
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
  it('gera segredo Base32 e valida codigo de 6 digitos dentro da janela', () => {
    const secret = generateTotpSecret();
    expect(secret.length).toBeGreaterThanOrEqual(24);
    const code = computeTotpCode(secret, 0);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '00000')).toBe(false);
    expect(verifyTotpCode(generateTotpSecret(), code)).toBe(false);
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
