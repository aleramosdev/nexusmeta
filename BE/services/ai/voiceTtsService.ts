import { GoogleGenAI, Modality } from '@google/genai';
import { aiRepository } from '../../repositories/aiRepository.js';
import { credentialsRepository } from '../../repositories/credentialsRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { cryptoService } from '../security/cryptoService.js';
import { tenantService } from '../tenantService.js';
import { mediaStickerToolsService } from '../whatsapp/mediaStickerToolsService.js';

export type VoiceProviderMode =
  | 'auto_natural'
  | 'gemini_live'
  | 'gemini_tts'
  | 'auto_free'
  | 'openai_tts'
  | 'elevenlabs';

export interface VoiceCatalogOption {
  id: string;
  label: string;
  gender: 'feminina' | 'masculina' | 'neutra';
  tone: string;
}

export const GEMINI_NATURAL_VOICES: VoiceCatalogOption[] = [
  { id: 'Aoede', label: 'Aoede — Feminina Calorosa & Natural (Recomendada)', gender: 'feminina', tone: 'Calorosa e expressiva' },
  { id: 'Kore', label: 'Kore — Feminina Firme & Clara', gender: 'feminina', tone: 'Confiante e articulada' },
  { id: 'Leda', label: 'Leda — Feminina Jovem & Simpática', gender: 'feminina', tone: 'Leve e descontraída' },
  { id: 'Zephyr', label: 'Zephyr — Neutra Suave & Fluida', gender: 'neutra', tone: 'Acolhedora e leve' },
  { id: 'Puck', label: 'Puck — Masculina Animada & Dinâmica', gender: 'masculina', tone: 'Espontânea e divertida' },
  { id: 'Fenrir', label: 'Fenrir — Masculina Marcante & Grave', gender: 'masculina', tone: 'Forte e presencial' },
  { id: 'Charon', label: 'Charon — Masculina Calma & Informativa', gender: 'masculina', tone: 'Serena e clara' },
  { id: 'Orus', label: 'Orus — Masculina Firme & Profissional', gender: 'masculina', tone: 'Objetiva e natural' },
];

export const VOICE_STYLE_PROMPTS: Record<string, string> = {
  natural:
    'Fale como uma pessoa brasileira natural mandando um áudio real no WhatsApp: ritmo fluido, respiração humana, entonação acolhedora e zero tom robótico.',
  alegre:
    'Fale com energia positiva, sorriso na voz, entusiasmo natural brasileiro e ritmo leve.',
  calma:
    'Fale de forma serena, tranquila, acolhedora e pausada, transmitindo paz e segurança.',
  profissional:
    'Fale com clareza de locução moderna, tom confiante, dicção impecável e naturalidade brasileira.',
  misteriosa:
    'Fale com tom envolvente, suave, intrigante e pausado, como contando um segredo cativante.',
};

export interface VoiceTtsResult {
  audioBuffer: Buffer;
  mimeType: string;
  seconds: number;
  waveform: Uint8Array;
  providerUsed: string;
  voiceUsed: string;
}

