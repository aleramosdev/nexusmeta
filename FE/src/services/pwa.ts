import { useEffect, useState } from 'react';
import type { AppTab } from '@/types';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

export type ClientPlatform = 'android' | 'ios' | 'desktop';

interface PwaSnapshot {
  canInstallPrompt: boolean;
  isInstalled: boolean;
  isStandalone: boolean;
  swRegistered: boolean;
  platform: ClientPlatform;
}

let deferredPromptEvent: BeforeInstallPromptEvent | null = null;
let listenersInitialized = false;
let swRegistrationDone = false;
let isAppInstalledFlag = false;
const subscribers = new Set<() => void>();

export function detectClientPlatform(): ClientPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && 'ontouchend' in document)) {
    return 'ios';
  }
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const byDisplayMode =
    typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return Boolean(nav.standalone || byDisplayMode);
}

function getSnapshot(): PwaSnapshot {
  const standalone = isRunningStandalone();
  return {
    canInstallPrompt: Boolean(deferredPromptEvent) && !standalone && !isAppInstalledFlag,
    isInstalled: standalone || isAppInstalledFlag,
    isStandalone: standalone,
    swRegistered: swRegistrationDone,
    platform: detectClientPlatform(),
  };
}

function notifySubscribers(): void {
  subscribers.forEach((cb) => cb());
}

export function initPwaListeners(): void {
  if (typeof window === 'undefined' || listenersInitialized) return;
  listenersInitialized = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferredPromptEvent = e as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    deferredPromptEvent = null;
    isAppInstalledFlag = true;
    notifySubscribers();
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(() => {
          swRegistrationDone = true;
          notifySubscribers();
        })
        .catch(() => {});
    });
    if (document.readyState === 'complete') {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(() => {
          swRegistrationDone = true;
          notifySubscribers();
        })
        .catch(() => {});
    }
  }
}

export async function triggerInstallPrompt(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPromptEvent) return 'unavailable';
  try {
    await deferredPromptEvent.prompt();
    const choice = await deferredPromptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      deferredPromptEvent = null;
      isAppInstalledFlag = true;
    }
    notifySubscribers();
    return choice.outcome;
  } catch {
    return 'unavailable';
  }
}

export function usePwaInstallState(): PwaSnapshot {
  const [snap, setSnap] = useState<PwaSnapshot>(() => getSnapshot());

  useEffect(() => {
    initPwaListeners();
    const update = () => setSnap(getSnapshot());
    subscribers.add(update);
    update();
    return () => {
      subscribers.delete(update);
    };
  }, []);

  return snap;
}

