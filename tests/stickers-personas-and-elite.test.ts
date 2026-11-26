import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { createDefaultGroupConfig } from '../BE/config/defaults.js';
import type { GroupRecord } from '../BE/services/whatsapp/groupHelper.js';

vi.mock('../BE/repositories/reportsRepository.js', () => ({
  reportsRepository: {
    getMemberTrustScore: vi.fn(async () => 40),
    adjustMemberTrustScore: vi.fn(async (_t: string, _g: string, _m: string, delta: number) =>
      Math.max(0, Math.min(100, 40 + delta))
    ),
  },
}));

vi.mock('../BE/services/whatsapp/sendQueue.js', () => ({
  sendQueue: {
    sendHumanizedText: vi.fn(async () => {}),
  },
}));

vi.mock('../BE/services/audit/logService.js', () => ({
  logService: {
    record: vi.fn(async () => {}),
  },
}));

import {
  renderStyledStickerWebp,
  resolveStickerModelStyle,
  STICKER_MODEL_CATALOG,
  VISUAL_STYLE_PROMPTS,
} from '../BE/services/ai/aiAvatarService.js';
import { mediaStickerToolsService } from '../BE/services/whatsapp/mediaStickerToolsService.js';
import { entryCaptchaService } from '../BE/services/whatsapp/entryCaptchaService.js';
import { trustScoreService } from '../BE/services/whatsapp/trustScoreService.js';
import { fridayEngine } from '../BE/services/ai/fridayEngine.js';

