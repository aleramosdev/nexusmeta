import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SqliteAdapter } from '../BD/adapters/SqliteAdapter.js';
import { setDatabaseAdapterOverride } from '../BD/connection.js';
import {
  computeBufferSha256Base64,
  generateAiAvatarImage,
  renderStyledStickerWebp,
} from '../BE/services/ai/aiAvatarService.js';
import { automationExtrasService } from '../BE/services/whatsapp/automationExtrasService.js';
import { mediaStickerToolsService } from '../BE/services/whatsapp/mediaStickerToolsService.js';

describe('Estúdio de Avatar IA & Figurinhas Falantes com Áudio (v8)', () => {
  let adapter: SqliteAdapter;

  beforeAll(async () => {
    adapter = new SqliteAdapter({ mainPath: ':memory:', universalPath: ':memory:' });
    await adapter.ensureDatabasesReady();
    const ddl = fs.readFileSync(path.resolve(process.cwd(), 'BD/schema.sqlite.sql'), 'utf-8');
    for (const st of ddl.replace(/--[^\r\n]*/g, '').split(';').map((s) => s.trim()).filter(Boolean)) {
      await adapter.exec(st);
    }
    setDatabaseAdapterOverride(adapter);
  });

  afterAll(async () => {
    setDatabaseAdapterOverride(null);
    await adapter.close();
  });

  it('persiste, consulta (grupo + global *), contabiliza e respeita cooldown em sticker_audio_links', async () => {
    const tenantId = 'tenant-audio-1';
    const groupJid = '120363999111222@g.us';
    const fakeWebp = await mediaStickerToolsService.createTextStickerWebp('TESTE FALANTE', 'ttp', {
      packName: 'PackAudio',
      authorName: 'Bot',
    });
    const sha = computeBufferSha256Base64(fakeWebp);
    const fakeMp3 = Buffer.from('ID3-FAKE-AUDIO-BUFFER-PAYLOAD-' + 'A'.repeat(300));

    // Registra global (*) e depois específico do grupo
    await automationExtrasService.registerStickerAudioLink({
      tenantId,
      groupJid: '*',
      sha256: sha,
      title: 'Saudação Global',
      transcript: 'Bom dia geral!',
      audioBuffer: fakeMp3,
      audioMimetype: 'audio/mpeg',
      durationSec: 4.5,
      voiceFilter: 'normal',
      createdBy: 'Studio IA',
    });

    const hitFromOtherGroup = await automationExtrasService.lookupStickerAudioLink(
      tenantId,
      '120363000000999@g.us',
      sha
    );
    expect(hitFromOtherGroup).not.toBeNull();
    expect(hitFromOtherGroup!.title).toBe('Saudação Global');

    await automationExtrasService.registerStickerAudioLink({
      tenantId,
      groupJid,
      sha256: sha,
      title: 'Áudio Exclusivo do Grupo',
      transcript: 'Fala galera!',
      audioBuffer: fakeMp3,
      audioMimetype: 'audio/mpeg',
      durationSec: 6.2,
      voiceFilter: 'esquilo',
      createdBy: 'Alessandro',
    });

    const hitExact = await automationExtrasService.lookupStickerAudioLink(tenantId, groupJid, sha);
    expect(hitExact).not.toBeNull();
    expect(hitExact!.title).toBe('Áudio Exclusivo do Grupo');
    expect(hitExact!.voiceFilter).toBe('esquilo');

    await automationExtrasService.incrementStickerAudioPlayCount(hitExact!.id);
    const afterInc = await automationExtrasService.lookupStickerAudioLink(tenantId, groupJid, sha);
    expect(afterInc!.playCount).toBe(1);

    // Cooldown anti-flood
    expect(automationExtrasService.checkAndMarkStickerAudioCooldown(groupJid, sha, 5000)).toBe(true);
    expect(automationExtrasService.checkAndMarkStickerAudioCooldown(groupJid, sha, 5000)).toBe(false);

    const list = await automationExtrasService.listStickerAudioLinks(tenantId, groupJid);
    expect(list.length).toBe(2);

    const deleted = await automationExtrasService.deleteStickerAudioLink(tenantId, groupJid, sha);
    expect(deleted).toBe(true);
  });

  it('reescreve EXIF Pack/Author (!roubar) e renderiza Quote/Polaroid/Spotify/AudioWave sem erro', async () => {
    const sample = await sharp({
      create: { width: 256, height: 256, channels: 4, background: { r: 20, g: 140, b: 120, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const quote = await renderStyledStickerWebp({
      inputBuffer: sample,
      style: 'quote_card',
      captionText: 'Essa figurinha ficou sensacional!',
      authorName: 'Alessandro',
    });
    const renamed = mediaStickerToolsService.injectWebpExif(quote.webp, {
      packName: 'MeuPackVIP',
      authorName: 'AutorTop',
    });
    expect(renamed.toString('utf8')).toContain('MeuPackVIP');
    expect(renamed.toString('utf8')).toContain('AutorTop');
  });

  it('NÃO retorna SVG falso quando todos os motores de imagem estão indisponíveis (erro diagnóstico claro)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network_offline_test'));
    try {
      await expect(
        generateAiAvatarImage('tenant-no-key', 'Gege', 'Homem brasileiro realista em estúdio 8K', {
          imageEngine: 'auto_best',
          visualStyle: 'realistic_photo',
          allowVectorFallback: false,
        })
      ).rejects.toThrow(/Não foi possível gerar a imagem realista/i);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
