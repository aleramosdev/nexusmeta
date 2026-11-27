import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { isHighQuotaFreeModel } from '../BE/services/ai/aiProviderCatalog.js';
import {
  parseGeminiRateLimitError,
  secondsUntilPacificMidnight,
} from '../BE/services/ai/aiRouterService.js';
import { GEMINI_NATURAL_VOICES } from '../BE/services/ai/voiceTtsService.js';
import { DEFAULT_SYSTEM_COMMANDS } from '../BE/services/whatsapp/commandService.js';
import { mediaDownloadService } from '../BE/services/whatsapp/mediaDownloadService.js';
import {
  formatFriendlyMemberLabel,
  mediaStickerToolsService,
  normalizeFancyUnicodeForSvg,
} from '../BE/services/whatsapp/mediaStickerToolsService.js';

const execFileAsync = promisify(execFile);

describe('v7 — !fga, Voz Gemini 3.8 Live/Opus, Rate Limit RPD/RPM, Cartões HD & MCP AI Studio', () => {
  it('registra !fga (e aliases) em saudio sem nenhuma colisão nos 144 comandos', () => {
    const saudio = DEFAULT_SYSTEM_COMMANDS.find((c) => c.commandKey === 'saudio');
    expect(saudio).toBeTruthy();
    expect(saudio?.aliases).toContain('fga');
    expect(saudio?.aliases).toContain('figa');
    expect(saudio?.aliases).toContain('fgaudio');

    const seen = new Map<string, string>();
    const collisions: string[] = [];
    for (const cmd of DEFAULT_SYSTEM_COMMANDS) {
      for (const trig of [cmd.triggerName, ...(cmd.aliases || [])]) {
        const k = trig.toLowerCase();
        if (seen.has(k) && seen.get(k) !== cmd.commandKey) {
          collisions.push(`${k}: ${seen.get(k)} vs ${cmd.commandKey}`);
        }
        seen.set(k, cmd.commandKey);
      }
    }
    expect(collisions).toEqual([]);
  });

  it('converte timestamp MM:SS e HH:MM:SS corretamente para !fga <link> <tempo>', () => {
    expect(mediaDownloadService.parseTimestampToSeconds('0:45')).toBe(45);
    expect(mediaDownloadService.parseTimestampToSeconds('1:30')).toBe(90);
    expect(mediaDownloadService.parseTimestampToSeconds('1:02:05')).toBe(3725);
    expect(mediaDownloadService.parseTimestampToSeconds('invalido')).toBeNull();
  });

  it('separa corretamente erro 429 RPD diário (retryDelay > 300s / PerDay) de RPM curto e 503', () => {
    const realRailwayRpdError = new Error(
      JSON.stringify({
        error: {
          code: 429,
          message: 'You exceeded your current quota... limit: 20, model: gemini-3.8-flash, Generate content requests per day limit exceeded on Free Tier.',
          status: 'RESOURCE_EXHAUSTED',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
              violations: [
                {
                  quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests',
                  quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier',
                  quotaValue: '20',
                },
              ],
            },
            {
              '@type': 'type.googleapis.com/google.rpc.RetryInfo',
              retryDelay: '57273s',
            },
          ],
        },
      })
    );

    const parsedRpd = parseGeminiRateLimitError(realRailwayRpdError);
    expect(parsedRpd.kind).toBe('rpd_exhausted');
    expect(parsedRpd.quotaLimit).toBe(20);
    expect(parsedRpd.cooldownSeconds).toBeGreaterThanOrEqual(1800);
    expect(parsedRpd.cooldownSeconds).toBeLessThanOrEqual(18 * 3600);

    const rpmErr = new Error('429 RESOURCE_EXHAUSTED: RequestsPerMinute exceeded, retryDelay: "42s"');
    const parsedRpm = parseGeminiRateLimitError(rpmErr);
    expect(parsedRpm.kind).toBe('rpm_limit');
    expect(parsedRpm.cooldownSeconds).toBeGreaterThanOrEqual(65);
    expect(parsedRpm.cooldownSeconds).toBeLessThanOrEqual(300);

    const err503 = new Error('503 UNAVAILABLE: This model is currently experiencing high demand.');
    const parsed503 = parseGeminiRateLimitError(err503);
    expect(parsed503.kind).toBe('overloaded_503');
    expect(parsed503.cooldownSeconds).toBe(45);

    expect(secondsUntilPacificMidnight()).toBeGreaterThanOrEqual(120);
    expect(isHighQuotaFreeModel('gemini', 'gemini-3.5-flash-lite')).toBe(true);
    expect(isHighQuotaFreeModel('gemini', 'gemma-4-31b-it')).toBe(true);
    expect(isHighQuotaFreeModel('gemini', 'gemma-4-26b-a4b-it')).toBe(true);
    expect(isHighQuotaFreeModel('gemini', 'gemini-3.8-flash')).toBe(false);
    expect(isHighQuotaFreeModel('groq', 'llama-3.3-70b-versatile')).toBe(true);
  });

  it('expõe catálogo de vozes humanas naturais selecionáveis no sistema para Gemini 3.8 Live / TTS', () => {
    const ids = GEMINI_NATURAL_VOICES.map((v) => v.id);
    expect(ids).toContain('Aoede');
    expect(ids).toContain('Kore');
    expect(ids).toContain('Puck');
    expect(ids).toContain('Fenrir');
    expect(ids.length).toBeGreaterThanOrEqual(8);
  });

  it('normaliza nomes em fontes Unicode decorativas (Fraktur) e formata telefone/membro sem quadrados □□□', () => {
    expect(normalizeFancyUnicodeForSvg('𝕻𝖎𝖙𝖆𝖈𝖔𝖘 𝕬𝖗𝖈𝖆𝖓𝖆 𝕺𝖇𝖘𝖈𝖚𝖗𝖆')).toBe('Pitacos Arcana Obscura');
    expect(normalizeFancyUnicodeForSvg('𝕯𝖎𝖛𝖚𝖑𝖌𝖆çã𝖔 𝖉𝖊 𝕷𝖎𝖓𝖐𝖘')).toBe('Divulgação de Links');
    expect(formatFriendlyMemberLabel('', '5521987654321@s.whatsapp.net')).toBe('+55 (21) 98765-4321');
    expect(formatFriendlyMemberLabel('1984756129384756', '1984756129384756@lid')).toBe('Novo Membro');
  });

  it('renderiza Cartão Editorial HD de Boas-Vindas (1200x520) e Ficha de Apresentação (1200x560) com avatar real', async () => {
    const fakePhoto = await sharp({
      create: { width: 256, height: 256, channels: 4, background: { r: 124, g: 58, b: 237, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const welcomePng = await mediaStickerToolsService.generateWelcomeCardPng({
      mode: 'welcome',
      memberName: 'Mariana Silva',
      groupName: '𝕻𝖎𝖙𝖆𝖈𝖔𝖘 𝕬𝖗𝖈𝖆𝖓𝖆 𝕺𝖇𝖘𝖈𝖚𝖗𝖆',
      participantsCount: 184,
      theme: 'arcane',
      memberAvatarBuffer: fakePhoto,
      groupAvatarBuffer: fakePhoto,
      presentationMinutes: 120,
    });
    const wMeta = await sharp(welcomePng).metadata();
    expect(wMeta.width).toBe(1200);
    expect(wMeta.height).toBe(520);
    expect(welcomePng.length).toBeGreaterThan(10_000);

    const presPng = await mediaStickerToolsService.generatePresentationApprovedCardPng({
      memberName: 'Mariana Silva',
      groupName: '𝕻𝖎𝖙𝖆𝖈𝖔𝖘 𝕬𝖗𝖈𝖆𝖓𝖆 𝕺𝖇𝖘𝖈𝖚𝖗𝖆',
      presentationText: 'Olá! Sou Mariana, tenho 28 anos, moro em Niterói - RJ e vim trocar experiências e estudar com vocês.',
      participantsCount: 184,
      theme: 'emerald',
      memberAvatarBuffer: fakePhoto,
      groupAvatarBuffer: fakePhoto,
    });
    const pMeta = await sharp(presPng).metadata();
    expect(pMeta.width).toBe(1200);
    expect(pMeta.height).toBe(560);
    expect(presPng.length).toBeGreaterThan(10_000);
  });

  it('MCP oficial Google AI Studio responde JSON-RPC 2.0 (initialize, tools/list, rate_limit_advisor)', async () => {
    const scriptPath = path.resolve(
      process.cwd(),
      '.agents/skills/google-ai-studio-mcp/scripts/google-ai-studio-mcp.mjs'
    );
    expect(fs.existsSync(scriptPath)).toBe(true);

    const mcpUrl = pathToFileURL(scriptPath).href;
    const mcpMod: any = await import(/* @vite-ignore */ mcpUrl);
    const tools = mcpMod.listTools();
    const names = tools.map((t: any) => t.name);
    expect(names).toContain('ai_studio_check_auth');
    expect(names).toContain('ai_studio_list_projects');
    expect(names).toContain('ai_studio_list_keys');
    expect(names).toContain('ai_studio_get_key_string');
    expect(names).toContain('ai_studio_create_gemini_key');
    expect(names).toContain('ai_studio_test_key_and_models');
    expect(names).toContain('ai_studio_sync_to_nexuswa');

    const payload = mcpMod.buildCreateGeminiKeyPayload('NexusWA Prod');
    expect(payload.restrictions.apiTargets[0].service).toBe('generativelanguage.googleapis.com');

    const classified = mcpMod.classifyGeminiModelsList([
      { name: 'models/gemini-3.8-live', supportedGenerationMethods: ['bidiGenerateContent'] },
      { name: 'models/gemini-3.8-flash-lite-tts' },
      { name: 'models/gemini-3.5-flash-lite' },
      { name: 'models/gemma-4-31b-it' },
      { name: 'models/gemini-nano-banana-2.1' },
      { name: 'models/gemini-4-hydrogen' },
    ]);
    expect(classified.liveAudio).toContain('gemini-3.8-live');
    expect(classified.ttsSpeech).toContain('gemini-3.8-flash-lite-tts');
    expect(classified.highQuotaFree).toContain('gemini-3.5-flash-lite');
    expect(classified.highQuotaFree).toContain('gemma-4-31b-it');
    expect(classified.imageGen).toContain('gemini-nano-banana-2.1');
    expect(classified.chatFlagship).toContain('gemini-4-hydrogen');

    const advisor = await mcpMod.handleToolCall('ai_studio_rate_limit_advisor', {
      estimatedDailyMessages: 300,
      gcpProjectsCount: 1,
      hasBillingTier1: false,
    });
    expect(String(advisor.recommendedStrategy)).toContain('gemini-3.5-flash-lite');

    // Valida protocolo stdio real sem warnings no stdout
    const { stdout } = await execFileAsync(
      process.execPath,
      [
        '-e',
        `const { spawn } = require('node:child_process');
         const p = spawn(process.execPath, [${JSON.stringify(scriptPath)}, '--mcp-stdio']);
         let out = '';
         p.stdout.on('data', d => { out += d.toString(); if (out.split('\\n').filter(Boolean).length >= 2) { p.kill(); process.stdout.write(out); } });
         p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) + '\\n');
         p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }) + '\\n');`,
      ],
      { timeout: 10_000 }
    );
    const lines = stdout.trim().split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
    expect(lines[0]?.result?.serverInfo?.name).toBe('google-ai-studio-mcp');
    expect(Array.isArray(lines[1]?.result?.tools)).toBe(true);
    expect(lines[1]?.result?.tools.length).toBeGreaterThanOrEqual(10);
  });
});
