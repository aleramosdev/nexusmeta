import { Suspense, lazy, useEffect, useState } from 'react';
import { PageHeader } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import type { AppTab, DeepNavigationTarget } from '@/types';

const WebhooksTab = lazy(() => import('@/pages/WebhooksTab').then((m) => ({ default: m.WebhooksTab })));
const WorkflowsTab = lazy(() => import('@/pages/WorkflowsTab').then((m) => ({ default: m.WorkflowsTab })));
const OmnichannelTab = lazy(() => import('@/pages/OmnichannelTab').then((m) => ({ default: m.OmnichannelTab })));
const McpSetupHubTab = lazy(() => import('@/pages/McpSetupHubTab').then((m) => ({ default: m.McpSetupHubTab })));

export type IntegrationSubTab = 'webhooks' | 'workflows' | 'omnichannel' | 'mcp';

const INTEGRATION_TABS: Array<{ id: IntegrationSubTab; label: string; desc: string; icon: IconsaxName }> = [
  {
    id: 'webhooks',
    label: 'Webhooks & Chaves API',
    desc: 'Conecte sistemas externos, gere chaves API e envie/receba eventos assinados HMAC.',
    icon: 'link',
  },
  {
    id: 'workflows',
    label: 'Automações Visuais (n8n)',
    desc: 'Fluxos visuais sem código com gatilhos de WhatsApp, condições e ações.',
    icon: 'cpu',
  },
  {
    id: 'omnichannel',
    label: 'Ponte Telegram & Discord',
    desc: 'Espelhe grupos do WhatsApp com bots do Telegram e canais do Discord.',
    icon: 'global',
  },
  {
    id: 'mcp',
    label: 'Assistente & Servidores MCP',
    desc: 'Diagnóstico 360°, Blueprints prontos e ferramentas JSON-RPC MCP.',
    icon: 'flash',
  },
];

export function IntegrationsHubTab({
  onNavigate,
  initialTarget,
  onConsumeTarget,
}: {
  onNavigate: (tab: AppTab, target?: DeepNavigationTarget) => void;
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
}) {
  const [active, setActive] = useState<IntegrationSubTab>('webhooks');

  useEffect(() => {
    if (!initialTarget?.subTab) return;
    const raw = initialTarget.subTab;
    if (raw === 'webhooks' || raw === 'api_keys') {
      setActive('webhooks');
    } else if (raw === 'workflows') {
      setActive('workflows');
    } else if (raw === 'omnichannel') {
      setActive('omnichannel');
    } else if (raw === 'mcp' || raw === 'mcp_setup') {
      setActive('mcp');
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);

  const currentMeta = INTEGRATION_TABS.find((t) => t.id === active) || INTEGRATION_TABS[0];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Avançado · Integrações, Automações & API"
        description="Todas as ferramentas técnicas unificadas em um só lugar — sem poluir o menu principal de quem usa o bot no dia a dia."
      />

      <SectionGuideBanner
        title="Área Avançada (Opcional)"
        summary="Você não precisa mexer aqui para o bot funcionar 100% no WhatsApp! Use esta central somente quando quiser integrar webhooks, chaves API externas, fluxos estilo n8n, espelhamento com Telegram/Discord ou servidores MCP."
        faqCategory="integracoes-api"
        icon="link"
        onNavigate={onNavigate}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {INTEGRATION_TABS.map((t) => {
          const isSelected = active === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActive(t.id)}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer space-y-1 ${
                isSelected
                  ? 'bg-[var(--accent)]/12 border-[var(--accent)] ring-1 ring-[var(--accent)]/40'
                  : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/40'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--foreground)]">
                <AnimatedIconsax
                  name={t.icon}
                  size={16}
                  className={isSelected ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}
                />
                <span>{t.label}</span>
              </div>
              <p className="text-[11px] text-[var(--muted)] leading-snug">{t.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="pt-1">
        <Suspense
          fallback={
            <div className="py-12 text-center text-xs text-[var(--muted)]">
              Carregando {currentMeta.label}...
            </div>
          }
        >
          {active === 'webhooks' && <WebhooksTab initialTarget={initialTarget} onConsumeTarget={onConsumeTarget} />}
          {active === 'workflows' && <WorkflowsTab />}
          {active === 'omnichannel' && <OmnichannelTab />}
          {active === 'mcp' && <McpSetupHubTab onNavigate={onNavigate} />}
        </Suspense>
      </div>
    </div>
  );
}