describe('Wave 3 & Wave 6: 12 Modelos de Figurinhas, Áudio/Quote/ATTP, Captcha Anti-Bot, Anti-Scam e Descrição Local', () => {
  it('cataloga 12 modelos (9 gratuitos 0-tokens + 3 IA generativa), 10 estilos visuais de avatar e resolve aliases', () => {
    expect(STICKER_MODEL_CATALOG.length).toBe(12);
    const freeCount = STICKER_MODEL_CATALOG.filter((m) => m.category === 'local_free').length;
    const aiCount = STICKER_MODEL_CATALOG.filter((m) => m.category === 'ai_generative').length;
    expect(freeCount).toBe(9);
    expect(aiCount).toBe(3);
    expect(Object.keys(VISUAL_STYLE_PROMPTS).length).toBe(10);

    expect(resolveStickerModelStyle('neon')).toBe('neon_cyber');
    expect(resolveStickerModelStyle('meme')).toBe('meme_impact');
    expect(resolveStickerModelStyle('chibi')).toBe('chibi_3d');
    expect(resolveStickerModelStyle('brat')).toBe('brat_aesthetic');
    expect(resolveStickerModelStyle('redondo')).toBe('minimal_badge');
    expect(resolveStickerModelStyle('polaroid')).toBe('polaroid_retro');
    expect(resolveStickerModelStyle('quote')).toBe('quote_card');
    expect(resolveStickerModelStyle('audio')).toBe('audio_wave');
    expect(resolveStickerModelStyle('musica')).toBe('spotify_music');
  });

  it('renderiza figurinhas WebP válidas (512x512) nos 9 estilos locais 0-tokens + Audio Waveform + ATTP + PNG (!toimg)', async () => {
    const samplePng = await sharp({
      create: { width: 256, height: 256, channels: 4, background: { r: 16, g: 185, b: 129, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const localStyles = [
      'die_cut_clean',
      'meme_impact',
      'neon_cyber',
      'minimal_badge',
      'brat_aesthetic',
      'polaroid_retro',
      'quote_card',
      'audio_wave',
      'spotify_music',
    ] as const;

    for (const style of localStyles) {
      const out = await renderStyledStickerWebp({
        inputBuffer: style === 'brat_aesthetic' ? null : samplePng,
        style,
        captionText:
          style === 'meme_impact'
            ? 'TOPO|RODAPÉ'
            : style === 'spotify_music'
              ? 'Bohemian Rhapsody|Queen'
              : 'NEXUSWA',
        authorName: 'Alessandro',
        audioDurationSec: 7,
      });
      expect(out.styleUsed).toBe(style);
      expect(out.usedAi).toBe(false);
      expect(out.webp.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(out.webp.subarray(8, 12).toString('ascii')).toBe('WEBP');
    }

    // Audio Waveform Sticker (animado com ffmpeg ou estático fallback)
    const waveOut = await mediaStickerToolsService.createAnimatedAudioWaveformStickerWebp({
      authorName: 'Alessandro',
      captionText: 'Fala galera do grupo!',
      durationSec: 6,
      bars: new Array(24).fill(60),
      avatarBuffer: samplePng,
      exifMeta: { packName: 'Falantes', authorName: 'NexusWA' },
    });
    expect(waveOut.webp.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(waveOut.webp.subarray(8, 12).toString('ascii')).toBe('WEBP');

    // ATTP RGB Neon Sticker
    const attpOut = await mediaStickerToolsService.createAnimatedAttpStickerWebp('NEXUSWA TOP', {
      packName: 'RGB',
      authorName: 'NexusWA',
    });
    expect(attpOut.webp.subarray(0, 4).toString('ascii')).toBe('RIFF');

    // !toimg: WebP -> PNG válido
    const pngOut = await mediaStickerToolsService.stickerWebpToPngBuffer(waveOut.webp);
    const pngMeta = await sharp(pngOut).metadata();
    expect(pngMeta.format).toBe('png');
    expect(pngMeta.width).toBe(512);
  });

  it('gera e valida Captcha Anti-Bot matemático 0-tokens na entrada do grupo', async () => {
    const cfg = createDefaultGroupConfig();
    cfg.entryCaptcha = { enabled: true, mode: 'math', timeoutSeconds: 180, actionOnFail: 'warn_only' };
    const group: GroupRecord = {
      id: 'g-cap-1',
      tenantId: 't-cap',
      groupJid: 'g-cap@g.us',
      communityId: null,
      communityName: null,
      adminGroupJid: null,
      name: 'Grupo Captcha',
      description: '',
      participantsCount: 10,
      assignedInstanceId: 'inst-1',
      botIsAdmin: true,
      config: cfg,
      lastNightState: 'open',
    };
    const sock: any = { sendMessage: vi.fn(async () => {}) };

    const challenge = await entryCaptchaService.issueChallenge({
      tenantId: 't-cap',
      instanceId: 'inst-1',
      sock,
      group,
      memberJid: '5511900001111@s.whatsapp.net',
      memberName: 'Novo Membro',
    });
    expect(challenge).not.toBeNull();
    expect(entryCaptchaService.hasPendingChallenge('t-cap', 'g-cap@g.us', '5511900001111@s.whatsapp.net')).toBe(true);

    const wrong = await entryCaptchaService.tryVerifyIncoming({
      tenantId: 't-cap',
      instanceId: 'inst-1',
      sock,
      group,
      senderJid: '5511900001111@s.whatsapp.net',
      msg: { key: { id: 'm-w' } },
      text: '9999',
    });
    expect(wrong.passed).toBe(false);

    const ok = await entryCaptchaService.tryVerifyIncoming({
      tenantId: 't-cap',
      instanceId: 'inst-1',
      sock,
      group,
      senderJid: '5511900001111@s.whatsapp.net',
      msg: { key: { id: 'm-ok' } },
      text: challenge!.expectedAnswer,
    });
    expect(ok.handled).toBe(true);
    expect(ok.passed).toBe(true);
    expect(entryCaptchaService.hasPendingChallenge('t-cap', 'g-cap@g.us', '5511900001111@s.whatsapp.net')).toBe(false);
  });

  it('detecta golpe financeiro clássico e encurtador suspeito com Anti-Scam 0-tokens', async () => {
    const cfg = createDefaultGroupConfig();
    cfg.antiScam = { enabled: true, blockShorteners: true, minTrustScoreForLinks: 50, penalty: 'delete_warn' };

    const scam = await trustScoreService.analyzeMessageForScam({
      tenantId: 't-scam',
      groupJid: 'g-scam@g.us',
      memberJid: '5511955550000@s.whatsapp.net',
      text: 'URUBU DO PIX! Envie R$ 50 e receba R$ 500 hoje mesmo!',
      config: cfg,
      isAdmin: false,
    });
    expect(scam.flagged).toBe(true);
    expect(scam.severity).toBe('high');

    const shortener = await trustScoreService.analyzeMessageForScam({
      tenantId: 't-scam',
      groupJid: 'g-scam@g.us',
      memberJid: '5511955550000@s.whatsapp.net',
      text: 'Clique aqui: https://bit.ly/promo-secreta',
      config: cfg,
      isAdmin: false,
    });
    expect(shortener.flagged).toBe(true);

    const clean = await trustScoreService.analyzeMessageForScam({
      tenantId: 't-scam',
      groupJid: 'g-scam@g.us',
      memberJid: '5511955550000@s.whatsapp.net',
      text: 'Bom dia pessoal, tudo bem por aqui?',
      config: cfg,
      isAdmin: false,
    });
    expect(clean.flagged).toBe(false);
  });

  it('gera descrição estruturada 0-tokens para todos os estilos de grupo', async () => {
    const res = await fridayEngine.generateGroupDescription({
      tenantId: 't-desc',
      groupName: 'Clube Dev Nexus',
      communityName: 'Nexus Comunidade',
      style: 'comunidade_vip',
      presentationMinutes: 60,
      nightSchedule: 'Fecha 23:00 • Abre 07:00',
      mode: 'local',
    });
    expect(res.source).toBe('local');
    expect(res.description).toContain('CLUBE DEV NEXUS');
    expect(res.description).toContain('!menu');
    expect(res.description).toContain('60 min');
  });
});