const SEO_BY_TAB: Record<AppTab, { title: string; description: string }> = {
  mcp_setup: {
    title: '00 · Assistente MCP & Auto-Setup Inteligente',
    description:
      'Diagnóstico 360° do workspace, Blueprints de 1 clique, planejamento por linguagem natural com snapshot e catálogo dos 5 servidores MCP do NexusWA.',
  },
  overview: {
    title: '01 · Visão Geral & Painel Central',
    description:
      'Acompanhe a saúde dos chips WhatsApp, grupos protegidos, apresentações, economia de tokens com cache 0-Custo e agenda operacional em tempo real.',
  },
  multichip: {
    title: '02 · Chips WhatsApp & Contingência Multi-Chip',
    description:
      'Conecte chips via QR Code ou Código de Pareamento, configure pacing anti-ban, watchdog de failover automático e rotação segura de sessões.',
  },
  ai: {
    title: '03 · Agente IA, Modelos Gratuitos/Pagos & Fila de Fallbacks',
    description:
      'Cadastre chaves no Cofre AES-256-GCM, navegue pelo catálogo Free vs Pago, monte cadeia ilimitada de fallbacks entre Gemini, Groq, OpenRouter, Mistral, OpenAI e DeepSeek.',
  },
  groups: {
    title: '04 · Comunidades & Grupos Avançados',
    description:
      'Configure grupos com Consultor IA, Estúdio de Apresentações, Histórico Recente Nativo, Rotação de Links 0 Tokens, Anti-Link, Anti-Flood, Modo Noturno e Módulos.',
  },
  presentations: {
    title: 'Apresentações no Controle de Moderação',
    description: 'Aprove, rejeite com Opção A ou remova apresentações diretamente no Controle de Moderação.',
  },
  blacklist: {
    title: 'Listas Universal, Whitelist, DDD e DDI',
    description: 'Gerencie Lista Negra, Exceções Prioritárias (Whitelist) e bloqueios de DDD/DDI.',
  },
  commands: {
    title: '05 · Comandos WhatsApp & 19 Módulos',
    description:
      'Ative, edite, clone ou desative com tombstone os 91 comandos nativos do bot, além dos 19 módulos avançados e presets de auto-resposta.',
  },
  reviews: {
    title: '06 · Controle de Moderação, Triagem & Listas DDD/DDI',
    description:
      'Central unificada com Triagem Humana, Log de Apresentações (Aceitar/Rejeitar/Espera/Admins), Lista Negra/Whitelist/DDD/DDI, Penalidades e Banco Hash dHash.',
  },
  workflows: {
    title: '07 · Automações Visuais n8n',
    description:
      'Crie fluxos visuais no estilo n8n sem escrever código com gatilhos de WhatsApp, nós de condição, IA com cache e ações em grupo.',
  },
  library_studies: {
    title: '05 · Biblioteca de PDFs & Estudos Interativos',
    description:
      'Gerencie bibliotecas e pastas do Google Drive (com subpastas e atalhos), teste buscas de PDFs em tempo real e publique estudos interativos nos grupos.',
  },
  integrations: {
    title: 'Avançado · Integrações, Webhooks, n8n & MCP',
    description:
      'Central unificada de integrações técnicas: Webhooks HMAC-SHA256, Chaves API, Automações Visuais n8n, Ponte Telegram/Discord e Servidores MCP.',
  },
  posts: {
    title: '08 · Central de Postagens, Cliques & Cloner de Ofertas',
    description:
      'Crie listas de postagem multi-grupo, rastreie cliques (/r/codigo) com Teste A/B, clone ofertas trocando links de afiliado e publique no Status WhatsApp.',
  },
  omnichannel: {
    title: 'Ponte Omnichannel (WhatsApp ↔ Telegram & Discord)',
    description:
      'Espelhe grupos do WhatsApp com Bots do Telegram e Webhooks do Discord em tempo real, com alertas de Staff e segredos criptografados.',
  },
  webhooks: {
    title: 'Webhooks HMAC & API de Integração',
    description:
      'Receba webhooks assinados em tempo real (Outbound) ou dispare mensagens e ações de sistemas externos (Inbound) com HMAC-SHA256.',
  },
  logs: {
    title: '09 · Logs Gerais & Auditoria SSE',
    description:
      'Inspecione todos os eventos de moderação, IA, bloqueios, comandos e ações administrativas com filtros e transmissão ao vivo.',
  },
  billing: {
    title: '10 · Assinatura, Planos & Renovação',
    description:
      'Consulte limites de chips e grupos do plano ativo, histórico de pagamentos e renovação via PIX ou PayPal.',
  },
  faq: {
    title: '11 · FAQ & Tutoriais Completos Passo a Passo',
    description:
      'Manual operacional completo e minucioso do NexusWA: instalação do app no celular/PC, ordem de configuração, economia 0-Tokens e guia de todas as funções.',
  },
  superadmin: {
    title: '12 · Administração Geral SaaS (SuperAdmin)',
    description:
      'Gestão multi-tenant do SaaS, impersonação segura com sigilo de chaves BYOK e auditoria global da plataforma.',
  },
};

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function updateDocumentSeoForTab(tab: AppTab, brandName?: string | null): void {
  if (typeof document === 'undefined') return;
  const brand = (brandName || '').trim() || 'NexusWA';
  const seo = SEO_BY_TAB[tab] || SEO_BY_TAB.overview;
  const fullTitle = `${seo.title} | ${brand}`;

  document.title = fullTitle;
  upsertMeta('name', 'description', seo.description);
  upsertMeta('property', 'og:title', fullTitle);
  upsertMeta('property', 'og:description', seo.description);
  upsertMeta('name', 'twitter:title', fullTitle);
  upsertMeta('name', 'twitter:description', seo.description);

  const canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (canonical) {
    const cleanUrl = `${window.location.origin}/?tab=${encodeURIComponent(tab)}`;
    canonical.setAttribute('href', cleanUrl);
  }
}
