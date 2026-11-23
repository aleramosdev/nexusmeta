import { credentialsRepository } from '../../repositories/credentialsRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { cryptoService } from '../security/cryptoService.js';

export interface VoiceTtsResult {
  audioBuffer: Buffer;
  mimeType: string;
  providerUsed: string;
}

function splitIntoTtsChunks(text: string, maxLen = 190): string[] {
  const clean = text.replace(/[*_~`#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 750);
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
  return chunks.slice(0, 4);
}

class VoiceTtsService {
  public async synthesizeSpeech(params: {
    tenantId: string;
    text: string;
    provider?: 'auto_free' | 'openai_tts' | 'elevenlabs';
    voiceName?: string;
  }): Promise<VoiceTtsResult> {
    const cleanText = String(params.text || '').replace(/[*_~`#]/g, '').trim().slice(0, 750);
    if (!cleanText) throw new Error('Texto vazio para síntese de voz.');

    const mode = params.provider || 'auto_free';

    // 1. OpenAI TTS-1 (se solicitado e chave BYOK presente no cofre)
    if (mode === 'openai_tts') {
      const encKey = await credentialsRepository
        .findActiveEncryptedKeyByProvider(params.tenantId, 'openai')
        .catch(() => null);
      const apiKey = encKey ? cryptoService.decrypt(encKey) : null;
      if (apiKey) {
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
              model: 'tts-1',
              voice: params.voiceName || 'alloy',
              input: cleanText,
              response_format: 'mp3',
            }),
          },
          { timeoutMs: 20_000, retries: 0 }
        );
        if (res.ok) {
          const arr = Buffer.from(await res.arrayBuffer());
          return { audioBuffer: arr, mimeType: 'audio/mpeg', providerUsed: 'openai_tts' };
        }
      }
    }

    // 1b. ElevenLabs (se solicitado e chave BYOK presente no cofre)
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
          const arr = Buffer.from(await res.arrayBuffer());
          return { audioBuffer: arr, mimeType: 'audio/mpeg', providerUsed: 'elevenlabs' };
        }
      }
    }

    // 2. Motor Gratuito 0-Tokens PT-BR (Google Translate TTS chunked)
    const chunks = splitIntoTtsChunks(cleanText, 185);
    const buffers: Buffer[] = [];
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
      if (!res.ok) {
        throw new Error(`Motor TTS gratuito indisponível no momento (HTTP ${res.status}).`);
      }
      buffers.push(Buffer.from(await res.arrayBuffer()));
    }

    return {
      audioBuffer: Buffer.concat(buffers),
      mimeType: 'audio/mpeg',
      providerUsed: 'google_tts_free',
    };
  }
}

export const voiceTtsService = new VoiceTtsService();
