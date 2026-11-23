import type { AiCatalogModel, AiModality, AiProviderId, AiProviderInfo, AiTier } from '../../types/index.js';

export const AI_PROVIDER_CATALOG: AiProviderInfo[] = [
  {
    id: 'gemini',
    name: 'Google Gemini (AI Studio)',
    description: 'Tier gratuito generoso com suporte nativo a texto, visão (figurinhas/imagens), áudio e JSON.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://generativelanguage.googleapis.com',
    hasFreeTier: true,
    docsHint: 'Chave gratuita em aistudio.google.com',
  },
  {
    id: 'groq',
    name: 'Groq Cloud (Ultra Rápido LPU)',
    description: 'Tier gratuito muito rápido para Llama/Qwen e Whisper STT gratuito para áudios.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    hasFreeTier: true,
    docsHint: 'Chave gratuita em console.groq.com',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter (Free & Multi-Modelos)',
    description: 'Roteador universal com modelos 100% gratuitos (:free) e dezenas de modelos pagos em 1 chave.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    hasFreeTier: true,
    docsHint: 'Modelos terminados em :free têm custo zero em openrouter.ai',
  },
  {
    id: 'mistral',
    name: 'Mistral AI (La Plateforme)',
    description: 'Tier experimental gratuito para Mistral Small e visão multimodal Pixtral.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://api.mistral.ai/v1',
    hasFreeTier: true,
    docsHint: 'Plano Experiment gratuito em console.mistral.ai',
  },
  {
    id: 'openai',
    name: 'OpenAI (GPT Series)',
    description: 'Modelos comerciais de alta precisão para texto, JSON e visão computacional.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://api.openai.com/v1',
    hasFreeTier: false,
    docsHint: 'Requer créditos ativos em platform.openai.com',
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    description: 'Excelente interpretação de nuances em PT-BR, regras complexas e análise contextual.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://api.anthropic.com',
    hasFreeTier: false,
    docsHint: 'Requer créditos em console.anthropic.com',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek AI',
    description: 'Custo ultra reduzido por milhão de tokens para fallback econômico pago.',
    supportsDiscovery: true,
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    hasFreeTier: false,
    docsHint: 'Chave em platform.deepseek.com',
  },
  {
    id: 'custom',
    name: 'Provedor OpenAI-Compatible Personalizado',
    description: 'Endpoint externo compatível com /chat/completions e /models (bloqueado contra IPs locais/SSRF).',
    supportsDiscovery: true,
    defaultBaseUrl: null,
    hasFreeTier: false,
    docsHint: 'Informe HTTPS público (ex: Together, Fireworks, Perplexity, Azure gateway).',
  },
];