function sanitizeTextForNaturalSpeech(raw: string, maxLen = 780): string {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+/gi, 'link enviado')
    .replace(/[*_~`#>|[\]]/g, ' ')
    .replace(/\[STICKER:[^\]]+\]/gi, '')
    .replace(/[\u{1F000}-\u{1FAFF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function splitIntoTtsChunks(text: string, maxLen = 185): string[] {
  const clean = sanitizeTextForNaturalSpeech(text, 750);
  if (clean.length <= maxLen) return [clean];
  const words = clean.split(' ');
  const chunks: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxLen) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) chunks.push(cur);
      cur = w;
    }
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, 5);
}

function resolveValidGeminiVoiceName(requested?: string): string {
  const raw = String(requested || '').trim();
  const hit = GEMINI_NATURAL_VOICES.find((v) => v.id.toLowerCase() === raw.toLowerCase());
  return hit ? hit.id : 'Aoede';
}

class VoiceTtsService {
  private readonly keyCooldown = new Map<string, number>();

  /**
   * Coleta TODAS as chaves Gemini ativas do tenant (multi-projeto) para failover de voz natural.
   */
  private async resolveAllGeminiKeys(tenantId: string): Promise<string[]> {
    const keys: string[] = [];
    const seen = new Set<string>();
    try {
      const vaultRows = await aiRepository.listActiveCredentials(tenantId).catch(() => []);
      for (const row of vaultRows) {
        if (String(row.provider || '').toLowerCase() !== 'gemini') continue;
        const dec = cryptoService.decrypt(row.encrypted_key);
        if (dec && !seen.has(dec)) {
          seen.add(dec);
          keys.push(dec);
        }
      }
    } catch {}
    try {
      const legacy = await tenantService.resolveGeminiKey(tenantId);
      if (legacy.apiKey && !seen.has(legacy.apiKey)) {
        seen.add(legacy.apiKey);
        keys.push(legacy.apiKey);
      }
    } catch {}
    const now = Date.now();
    const healthy = keys.filter((k) => (this.keyCooldown.get(k.slice(-8)) || 0) <= now);
    return healthy.length > 0 ? healthy : keys;
  }

  /**
   * Motor 1: Google Gemini 3.8 Live API (WebSocket bidirecional nativo -> PCM 24kHz -> OGG Opus PTT WhatsApp).
   * Segue a especificação oficial gemini-live-api-dev:
   * - Modelo atual: gemini-3.8-live (substituindo modelos 2.5/3.1 descontinuados em Nov/2026)
   * - Envio de texto via sendRealtimeInput({ text })
   * - Coleta de TODOS os inlineData parts de cada serverContent.modelTurn.parts
   */
  private async synthesizeWithGeminiLive(params: {
    apiKey: string;
    text: string;
    voiceName: string;
    voiceStyle?: string;
    timeoutMs?: number;
  }): Promise<{ pcmBuffer: Buffer; sampleRate: number; modelUsed: string }> {
    const ai = new GoogleGenAI({ apiKey: params.apiKey });
    const styleHint = VOICE_STYLE_PROMPTS[params.voiceStyle || 'natural'] || VOICE_STYLE_PROMPTS.natural;
    const liveModels = ['gemini-3.8-live'];
    let lastError: unknown;

    for (const model of liveModels) {
      try {
        const pcmBuffer = await new Promise<Buffer>(async (resolve, reject) => {
          const pcmChunks: Buffer[] = [];
          let settled = false;
          let session: any = null;
          let idleTimer: NodeJS.Timeout | undefined;
          const totalTimeoutMs = Math.max(8_000, Math.min(25_000, params.timeoutMs || 16_000));

          const finish = (err?: Error) => {
            if (settled) return;
            settled = true;
            if (hardTimer) clearTimeout(hardTimer);
            if (idleTimer) clearTimeout(idleTimer);
            try {
              session?.close?.();
            } catch {}
            if (err) {
              reject(err);
              return;
            }
            const merged = Buffer.concat(pcmChunks);
            if (merged.length < 1600) {
              reject(new Error(`Gemini Live (${model}) retornou áudio vazio.`));
              return;
            }
            resolve(merged);
          };

          const hardTimer = setTimeout(() => {
            if (pcmChunks.length > 0) {
              finish();
            } else {
              finish(new Error(`Timeout aguardando áudio de ${model} após ${Math.round(totalTimeoutMs / 1000)}s.`));
            }
          }, totalTimeoutMs);

          try {
            session = await ai.live.connect({
              model,
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: params.voiceName,
                    },
                  },
                },
                systemInstruction: {
                  parts: [
                    {
                      text:
                        `Você é um locutor humano brasileiro gravando um áudio natural de WhatsApp. ` +
                        `${styleHint} ` +
                        `REGRA ABSOLUTA: leia fielmente em Português do Brasil apenas o texto enviado pelo usuário, com naturalidade humana, sem adicionar comentários extras, sem dizer "claro" ou "aqui está", e sem ler marcações.`,
                    },
                  ],
                },
              },
              callbacks: {
                onmessage: (message: any) => {
                  const content = message?.serverContent;
                  if (content?.modelTurn?.parts && Array.isArray(content.modelTurn.parts)) {
                    for (const part of content.modelTurn.parts) {
                      const rawData = part?.inlineData?.data;
                      if (typeof rawData === 'string' && rawData.length > 0) {
                        pcmChunks.push(Buffer.from(rawData, 'base64'));
                      } else if (Buffer.isBuffer(rawData) && rawData.length > 0) {
                        pcmChunks.push(rawData);
                      }
                    }
                    if (pcmChunks.length > 0) {
                      if (idleTimer) clearTimeout(idleTimer);
                      idleTimer = setTimeout(() => finish(), 1800);
                    }
                  }
                  if (content?.turnComplete || content?.generationComplete) {
                    finish();
                  }
                },
                onerror: (err: any) => {
                  const msg = String(err?.message || err?.error?.message || err || 'Erro WebSocket Gemini Live');
                  finish(new Error(msg));
                },
                onclose: () => {
                  if (!settled) {
                    if (pcmChunks.length > 0) finish();
                    else finish(new Error(`Sessão ${model} fechada antes de retornar áudio.`));
                  }
                },
              },
            });

            session.sendRealtimeInput({
              text: params.text,
            });
          } catch (connectErr: any) {
            finish(connectErr instanceof Error ? connectErr : new Error(String(connectErr)));
          }
        });

        return { pcmBuffer, sampleRate: 24000, modelUsed: model };
      } catch (err: any) {
        lastError = err;
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota')) {
          this.keyCooldown.set(params.apiKey.slice(-8), Date.now() + 90_000);
          throw err;
        }
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini 3.8 Live indisponível.');
  }

  /**
   * Motor 2: Google Gemini 3.8 Native Speech Generation (gemini-3.8-flash-lite-tts / gemini-3.8-flash-tts).
   * Tenta Interactions API oficial (/v1/interactions com speech_metadata) e fallback generateContent AUDIO.
   */
  private async synthesizeWithGemini38Tts(params: {
    apiKey: string;
    text: string;
    voiceName: string;
    voiceStyle?: string;
  }): Promise<{ rawBuffer: Buffer; isRawPcm24k: boolean; modelUsed: string }> {
    const styleHint = VOICE_STYLE_PROMPTS[params.voiceStyle || 'natural'] || VOICE_STYLE_PROMPTS.natural;
    const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
    let lastError: unknown;

    for (const model of ttsModels) {
      // Caminho A: Interactions API oficial v1 (padrão Gemini 3.8 TTS com speech_metadata + WAV nativo)
      try {
        const res = await resilientFetch(
          `gemini-tts-${model}`,
          `https://generativelanguage.googleapis.com/v1/interactions?key=${encodeURIComponent(params.apiKey)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Api-Revision': '2026-05-20',
            },
            body: JSON.stringify({
              model,
              store: false,
              input: [
                {
                  type: 'text',
                  text: params.text,
                  annotations: [
                    {
                      type: 'speech_metadata',
                      speaker: params.voiceName,
                      style: styleHint,
                    },
                  ],
                },
              ],
              response_modalities: ['AUDIO'],
              generation_config: {
                speech_config: {
                  voice_config: {
                    prebuilt_voice_config: { voice_name: params.voiceName },
                  },
                },
              },
            }),
          },
          { timeoutMs: 20_000, retries: 0 }
        );
        if (res.ok) {
          const json: any = await res.json().catch(() => ({}));
          const steps = Array.isArray(json?.steps) ? json.steps : Array.isArray(json?.outputs) ? json.outputs : [];
          for (const step of steps) {
            const parts = Array.isArray(step?.content) ? step.content : [step];
            for (const item of parts) {
              if (item?.type === 'audio' && typeof item?.data === 'string' && item.data.length > 200) {
                const buf = Buffer.from(item.data, 'base64');
                const mime = String(item?.mime_type || item?.mimeType || '').toLowerCase();
                const isRiffWav = buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF';
                return {
                  rawBuffer: buf,
                  isRawPcm24k: !isRiffWav && (mime.includes('l16') || mime.includes('pcm')),
                  modelUsed: model,
                };
              }
            }
          }
        } else if (res.status === 429) {
          this.keyCooldown.set(params.apiKey.slice(-8), Date.now() + 90_000);
          throw new Error(`HTTP 429 quota em ${model}`);
        }
      } catch (err: any) {
        lastError = err;
      }

      // Caminho B: REST generateContent v1beta com responseModalities: ['AUDIO']
      try {
        const res = await resilientFetch(
          `gemini-tts-gc-${model}`,
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: params.text }] }],
              generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: params.voiceName },
                  },
                },
              },
            }),
          },
          { timeoutMs: 20_000, retries: 0 }
        );
        if (res.ok) {
          const json: any = await res.json().catch(() => ({}));
          const parts = json?.candidates?.[0]?.content?.parts || [];
          for (const p of parts) {
            const b64 = p?.inlineData?.data;
            if (typeof b64 === 'string' && b64.length > 200) {
              const buf = Buffer.from(b64, 'base64');
              const mime = String(p?.inlineData?.mimeType || '').toLowerCase();
              const isRiffWav = buf.length > 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF';
              return {
                rawBuffer: buf,
                isRawPcm24k: !isRiffWav && (mime.includes('l16') || mime.includes('pcm') || !mime.includes('wav')),
                modelUsed: model,
              };
            }
          }
        } else if (res.status === 429) {
          this.keyCooldown.set(params.apiKey.slice(-8), Date.now() + 90_000);
          throw new Error(`HTTP 429 quota em ${model}`);
        }
      } catch (err: any) {
        lastError = err;
      }
    }

    throw lastError instanceof Error ? lastError : new Error('Gemini 3.8 TTS indisponível.');
  }

  public async synthesizeSpeech(params: {
    tenantId: string;
    text: string;
    provider?: VoiceProviderMode;
    voiceName?: string;
    voiceStyle?: string;
    voiceFilter?: string;
  }): Promise<VoiceTtsResult> {
    const cleanText = sanitizeTextForNaturalSpeech(params.text, 780);
    if (!cleanText) throw new Error('Texto vazio para síntese de voz.');

    const mode: VoiceProviderMode = params.provider || 'auto_natural';
    const geminiVoice = resolveValidGeminiVoiceName(params.voiceName);
    const wantsGemini =
      mode === 'gemini_live' || mode === 'gemini_tts' || mode === 'auto_natural' || mode === 'auto_free';

    // 1. Google Gemini 3.8 Live / Gemini 3.8 Native TTS (Voz Humana Natural PT-BR)
    if (wantsGemini) {
      const geminiKeys = await this.resolveAllGeminiKeys(params.tenantId);

      // 1a. Gemini 3.8 Live WebSocket (prioritário em gemini_live e auto_natural)
      if (mode === 'gemini_live' || mode === 'auto_natural' || mode === 'auto_free') {
        for (const apiKey of geminiKeys.slice(0, 3)) {
          try {
            const liveRes = await this.synthesizeWithGeminiLive({
              apiKey,
              text: cleanText,
              voiceName: geminiVoice,
              voiceStyle: params.voiceStyle,
            });
            const ptt = await mediaStickerToolsService.transcodeToWhatsAppPttOpus(liveRes.pcmBuffer, {
              inputFormat: 's16le',
              sampleRate: liveRes.sampleRate,
              channels: 1,
              voiceFilter: params.voiceFilter,
            });
            return {
              audioBuffer: ptt.buffer,
              mimeType: ptt.mimetype,
              seconds: ptt.seconds,
              waveform: ptt.waveform,
              providerUsed: `gemini_live:${liveRes.modelUsed}`,
              voiceUsed: geminiVoice,
            };
          } catch (err: any) {
            console.warn('[VoiceTts] Gemini 3.8 Live fallback:', String(err?.message || err).slice(0, 180));
          }
        }
      }

      // 1b. Gemini 3.8 Flash/Lite Native TTS (prioritário em gemini_tts ou fallback imediato do Live)
      for (const apiKey of geminiKeys.slice(0, 3)) {
        try {
          const ttsRes = await this.synthesizeWithGemini38Tts({
            apiKey,
            text: cleanText,
            voiceName: geminiVoice,
            voiceStyle: params.voiceStyle,
          });
          const ptt = await mediaStickerToolsService.transcodeToWhatsAppPttOpus(ttsRes.rawBuffer, {
            inputFormat: ttsRes.isRawPcm24k ? 's16le' : 'auto',
            sampleRate: 24000,
            channels: 1,
            voiceFilter: params.voiceFilter,
          });
          return {
            audioBuffer: ptt.buffer,
            mimeType: ptt.mimetype,
            seconds: ptt.seconds,
            waveform: ptt.waveform,
            providerUsed: `gemini_tts:${ttsRes.modelUsed}`,
            voiceUsed: geminiVoice,
          };
        } catch (err: any) {
          console.warn('[VoiceTts] Gemini 3.8 TTS fallback:', String(err?.message || err).slice(0, 180));
        }
      }
    }

    // 2. OpenAI TTS (gpt-4o-mini-tts / tts-1 em opus nativo -> OGG Opus PTT)
    if (mode === 'openai_tts' || mode === 'auto_natural') {
      const encKey = await credentialsRepository
        .findActiveEncryptedKeyByProvider(params.tenantId, 'openai')
        .catch(() => null);
      const apiKey = encKey ? cryptoService.decrypt(encKey) : null;
      if (apiKey) {
        const openaiVoice = ['alloy', 'ash', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer'].includes(
          String(params.voiceName || '').toLowerCase()
        )
          ? String(params.voiceName).toLowerCase()
          : 'nova';
        for (const model of ['gpt-4o-mini-tts', 'tts-1']) {
          try {
            const res = await resilientFetch(
              'openai-tts',
              'https://api.openai.com/v1/audio/speech',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${apiKey}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  model,
                  voice: openaiVoice,
                  input: cleanText,
                  response_format: 'opus',
                }),
              },
              { timeoutMs: 20_000, retries: 0 }
            );
            if (res.ok) {
              const rawBuf = Buffer.from(await res.arrayBuffer());
              if (rawBuf.length > 256) {
                const ptt = await mediaStickerToolsService.transcodeToWhatsAppPttOpus(rawBuf, {
                  voiceFilter: params.voiceFilter,
                });
                return {
                  audioBuffer: ptt.buffer,
                  mimeType: ptt.mimetype,
                  seconds: ptt.seconds,
                  waveform: ptt.waveform,
                  providerUsed: `openai:${model}`,
                  voiceUsed: openaiVoice,
                };
              }
            }
          } catch {}
        }
      }
    }

    // 3. ElevenLabs (se solicitado ou disponível no cofre -> OGG Opus PTT)
    if (mode === 'elevenlabs') {
      const encKey = await credentialsRepository
        .findActiveEncryptedKeyByProvider(params.tenantId, 'elevenlabs')
        .catch(() => null);
      const apiKey = encKey ? cryptoService.decrypt(encKey) : null;
      if (apiKey) {
        const voiceId = params.voiceName && params.voiceName.length > 8 ? params.voiceName : '21m00Tcm4TlvDq8ikWAM';
        const res = await resilientFetch(
          'elevenlabs-tts',
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
          {
            method: 'POST',
            headers: {
              'xi-api-key': apiKey,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              text: cleanText,
              model_id: 'eleven_multilingual_v2',
            }),
          },
          { timeoutMs: 20_000, retries: 0 }
        );
        if (res.ok) {
          const rawBuf = Buffer.from(await res.arrayBuffer());
          if (rawBuf.length > 256) {
            const ptt = await mediaStickerToolsService.transcodeToWhatsAppPttOpus(rawBuf, {
              voiceFilter: params.voiceFilter,
            });
            return {
              audioBuffer: ptt.buffer,
              mimeType: ptt.mimetype,
              seconds: ptt.seconds,
              waveform: ptt.waveform,
              providerUsed: 'elevenlabs',
              voiceUsed: voiceId,
            };
          }
        }
      }
    }

    // 4. Fallback Gratuito 0-Tokens PT-BR (chunks decodificados via FFmpeg concat demuxer -> OGG Opus PTT válido!)
    const chunks = splitIntoTtsChunks(cleanText, 185);
    const chunkBuffers: Buffer[] = [];
    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&tl=pt-BR&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const res = await resilientFetch(
        'google-free-tts',
        url,
        {
          method: 'GET',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          },
        },
        { timeoutMs: 10_000, retries: 1 }
      );
      const ctype = String(res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || ctype.includes('text/html')) {
        throw new Error(`Motor TTS gratuito indisponível no momento (HTTP ${res.status}).`);
      }
      const b = Buffer.from(await res.arrayBuffer());
      if (b.length > 128) chunkBuffers.push(b);
    }

    if (chunkBuffers.length === 0) {
      throw new Error('Não foi possível sintetizar áudio com nenhum provedor disponível.');
    }

    const ptt = await mediaStickerToolsService.transcodeToWhatsAppPttOpus(chunkBuffers, {
      voiceFilter: params.voiceFilter,
    });

    return {
      audioBuffer: ptt.buffer,
      mimeType: ptt.mimetype,
      seconds: ptt.seconds,
      waveform: ptt.waveform,
      providerUsed: 'google_tts_free_opus',
      voiceUsed: 'pt-BR-free',
    };
  }
}

export const voiceTtsService = new VoiceTtsService();