export const CURATED_AI_MODELS: AiCatalogModel[] = [
  // ================= GRATUITOS / FREE-TIER =================
  {
    provider: 'gemini',
    modelId: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash (Free Tier • Recomendado 2026)',
    tier: 'free',
    modalities: ['text', 'vision', 'audio', 'json', 'tools'],
    contextWindow: 1000000,
    notes: 'Modelo oficial atual do Google para chat, visão, áudio e function calling.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite (Free Tier • Ultra Rápido)',
    tier: 'free',
    modalities: ['text', 'vision', 'json', 'tools'],
    contextWindow: 1000000,
    notes: 'Alta cota de requisições por minuto e baixíssima latência no tier gratuito.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-3-flash-preview',
    label: 'Gemini 3 Flash Preview (Free Tier • Multimodal)',
    tier: 'free',
    modalities: ['text', 'vision', 'audio', 'json', 'tools'],
    contextWindow: 1000000,
    notes: 'Multimodal rápido para chat e análise de mídias.',
  },
  {
    provider: 'gemini',
    modelId: 'gemini-flash-latest',
    label: 'Gemini Flash Latest (Free Tier • Alias Dinâmico)',
    tier: 'free',
    modalities: ['text', 'vision', 'audio', 'json', 'tools'],
    contextWindow: 1000000,
    notes: 'Aponta automaticamente para o Gemini Flash estável mais recente no Google AI Studio.',
  },
  {
    provider: 'gemini',
    modelId: 'gemma-4-31b-it',
    label: 'Gemma 4 31B IT (Google Free • Backup Anti-503)',
    tier: 'free',
    modalities: ['text', 'vision', 'json'],
    contextWindow: 131072,
    notes: 'Excelente rota secundária na própria chave Gemini quando Flash sofre picos 503.',
  },
  {
    provider: 'gemini',
    modelId: 'gemma-3-27b-it',
    label: 'Gemma 3 27B IT (Google Free • Backup Estável)',
    tier: 'free',
    modalities: ['text', 'vision', 'json'],
    contextWindow: 131072,
    notes: 'Alta disponibilidade gratuita na chave Gemini para texto e JSON.',
  },
  {
    provider: 'groq',
    modelId: 'llama-3.1-8b-instant',
    label: 'Llama 3.1 8B Instant (Groq Free)',
    tier: 'free',
    modalities: ['text', 'json'],
    contextWindow: 131072,
    notes: 'Resposta em <250ms, perfeito para respostas rápidas e JSON.',
  },
  {
    provider: 'groq',
    modelId: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B Versatile (Groq Free)',
    tier: 'free',
    modalities: ['text', 'json'],
    contextWindow: 131072,
    notes: 'Raciocínio avançado gratuito para resumos e consultor.',
  },
  {
    provider: 'groq',
    modelId: 'qwen/qwen3.8-27b',
    label: 'Qwen 3.8 27B (Groq Free)',
    tier: 'free',
    modalities: ['text', 'json'],
    contextWindow: 131072,
    notes: 'Excelente seguimento de instruções em PT-BR e JSON.',
  },
  {
    provider: 'groq',
    modelId: 'whisper-large-v3-turbo',
    label: 'Whisper Large v3 Turbo (Groq Audio STT Free)',
    tier: 'free',
    modalities: ['audio'],
    notes: 'Transcrição de áudios PTT com custo zero para filtro local.',
  },
  {
    provider: 'groq',
    modelId: 'whisper-large-v3',
    label: 'Whisper Large v3 (Groq Audio STT Free)',
    tier: 'free',
    modalities: ['audio'],
    notes: 'Alta precisão para transcrição PT-BR gratuita.',
  },
  {
    provider: 'openrouter',
    modelId: 'openrouter/free',
    label: 'OpenRouter Auto Free Router (:free)',
    tier: 'free',
    modalities: ['text', 'json'],
    notes: 'Roteador automático entre modelos gratuitos ativos.',
  },
  {
    provider: 'openrouter',
    modelId: 'nvidia/nemotron-3-ultra:free',
    label: 'NVIDIA Nemotron 3 Ultra (:free)',
    tier: 'free',
    modalities: ['text', 'json'],
    notes: 'Alta capacidade textual sem custo.',
  },
  {
    provider: 'openrouter',
    modelId: 'nvidia/nemotron-3.5-super-vl:free',
    label: 'NVIDIA Nemotron 3.5 Super VL (:free)',
    tier: 'free',
    modalities: ['text', 'vision', 'json'],
    notes: 'Modelo multimodal gratuito para imagens e stickers.',
  },
  {
    provider: 'openrouter',
    modelId: 'google/gemma-4-31b-it:free',
    label: 'Google Gemma 4 31B IT (:free)',
    tier: 'free',
    modalities: ['text', 'vision', 'json'],
    notes: 'Gemma aberto gratuito com visão.',
  },
  {
    provider: 'openrouter',
    modelId: 'qwen/qwen3.8-27b:free',
    label: 'Qwen 3.8 27B (:free)',
    tier: 'free',
    modalities: ['text', 'json'],
    notes: 'Forte em formatação estruturada sem gastar créditos.',
  },
  {
    provider: 'mistral',
    modelId: 'mistral-small-latest',
    label: 'Mistral Small Latest (Experiment Free)',
    tier: 'free',
    modalities: ['text', 'json'],
    notes: 'Modelo rápido com tier gratuito na La Plateforme.',
  },
  {
    provider: 'mistral',
    modelId: 'pixtral-large-2411',
    label: 'Pixtral Large 2411 (Mistral Vision Free)',
    tier: 'free',
    modalities: ['text', 'vision', 'json'],
    notes: 'Análise visual para imagens e figurinhas suspeitas.',
  },

  // ================= PAGOS / ENTERPRISE =================
  {
    provider: 'gemini',
    modelId: 'gemini-3.5-pro',
    label: 'Gemini 3.5 Pro (Pago / Reasoning)',
    tier: 'paid',
    modalities: ['text', 'vision', 'audio', 'json', 'tools'],
    contextWindow: 1000000,
    notes: 'Máxima capacidade de raciocínio e contexto longo.',
  },
  {
    provider: 'openai',
    modelId: 'gpt-4.1-mini',
    label: 'GPT-4.1 Mini (Pago Econômico)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
    contextWindow: 1000000,
    notes: 'Ótimo equilíbrio entre preço baixo, velocidade e visão.',
  },
  {
    provider: 'openai',
    modelId: 'gpt-4.1',
    label: 'GPT-4.1 (Pago Flagship)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
    contextWindow: 1000000,
  },
  {
    provider: 'openai',
    modelId: 'gpt-4o',
    label: 'GPT-4o (Pago Multimodal)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'openai',
    modelId: 'gpt-6-luna',
    label: 'GPT-6 Luna (Pago)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'openai',
    modelId: 'gpt-6.1-terra',
    label: 'GPT-6.1 Terra (Pago)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'openai',
    modelId: 'gpt-6.1-sol',
    label: 'GPT-6.1 Sol (Pago)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'openai',
    modelId: 'gpt-6-astra',
    label: 'GPT-6 Astra (Pago)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'anthropic',
    modelId: 'claude-haiku-5-5',
    label: 'Claude Haiku 5.5 (Pago Rápido)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'anthropic',
    modelId: 'claude-sonnet-5-5',
    label: 'Claude Sonnet 5.5 (Pago Recomendado)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'anthropic',
    modelId: 'claude-opus-5-5',
    label: 'Claude Opus 5.5 (Pago Premium)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'anthropic',
    modelId: 'claude-fable-5-2',
    label: 'Claude Fable 5.2 (Pago)',
    tier: 'paid',
    modalities: ['text', 'json'],
  },
  {
    provider: 'deepseek',
    modelId: 'deepseek-flash',
    label: 'DeepSeek Flash (Pago Econômico)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'deepseek',
    modelId: 'deepseek-v4-pro',
    label: 'DeepSeek v4 Pro (Pago)',
    tier: 'paid',
    modalities: ['text', 'json'],
  },
  {
    provider: 'mistral',
    modelId: 'mistral-large-latest',
    label: 'Mistral Large Latest (Pago)',
    tier: 'paid',
    modalities: ['text', 'json'],
  },
  {
    provider: 'openrouter',
    modelId: 'anthropic/claude-sonnet-4.5',
    label: 'Claude Sonnet 4.5 via OpenRouter (Pago)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
  {
    provider: 'openrouter',
    modelId: 'openai/gpt-4.1-mini',
    label: 'GPT-4.1 Mini via OpenRouter (Pago)',
    tier: 'paid',
    modalities: ['text', 'vision', 'json'],
  },
];

export function getProviderInfo(providerId: AiProviderId): AiProviderInfo | undefined {
  return AI_PROVIDER_CATALOG.find((p) => p.id === providerId);
}

/**
 * Identifica modelos especializados que NÃO servem para chat/conversação de texto
 * (ex: TTS/voz, geração de imagem/vídeo, embeddings, moderação pura, robótica).
 */
export function classifyNonChatModel(
  provider: AiProviderId,
  modelId: string
): { isNonChat: boolean; kind?: 'tts' | 'image_gen' | 'video_gen' | 'embedding' | 'realtime' | 'specialized'; reason?: string } {
  const id = String(modelId || '').toLowerCase().trim();
  if (!id) return { isNonChat: true, kind: 'specialized', reason: 'ID de modelo vazio.' };

  if (/(?:^|[-_/])tts(?:$|[-_/])|native-audio|audio-preview|text-to-speech/i.test(id)) {
    return {
      isNonChat: true,
      kind: 'tts',
      reason: `O modelo "${modelId}" é de síntese de voz (TTS/Áudio) e NÃO suporta chat multiturno ou análise de imagens. Troque por "gemini-3.8-flash" ou "gemini-3.5-flash-lite".`,
    };
  }
  if (/embedding|text-embedding|embed-|aqa\b|bisection|moderation|omni-moderation/i.test(id)) {
    return {
      isNonChat: true,
      kind: 'embedding',
      reason: `O modelo "${modelId}" é de embeddings/vetores e não gera respostas de chat.`,
    };
  }
  if (/(?:^|[-_/])image(?:$|[-_/])|imagen|dall-e|gpt-image|flux|stable-diffusion|midjourney/i.test(id)) {
    return {
      isNonChat: true,
      kind: 'image_gen',
      reason: `O modelo "${modelId}" é gerador de imagens e não deve ser usado como rota de chat de texto.`,
    };
  }
  if (/(?:^|[-_/])veo(?:$|[-_/])|sora|lyria|music/i.test(id)) {
    return {
      isNonChat: true,
      kind: 'video_gen',
      reason: `O modelo "${modelId}" é gerador de vídeo/música e não gera chat de texto.`,
    };
  }
  if (
    provider === 'gemini' &&
    /(?:^|[-_/])live(?:$|[-_/])|robotics|computer-use|deep-research|learnlm|bison|gecko/i.test(id)
  ) {
    return {
      isNonChat: true,
      kind: 'specialized',
      reason: `O modelo "${modelId}" é experimental/especializado e incompatível com chat padrão.`,
    };
  }
  if (/(?:^|[-_/])realtime(?:$|[-_/])/i.test(id)) {
    return {
      isNonChat: true,
      kind: 'realtime',
      reason: `O modelo "${modelId}" requer WebSocket Realtime e não funciona via REST chat.`,
    };
  }
  return { isNonChat: false };
}

export function isDeprecatedGeminiModel(modelId: string): boolean {
  const id = String(modelId || '').toLowerCase().trim();
  return /^(?:gemini-1\.0|gemini-1\.5|gemini-2\.0|gemini-2\.5|gemini-pro$|gemini-pro-vision$)/i.test(id);
}

export function inferModalitiesForModel(provider: AiProviderId, modelId: string): AiModality[] {
  const curated = CURATED_AI_MODELS.find((m) => m.provider === provider && m.modelId === modelId);
  if (curated) return curated.modalities;

  const id = String(modelId || '').toLowerCase();
  if (id.includes('whisper') || id.includes('stt') || id.includes('transcribe')) {
    return ['audio'];
  }

  const nonChat = classifyNonChatModel(provider, modelId);
  if (nonChat.isNonChat) {
    if (nonChat.kind === 'tts') return ['audio'];
    return [];
  }

  // Gemma no Gemini API não suporta tools/audio nativos, mas suporta texto/JSON (e visão no gemma-3/4)
  if (id.includes('gemma')) {
    const gemmaMods: AiModality[] = ['text', 'json'];
    if (id.includes('gemma-3') || id.includes('gemma-4')) gemmaMods.push('vision');
    return gemmaMods;
  }

  const mods: AiModality[] = ['text', 'json'];
  if (
    provider === 'gemini' ||
    provider === 'anthropic' ||
    id.includes('vision') ||
    id.includes('-vl') ||
    id.includes('pixtral') ||
    id.includes('gpt-4o') ||
    id.includes('gpt-4.1') ||
    id.includes('gpt-5') ||
    id.includes('gpt-6') ||
    id.includes('claude')
  ) {
    mods.push('vision');
  }
  if (provider === 'gemini') {
    mods.push('tools');
    if (id.includes('flash') || id.includes('pro')) mods.push('audio');
  }
  return Array.from(new Set(mods));
}

export function inferTierForModel(provider: AiProviderId, modelId: string, pricingPrompt?: unknown): AiTier {
  const curated = CURATED_AI_MODELS.find((m) => m.provider === provider && m.modelId === modelId);
  if (curated) return curated.tier;

  const id = String(modelId || '').toLowerCase();
  if (provider === 'openrouter') {
    if (id.endsWith(':free') || id === 'openrouter/free' || String(pricingPrompt) === '0') {
      return 'free';
    }
    return 'paid';
  }
  if (provider === 'groq') return 'free';
  if (provider === 'gemini' && (id.includes('flash') || id.includes('gemma'))) return 'free';
  if (provider === 'mistral' && (id.includes('small') || id.includes('pixtral'))) return 'free';
  return 'paid';
}
