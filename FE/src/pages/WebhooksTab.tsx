import React, { useCallback, useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { CopyButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { FieldHelp, GuideBanner } from '@/components/HelpGuide';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import type { DeepNavigationTarget } from '@/types';

interface EventCatalogItem {
  key: string;
  label: string;
}

interface OutboundTemplate {
  id: string;
  platform: string;
  name: string;
  description: string;
  howToSetup: string;
  defaultName: string;
  urlPlaceholder: string;
  events: string[];
  retryCount: number;
  headers: Record<string, string>;
}

interface InboundTemplate {
  id: string;
  platform: string;
  name: string;
  description: string;
  targetAction: 'trigger_workflow' | 'send_message' | 'broadcast_admins';
  samplePayload: Record<string, any>;
}

interface OutboundWebhook {
  id: string;
  name: string;
  url: string;
  hasSecret: boolean;
  headers: Record<string, string>;
  events: string[];
  retryCount: number;
  failureCount: number;
  lastStatusCode: number | null;
  lastDeliveryAt: string | null;
  isActive: boolean;
}

interface InboundWebhook {
  id: string;
  name: string;
  endpointKey: string;
  targetAction: 'trigger_workflow' | 'send_message' | 'broadcast_admins';
  targetWorkflowId: string | null;
  targetGroupJid: string | null;
  isActive: boolean;
  hitCount: number;
  lastHitAt: string | null;
}

interface DeliveryLog {
  id: string;
  webhook_id: string;
  webhook_name: string;
  event_name: string;
  status_code: number | null;
  duration_ms: number;
  attempt: number;
  success: number;
  error_message: string | null;
  created_at: string;
}

interface GatewayKeyItem {
  id: string;
  name: string;
  prefix: string;
  isActive: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}

import { BrandMark } from '@/components/icons/BrandMarks';

export function WebhooksTab({
  initialTarget,
  onConsumeTarget,
}: {
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
} = {}) {
  const { webhooksTick, isImpersonating } = useAuth();
  const [subTab, setSubTab] = useState<
    'templates' | 'outbound' | 'inbound' | 'deliveries' | 'api_keys' | 'mcp_hub'
  >('outbound');

  useEffect(() => {
    if (!initialTarget) return;
    if (
      initialTarget.subTab === 'templates' ||
      initialTarget.subTab === 'outbound' ||
      initialTarget.subTab === 'inbound' ||
      initialTarget.subTab === 'deliveries' ||
      initialTarget.subTab === 'api_keys' ||
      initialTarget.subTab === 'mcp_hub'
    ) {
      setSubTab(initialTarget.subTab);
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);
  const [catalog, setCatalog] = useState<EventCatalogItem[]>([]);
  const [outboundTemplates, setOutboundTemplates] = useState<OutboundTemplate[]>([]);
  const [inboundTemplates, setInboundTemplates] = useState<InboundTemplate[]>([]);
  const [outbound, setOutbound] = useState<OutboundWebhook[]>([]);
  const [inbound, setInbound] = useState<InboundWebhook[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryLog[]>([]);
  const [deliveryFilter, setDeliveryFilter] = useState<'all' | 'ok' | 'fail'>('all');
  const [apiKeys, setApiKeys] = useState<GatewayKeyItem[]>([]);
  const [workflows, setWorkflows] = useState<Array<{ id: string; name: string }>>([]);
  const [groups, setGroups] = useState<Array<{ groupJid: string; name: string }>>([]);
  const [restricted, setRestricted] = useState(false);

  // Outbound form state
  const [editingOutId, setEditingOutId] = useState<string | null>(null);
  const [outName, setOutName] = useState('');
  const [outUrl, setOutUrl] = useState('');
  const [outSecret, setOutSecret] = useState('');
  const [outRetry, setOutRetry] = useState(3);
  const [outEvents, setOutEvents] = useState<string[]>(['*']);
  const [outHeadersText, setOutHeadersText] = useState('{}');

  // Inbound form state
  const [inName, setInName] = useState('');
  const [inAction, setInAction] = useState<'trigger_workflow' | 'send_message' | 'broadcast_admins'>('trigger_workflow');
  const [inWorkflowId, setInWorkflowId] = useState('');
  const [inGroupJid, setInGroupJid] = useState('');
  const [sampleJsonPreview, setSampleJsonPreview] = useState<string>('');
  const [revealedSecret, setRevealedSecret] = useState<{ title: string; value: string; extra?: string } | null>(null);

  // Gateway key state
  const [newKeyName, setNewKeyName] = useState('Integração ERP / CRM');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [catRes, outRes, inRes, delRes, wfRes, grpRes, keysRes] = await Promise.all([
        apiFetch<{
          events: EventCatalogItem[];
          outboundTemplates?: OutboundTemplate[];
          inboundTemplates?: InboundTemplate[];
        }>('/api/webhooks/catalog'),
        apiFetch<{ apiAccessRestricted?: boolean; webhooks: OutboundWebhook[] }>('/api/webhooks/outbound'),
        apiFetch<{ apiAccessRestricted?: boolean; inbound: InboundWebhook[] }>('/api/webhooks/inbound'),
        apiFetch<{ apiAccessRestricted?: boolean; deliveries: DeliveryLog[] }>('/api/webhooks/deliveries'),
        apiFetch<{ workflows: Array<{ id: string; name: string }> }>('/api/workflows'),
        apiFetch<{ groups: Array<{ groupJid: string; name: string }> }>('/api/groups'),
        apiFetch<{ apiAccessRestricted?: boolean; keys: GatewayKeyItem[] }>('/api/webhooks/gateway-keys').catch(
          () => ({ apiAccessRestricted: false, keys: [] })
        ),
      ]);
      setCatalog(catRes.events || []);
      setOutboundTemplates(catRes.outboundTemplates || []);
      setInboundTemplates(catRes.inboundTemplates || []);
      setOutbound(outRes.webhooks || []);
      setInbound(inRes.inbound || []);
      setDeliveries(delRes.deliveries || []);
      setWorkflows(wfRes.workflows || []);
      setGroups(grpRes.groups || []);
      setApiKeys(keysRes.keys || []);
      setRestricted(Boolean(outRes.apiAccessRestricted || isImpersonating));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar Webhooks.' });
    }
  }, [isImpersonating]);

  useEffect(() => {
    loadAll();
  }, [loadAll, webhooksTick]);

  const toggleEventSelection = (key: string) => {
    if (key === '*') {
      setOutEvents(['*']);
      return;
    }
    const base = outEvents.filter((e) => e !== '*');
    if (base.includes(key)) {
      const next = base.filter((e) => e !== key);
      setOutEvents(next.length ? next : ['*']);
    } else {
      setOutEvents([...base, key]);
    }
  };

  const resetOutForm = () => {
    setEditingOutId(null);
    setOutName('');
    setOutUrl('');
    setOutSecret('');
    setOutRetry(3);
    setOutEvents(['*']);
    setOutHeadersText('{}');
  };

  const applyOutboundTemplate = (tpl: OutboundTemplate) => {
    setEditingOutId(null);
    setOutName(tpl.defaultName);
    setOutUrl(tpl.urlPlaceholder);
    setOutSecret('');
    setOutRetry(tpl.retryCount);
    setOutEvents(tpl.events);
    setOutHeadersText(JSON.stringify(tpl.headers || {}, null, 2));
    setSubTab('outbound');
    setFeedback({
      type: 'ok',
      text: `Modelo "${tpl.name}" aplicado! Agora substitua apenas a URL pela URL real do seu ${tpl.platform} e clique em Salvar.`,
    });
  };

  const applyInboundTemplate = (tpl: InboundTemplate) => {
    setInName(tpl.name);
    setInAction(tpl.targetAction);
    setSampleJsonPreview(JSON.stringify(tpl.samplePayload, null, 2));
    setSubTab('inbound');
    setFeedback({
      type: 'ok',
      text: `Modelo Inbound "${tpl.name}" carregado! Clique em "Gerar Receptor Inbound" para obter sua URL e Segredo únicos.`,
    });
  };

  const saveOutbound = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy(true);
      setFeedback(null);
      let parsedHeaders: Record<string, string> = {};
      try {
        parsedHeaders = JSON.parse(outHeadersText || '{}');
      } catch {
        throw new Error('JSON de Headers customizados inválido.');
      }
      if (editingOutId) {
        await apiFetch(`/api/webhooks/outbound/${editingOutId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: outName,
            url: outUrl,
            ...(outSecret.trim() ? { secret: outSecret.trim() } : {}),
            headers: parsedHeaders,
            events: outEvents,
            retryCount: outRetry,
          }),
        });
        setFeedback({ type: 'ok', text: 'Webhook de saída atualizado!' });
      } else {
        const res = await apiFetch<{ id: string; secretPreview: string }>('/api/webhooks/outbound', {
          method: 'POST',
          body: JSON.stringify({
            name: outName || 'Webhook NexusWA',
            url: outUrl,
            secret: outSecret.trim() || undefined,
            headers: parsedHeaders,
            events: outEvents,
            retryCount: outRetry,
          }),
        });
        setRevealedSecret({
          title: 'Segredo HMAC-SHA256 do Webhook Criado',
          value: res.secretPreview,
          extra: 'Header enviado em todas as requisições: X-Nexus-Signature: sha256=...',
        });
        setFeedback({ type: 'ok', text: 'Webhook de saída cadastrado e assinado com HMAC-SHA256!' });
      }
      resetOutForm();
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar webhook.' });
    } finally {
      setBusy(false);
    }
  };

  const editOutbound = (w: OutboundWebhook) => {
    setEditingOutId(w.id);
    setOutName(w.name);
    setOutUrl(w.url);
    setOutSecret('');
    setOutRetry(w.retryCount || 3);
    setOutEvents(w.events?.length ? w.events : ['*']);
    setOutHeadersText(JSON.stringify(w.headers || {}, null, 2));
  };

  const toggleOutboundActive = async (w: OutboundWebhook) => {
    await apiFetch(`/api/webhooks/outbound/${w.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !w.isActive }),
    });
    await loadAll();
  };

  const deleteOutbound = async (id: string) => {
    await apiFetch(`/api/webhooks/outbound/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const testOutbound = async (id: string) => {
    try {
      setBusy(true);
      const res = await apiFetch<{ result: { success: boolean; statusCode: number | null; error?: string } }>(
        `/api/webhooks/outbound/${id}/test`,
        { method: 'POST' }
      );
      setFeedback({
        type: res.result.success ? 'ok' : 'err',
        text: res.result.success
          ? `Ping entregue com sucesso! HTTP ${res.result.statusCode}.`
          : `Falha no ping: HTTP ${res.result.statusCode || 'ERR'} (${res.result.error || 'Timeout'}).`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao testar ping.' });
    } finally {
      setBusy(false);
    }
  };

  const createInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy(true);
      const res = await apiFetch<{ id: string; endpointKey: string; rawSecret: string }>('/api/webhooks/inbound', {
        method: 'POST',
        body: JSON.stringify({
          name: inName || 'Gatilho Externo',
          targetAction: inAction,
          targetWorkflowId: inWorkflowId || null,
          targetGroupJid: inGroupJid || null,
        }),
      });
      const fullUrl = `${window.location.origin}/api/webhooks/in/${res.endpointKey}`;
      setRevealedSecret({
        title: 'Webhook de Entrada Criado — Copie seu Segredo Único',
        value: res.rawSecret,
        extra: `URL POST: ${fullUrl} (Header: X-Webhook-Secret)`,
      });
      setInName('');
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao criar inbound webhook.' });
    } finally {
      setBusy(false);
    }
  };

  const deleteInbound = async (id: string) => {
    await apiFetch(`/api/webhooks/inbound/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const replayDelivery = async (id: string) => {
    try {
      setBusy(true);
      const res = await apiFetch<{ result: { success: boolean; statusCode: number | null } }>(
        `/api/webhooks/deliveries/${id}/replay`,
        { method: 'POST' }
      );
      setFeedback({
        type: res.result.success ? 'ok' : 'err',
        text: `Replay enviado: HTTP ${res.result.statusCode || 'ERR'}.`,
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha no replay.' });
    } finally {
      setBusy(false);
    }
  };

  const createGatewayKey = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ rawKey: string }>('/api/webhooks/gateway-keys', {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName }),
      });
      setRevealedSecret({
        title: 'Chave API do Gateway NexusWA Gerada',
        value: res.rawKey,
        extra: 'Envie no header x-api-key ou Authorization: Bearer <sua_chave> nas chamadas /api/gateway/*',
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao gerar chave.' });
    }
  };

  const revokeGatewayKey = async (id: string) => {
    await apiFetch(`/api/webhooks/gateway-keys/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const filteredDeliveries = deliveries.filter((d) => {
    if (deliveryFilter === 'ok') return Boolean(d.success);
    if (deliveryFilter === 'fail') return !d.success;
    return true;
  });

  const successCount = deliveries.filter((d) => Boolean(d.success)).length;

  if (restricted) {
    return (
      <div className="rounded-2xl bg-[var(--surface)] border border-amber-500/40 p-8 text-center space-y-3">
        <AnimatedIconsax name="lock" size={34} variant="Bulk" className="text-amber-400 mx-auto" />
        <div className="text-base font-bold text-[var(--foreground)]">
          Privacidade & Isolamento de Segredos do Cliente
        </div>
        <p className="text-xs text-[var(--muted)] max-w-lg mx-auto leading-relaxed">
          Você está acessando o workspace deste cliente como Administrador Geral. Por política rigorosa de segurança, URLs privadas, segredos HMAC, webhooks e chaves de API do cliente permanecem ocultos e protegidos contra leitura ou alteração.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--foreground)] flex items-center gap-2.5">
            <AnimatedIconsax name="link" size={22} variant="Bulk" className="text-[var(--accent)]" />
            <span>09 · Hub Completo de Webhooks & API Gateway</span>
          </h1>
          <p className="text-xs text-[var(--muted)] mt-1">
            09.1 · Conecte seu CRM, loja, planilhas ou n8n externo com templates prontos, assinatura HMAC-SHA256, replay e API REST.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={subTab === 'templates' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('templates')}
          >
            09.1 Templates Prontos ({outboundTemplates.length + inboundTemplates.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'outbound' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('outbound')}
          >
            09.2 Saída / Outbound ({outbound.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'inbound' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('inbound')}
          >
            09.3 Entrada / Inbound ({inbound.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'deliveries' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('deliveries')}
          >
            Log de Entregas ({deliveries.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'api_keys' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('api_keys')}
          >
            Chaves API Gateway ({apiKeys.length})
          </Button>
          <Button
            size="sm"
            variant={subTab === 'mcp_hub' ? 'primary' : 'secondary'}
            onPress={() => setSubTab('mcp_hub')}
          >
            Hub MCP &amp; Omnichannel
          </Button>
        </div>
      </div>

      {/* Guia Completo Didático */}
      <GuideBanner
        title="Não sabe programar? Entenda como funcionam os Webhooks e por onde começar"
        summary="Webhooks servem para fazer o NexusWA conversar automaticamente com outros sites e aplicativos (Hotmart, Kiwify, Google Planilhas, Discord, n8n externo ou seu ERP)."
        steps={[
          {
            title: '1. Escolha a direção (Sair ou Entrar)',
            detail:
              'Quer AVISAR outro sistema quando algo acontece no grupo? Use "Saída (Outbound)". Quer RECEBER um aviso de venda/formulário e mandar WhatsApp? Use "Entrada (Inbound)".',
          },
          {
            title: '2. Use um Template Pronto',
            detail:
              'Clique na aba "Templates Prontos" no topo para carregar os eventos certos com apenas 1 clique — depois só cole a URL do seu sistema!',
          },
          {
            title: '3. Teste e Acompanhe',
            detail:
              'Use o botão "Testar Ping" e veja na aba "Log de Entregas" se o outro sistema respondeu HTTP 200 (Tudo certo). Se caiu, clique em Replay!',
          },
        ]}
        options={[
          {
            term: 'Saída (Outbound)',
            explanation: 'O NexusWA envia os dados em JSON para fora sempre que acontecer mensagem, entrada, banimento ou revisão REV-XXXX.',
          },
          {
            term: 'Entrada (Inbound)',
            explanation: 'O NexusWA cria uma URL própria para você colar na Hotmart/Kiwify/ERP e disparar mensagens ou fluxos n8n aqui dentro.',
          },
          {
            term: 'Segredo HMAC-SHA256',
            explanation: 'Assinatura de segurança que prova para o seu servidor externo que a requisição veio realmente do NexusWA.',
          },
          {
            term: 'Chaves API Gateway',
            explanation: 'Tokens para o seu software enviar textos ou consultar chips diretamente pela nossa API REST (/api/gateway/*).',
          },
        ]}
        tip="Nunca compartilhe sua Chave API ou Segredo HMAC publicamente. Use sempre variáveis de ambiente ou cofre no servidor de destino."
      />

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
          }`}
        >
          <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
          <span>{feedback.text}</span>
        </div>
      )}

      {revealedSecret && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/40 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-300">{revealedSecret.title}</span>
            <Button size="sm" variant="secondary" onPress={() => setRevealedSecret(null)}>
              Fechar Aviso
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] font-mono text-xs text-[var(--foreground)] select-all break-all">
              {revealedSecret.value}
            </div>
            <CopyButton content={revealedSecret.value} label="Copiar" />
          </div>
          {revealedSecret.extra && <div className="text-[11px] text-[var(--muted)]">{revealedSecret.extra}</div>}
        </div>
      )}

      {/* === TAB HUB MCP & OMNICHANNEL === */}
      {subTab === 'mcp_hub' && (
        <div className="space-y-6">
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[var(--foreground)] flex items-center gap-2">
                  <BrandMark name="rust" size={18} />
                  <span>Hub Streamable HTTP MCP &amp; Roteamento Omnichannel</span>
                </h3>
                <p className="text-xs text-[var(--muted)] mt-1">
                  Arquitetura unificada MCP-first em Rust (Axum + rustls) conectando 21st.dev UI, Meta Business Suite, Telegram, Discord, GitHub e Gateways de Pagamento.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px] font-mono text-teal-400">
                POST /api/v1/mcp
              </span>
            </div>

            {/* Pulsing Streamable HTTP MCP Hub diagram */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)]/70 p-4">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-center">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: '21st.dev MCP', brand: '21st' as const, path: 'https://21st.dev/api/mcp' },
                    { label: 'Mercado Pago MCP', brand: 'mercadopago' as const, path: 'mcp.mercadopago.com' },
                    { label: 'GitHub MCP', brand: 'github' as const, path: 'api.githubcopilot.com/mcp' },
                    { label: 'Meta Business Suite', brand: 'meta' as const, path: 'graph.facebook.com/v22' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 flex items-center gap-2"
                    >
                      <BrandMark name={item.brand} size={17} />
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-[var(--foreground)] truncate">{item.label}</div>
                        <div className="text-[10px] font-mono text-[var(--muted)] truncate">{item.path}</div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-center">
                  <svg viewBox="0 0 240 60" className="w-full max-w-[240px] h-14 overflow-visible" aria-hidden="true">
                    <line x1="8" y1="14" x2="232" y2="30" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
                    <line x1="8" y1="30" x2="232" y2="30" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
                    <line x1="8" y1="46" x2="232" y2="30" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.5" />
                    <line x1="8" y1="14" x2="232" y2="30" className="pulse-line text-teal-400" stroke="currentColor" strokeWidth="2" />
                    <line x1="8" y1="30" x2="232" y2="30" className="pulse-line text-sky-400" stroke="currentColor" strokeWidth="2" />
                    <line x1="8" y1="46" x2="232" y2="30" className="pulse-line text-emerald-400" stroke="currentColor" strokeWidth="2" />
                    <circle cx="8" cy="14" r="3" fill="#0ea5e9" />
                    <circle cx="8" cy="30" r="3" fill="#14b8a6" />
                    <circle cx="8" cy="46" r="3" fill="#10b981" />
                    <circle cx="232" cy="30" r="5" fill="#14b8a6" />
                  </svg>
                </div>

                <div className="rounded-xl border border-teal-500/30 bg-[var(--surface)] p-3 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--foreground)]">
                    <BrandMark name="rust" size={16} />
                    <span>NexusWA Rust MCP Engine</span>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--muted)]">
                    initialize • tools/list • tools/call
                  </div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {['nexuswa_send_omnichannel', 'nexuswa_verify_payment_webhook', 'nexuswa_check_warmup_cap', 'nexuswa_encrypt_credential'].map(
                      (toolName) => (
                        <span
                          key={toolName}
                          className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] font-mono text-[var(--muted)]"
                        >
                          {toolName}
                        </span>
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Copyable JSON configs for MCP clients */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--foreground)]">
                    <BrandMark name="rust" size={16} />
                    <span>Config Streamable HTTP — NexusWA Rust MCP</span>
                  </div>
                  <CopyButton
                    content={JSON.stringify(
                      {
                        mcpServers: {
                          'nexuswa-rust-mcp': {
                            url: `${window.location.origin}/api/v1/mcp`,
                            headers: {
                              Authorization: 'Bearer <NEXUSWA_GATEWAY_KEY>',
                            },
                          },
                        },
                      },
                      null,
                      2,
                    )}
                    label="Copiar JSON"
                  />
                </div>
                <pre className="text-[11px] font-mono text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3 overflow-x-auto">
                  {JSON.stringify(
                    {
                      mcpServers: {
                        'nexuswa-rust-mcp': {
                          url: `${window.location.origin}/api/v1/mcp`,
                          headers: {
                            Authorization: 'Bearer <NEXUSWA_GATEWAY_KEY>',
                          },
                        },
                      },
                    },
                    null,
                    2,
                  )}
                </pre>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--foreground)]">
                    <BrandMark name="21st" size={16} />
                    <span>Config Streamable HTTP — 21st.dev Magic UI MCP</span>
                  </div>
                  <CopyButton
                    content={JSON.stringify(
                      {
                        mcpServers: {
                          '21st': {
                            url: 'https://21st.dev/api/mcp',
                            headers: {
                              'x-api-key': '<YOUR_21ST_API_KEY>',
                            },
                          },
                        },
                      },
                      null,
                      2,
                    )}
                    label="Copiar JSON"
                  />
                </div>
                <pre className="text-[11px] font-mono text-[var(--muted)] bg-[var(--surface)] border border-[var(--border)] rounded-lg p-3 overflow-x-auto">
                  {JSON.stringify(
                    {
                      mcpServers: {
                        '21st': {
                          url: 'https://21st.dev/api/mcp',
                          headers: {
                            'x-api-key': '<YOUR_21ST_API_KEY>',
                          },
                        },
                      },
                    },
                    null,
                    2,
                  )}
                </pre>
              </div>
            </div>
          </div>

          {/* Omnichannel Connectors & Payments Matrix */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                title: 'Meta Business Suite',
                brand: 'meta' as const,
                endpoint: 'https://graph.facebook.com/v22.0',
                badge: 'Em breve',
                status: 'soon' as const,
                summary: 'Exemplo pré-configurado no MCP (WhatsApp Cloud, Instagram, Messenger e Threads). Adicione META_GRAPH_TOKEN para ativar.',
                extraBrands: ['whatsapp', 'instagram', 'facebook', 'threads'] as const,
              },
              {
                title: 'Telegram Bot & Stars',
                brand: 'telegram' as const,
                endpoint: 'https://api.telegram.org/bot<TOKEN>',
                badge: 'Conectado',
                status: 'connected' as const,
                summary: 'Bot autenticado (@nocturnuislux_bot) com moderação, webhooks X-Telegram-Bot-Api-Secret-Token e pagamentos Stars (XTR).',
                extraBrands: ['telegram'] as const,
              },
              {
                title: 'Discord Interactions',
                brand: 'discord' as const,
                endpoint: 'https://discord.com/api/v10',
                badge: 'Em breve',
                status: 'soon' as const,
                summary: 'Exemplo pré-configurado no MCP para Slash Commands e Ed25519 (X-Signature-Ed25519). Adicione DISCORD_BOT_TOKEN para ativar.',
                extraBrands: ['discord'] as const,
              },
              {
                title: 'GitHub MCP & Actions',
                brand: 'github' as const,
                endpoint: 'https://api.githubcopilot.com/mcp/',
                badge: 'Conectado',
                status: 'connected' as const,
                summary: 'Token GitHub autenticado e conectado ao MCP remoto + servidor local para PRs, Actions e webhooks X-Hub-Signature-256.',
                extraBrands: ['github'] as const,
              },
              {
                title: 'Mercado Pago & PIX MCP',
                brand: 'mercadopago' as const,
                endpoint: 'https://mcp.mercadopago.com/mcp',
                badge: 'Conectado',
                status: 'connected' as const,
                summary: 'Conectado ao MCP oficial (11 tools) + checkout PIX QR Code, Preapproval e validação HMAC x-signature ts,v1.',
                extraBrands: ['mercadopago', 'pix'] as const,
              },
              {
                title: 'Apple / Google / Stripe / PayPal',
                brand: 'apple' as const,
                endpoint: '/api/billing/gateways',
                badge: 'Em breve',
                status: 'soon' as const,
                summary: 'Payloads de exemplo prontos para Apple Pay / StoreKit 2, Google Pay / Play Billing, Stripe e PayPal Orders v2.',
                extraBrands: ['apple', 'google', 'stripe', 'paypal'] as const,
              },
            ].map((connector) => (
              <div
                key={connector.title}
                className="m-card-link rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center shrink-0">
                        <BrandMark name={connector.brand} size={18} />
                      </div>
                      <span className="text-sm font-bold text-[var(--foreground)] truncate">{connector.title}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 border ${
                        connector.status === 'connected'
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                      }`}
                    >
                      {connector.badge}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--muted)] leading-relaxed">{connector.summary}</p>
                </div>

                <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {connector.extraBrands.map((b) => (
                      <BrandMark key={b} name={b} size={15} />
                    ))}
                  </div>
                  <span className="text-[10px] font-mono text-[var(--muted)] truncate">{connector.endpoint}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === TAB TEMPLATES PRONTOS === */}
      {subTab === 'templates' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="send" size={18} className="text-emerald-400" />
              <span>Modelos de Saída / Outbound (Do NexusWA para fora)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {outboundTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {tpl.platform}
                      </span>
                      <span className="text-[10px] text-[var(--muted)]">{tpl.retryCount} retentativas</span>
                    </div>
                    <div className="text-sm font-bold text-[var(--foreground)]">{tpl.name}</div>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{tpl.description}</p>
                    <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-[11px] text-[var(--muted)]">
                      <strong className="text-[var(--foreground)]">Como usar: </strong>
                      {tpl.howToSetup}
                    </div>
                  </div>
                  <Button size="sm" variant="primary" onPress={() => applyOutboundTemplate(tpl)}>
                    Usar este Modelo
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-[var(--border)]">
            <div className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="flash" size={18} className="text-sky-400" />
              <span>Modelos de Entrada / Inbound (De fora para o NexusWA)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {inboundTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                        {tpl.platform}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--muted)]">{tpl.targetAction}</span>
                    </div>
                    <div className="text-sm font-bold text-[var(--foreground)]">{tpl.name}</div>
                    <p className="text-xs text-[var(--muted)] leading-relaxed">{tpl.description}</p>
                    <pre className="p-2.5 rounded-xl bg-black/40 border border-[var(--border)] font-mono text-[10px] text-emerald-300 overflow-x-auto">
                      {JSON.stringify(tpl.samplePayload, null, 2)}
                    </pre>
                  </div>
                  <Button size="sm" variant="secondary" onPress={() => applyInboundTemplate(tpl)}>
                    Configurar Receptor com este Modelo
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* === TAB OUTBOUND === */}
      {subTab === 'outbound' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={saveOutbound}
            className="lg:col-span-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-[var(--foreground)]">
                {editingOutId ? 'Editar Webhook de Saída' : 'Novo Webhook Outbound (Assinado HMAC)'}
              </div>
              <Button size="sm" variant="secondary" onPress={() => setSubTab('templates')}>
                Carregar Modelo
              </Button>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">Nome de Identificação</label>
              <input
                value={outName}
                onChange={(e) => setOutName(e.target.value)}
                placeholder="Ex: Meu CRM / Planilha / Discord"
                required
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <FieldHelp>Apenas um rótulo para você reconhecer este endpoint no painel e nos logs.</FieldHelp>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">URL de Destino (HTTPS)</label>
              <input
                type="url"
                value={outUrl}
                onChange={(e) => setOutUrl(e.target.value)}
                placeholder="https://api.seusistema.com/nexus-webhook"
                required
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <FieldHelp>Cole aqui o link que seu n8n externo, Make, Zapier ou servidor gerou para receber dados.</FieldHelp>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[var(--muted)]">Secret HMAC (Opcional)</label>
                <input
                  value={outSecret}
                  onChange={(e) => setOutSecret(e.target.value)}
                  placeholder="Deixe vazio p/ gerar auto"
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--muted)]">Retentativas se falhar</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={outRetry}
                  onChange={(e) => setOutRetry(Number(e.target.value))}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">
                Quais acontecimentos devem disparar este Webhook?
              </label>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {catalog.map((ev) => {
                  const selected = outEvents.includes(ev.key);
                  return (
                    <button
                      key={ev.key}
                      type="button"
                      onClick={() => toggleEventSelection(ev.key)}
                      className={`px-2 py-1 rounded-lg text-[11px] border transition ${
                        selected
                          ? 'bg-[var(--accent)]/20 border-[var(--accent)] text-[var(--accent)] font-semibold'
                          : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                      }`}
                    >
                      {ev.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">Headers HTTP Customizados (JSON)</label>
              <textarea
                rows={3}
                value={outHeadersText}
                onChange={(e) => setOutHeadersText(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] font-mono text-[11px] text-[var(--foreground)]"
              />
              <FieldHelp>
                Deixe <code>{'{}'}</code> se não precisar enviar tokens extras. Para autenticação customizada use ex:{' '}
                <code>{'{"Authorization":"Bearer 123"}'}</code>.
              </FieldHelp>
            </div>

            <div className="flex gap-2">
              <Button type="submit" size="sm" variant="primary" isDisabled={busy}>
                {editingOutId ? 'Salvar Alterações' : 'Cadastrar Webhook'}
              </Button>
              {editingOutId && (
                <Button size="sm" variant="secondary" onPress={resetOutForm}>
                  Cancelar
                </Button>
              )}
            </div>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {outbound.length === 0 ? (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-10 text-center space-y-2 text-xs text-[var(--muted)]">
                <div>Nenhum webhook outbound cadastrado ainda.</div>
                <Button size="sm" variant="secondary" onPress={() => setSubTab('templates')}>
                  Ver 5 Modelos Prontos para Começar
                </Button>
              </div>
            ) : (
              outbound.map((w) => (
                <div
                  key={w.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[var(--foreground)]">{w.name}</span>
                        <Chip size="sm" color={w.isActive ? 'success' : 'default'} variant="soft">
                          {w.isActive ? 'Ativo' : 'Pausado'}
                        </Chip>
                        {w.lastStatusCode && (
                          <Chip size="sm" color={w.lastStatusCode < 300 ? 'success' : 'danger'} variant="soft">
                            HTTP {w.lastStatusCode}
                          </Chip>
                        )}
                      </div>
                      <div className="text-xs font-mono text-[var(--muted)] break-all mt-1">{w.url}</div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" onPress={() => testOutbound(w.id)} isDisabled={busy}>
                        Testar Ping
                      </Button>
                      <Button size="sm" variant="secondary" onPress={() => editOutbound(w)}>
                        Editar
                      </Button>
                      <Button size="sm" variant="secondary" onPress={() => toggleOutboundActive(w)}>
                        {w.isActive ? 'Pausar' : 'Ativar'}
                      </Button>
                      <Button size="sm" variant="danger" onPress={() => deleteOutbound(w.id)}>
                        Excluir
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* === TAB INBOUND === */}
      {subTab === 'inbound' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={createInbound}
            className="lg:col-span-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-[var(--foreground)]">Gerar URL de Entrada (Inbound)</div>
              <Button size="sm" variant="secondary" onPress={() => setSubTab('templates')}>
                Ver Modelos
              </Button>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">Nome do Receptor</label>
              <input
                value={inName}
                onChange={(e) => setInName(e.target.value)}
                placeholder="Ex: Hotmart Compra Aprovada"
                required
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <FieldHelp>Dê o nome do aplicativo externo que vai enviar dados para cá.</FieldHelp>
            </div>
            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">O que o NexusWA deve fazer ao receber?</label>
              <select
                value={inAction}
                onChange={(e) => setInAction(e.target.value as any)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              >
                <option value="trigger_workflow">Executar Automação n8n Interna</option>
                <option value="send_message">Enviar Mensagem WhatsApp (Grupo ou Privado)</option>
                <option value="broadcast_admins">Notificar Grupo da Staff / Administradores</option>
              </select>
              <FieldHelp>
                Escolha "Executar Automação n8n" para lógicas avançadas, ou "Enviar Mensagem" para disparos diretos.
              </FieldHelp>
            </div>
            {inAction === 'trigger_workflow' && (
              <div>
                <label className="text-xs font-semibold text-[var(--muted)]">Fluxo n8n Vinculado (Opcional)</label>
                <select
                  value={inWorkflowId}
                  onChange={(e) => setInWorkflowId(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                >
                  <option value="">Todos fluxos ativos com trigger Inbound</option>
                  {workflows.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {inAction !== 'trigger_workflow' && (
              <div>
                <label className="text-xs font-semibold text-[var(--muted)]">Grupo Destino Padrão</label>
                <select
                  value={inGroupJid}
                  onChange={(e) => setInGroupJid(e.target.value)}
                  className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                >
                  <option value="">Usar telefone/grupo enviado no JSON...</option>
                  {groups.map((g) => (
                    <option key={g.groupJid} value={g.groupJid}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {sampleJsonPreview && (
              <div>
                <div className="text-[11px] font-semibold text-sky-400 mb-1">
                  Exemplo de JSON esperado pelo modelo selecionado:
                </div>
                <pre className="p-2.5 rounded-xl bg-black/40 border border-[var(--border)] font-mono text-[10px] text-emerald-300 overflow-x-auto">
                  {sampleJsonPreview}
                </pre>
              </div>
            )}

            <Button type="submit" size="sm" variant="primary" isDisabled={busy}>
              Gerar Receptor Inbound
            </Button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {inbound.map((item) => {
              const endpointUrl = `${window.location.origin}/api/webhooks/in/${item.endpointKey}`;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[var(--foreground)]">{item.name}</div>
                    <Chip size="sm" color="accent" variant="soft">
                      {item.hitCount} chamadas recebidas
                    </Chip>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] break-all select-all text-[var(--foreground)]">
                      POST {endpointUrl}
                    </span>
                    <CopyButton content={endpointUrl} label="Copiar URL" />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                    <span>
                      Ação: <strong>{item.targetAction}</strong> (envie header <code>X-Webhook-Secret</code>)
                    </span>
                    <Button size="sm" variant="danger" onPress={() => deleteInbound(item.id)}>
                      Remover
                    </Button>
                  </div>
                </div>
              );
            })}
            {inbound.length === 0 && (
              <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-10 text-center space-y-2 text-xs text-[var(--muted)]">
                <div>Nenhum endpoint inbound criado ainda.</div>
                <Button size="sm" variant="secondary" onPress={() => setSubTab('templates')}>
                  Escolher Modelo de Entrada (Hotmart, ERP, Formulário)
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* === TAB LOG DE ENTREGAS === */}
      {subTab === 'deliveries' && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-[var(--foreground)]">
                Registro Detalhado de Disparos (Outbound Logs)
              </div>
              <div className="text-xs text-[var(--muted)]">
                Taxa de sucesso recente: {deliveries.length ? Math.round((successCount / deliveries.length) * 100) : 100}% ({successCount}/{deliveries.length})
              </div>
            </div>
            <div className="flex gap-1.5">
              {(['all', 'ok', 'fail'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setDeliveryFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs border transition ${
                    deliveryFilter === f
                      ? 'bg-[var(--accent)] text-white border-transparent'
                      : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {f === 'all' ? 'Todos' : f === 'ok' ? 'Entregues (2xx)' : 'Com Falha'}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 max-h-[520px] overflow-y-auto">
            {filteredDeliveries.map((d) => (
              <div
                key={d.id}
                className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Chip size="sm" color={d.success ? 'success' : 'danger'} variant="soft">
                      {d.status_code ? `HTTP ${d.status_code}` : 'ERRO'}
                    </Chip>
                    <span className="text-xs font-bold text-[var(--foreground)]">{d.event_name}</span>
                    <span className="text-[11px] text-[var(--muted)]">
                      {d.webhook_name} • {d.duration_ms}ms • tentativa #{d.attempt}
                    </span>
                  </div>
                  {d.error_message && <div className="text-[11px] text-rose-400">{d.error_message}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[var(--muted)]">
                    {new Date(d.created_at).toLocaleString('pt-BR')}
                  </span>
                  <Button size="sm" variant="secondary" onPress={() => replayDelivery(d.id)} isDisabled={busy}>
                    Reenviar (Replay)
                  </Button>
                </div>
              </div>
            ))}
            {filteredDeliveries.length === 0 && (
              <div className="text-xs text-[var(--muted)] py-8 text-center">Nenhum disparo encontrado nesse filtro.</div>
            )}
          </div>
        </div>
      )}

      {/* === TAB CHAVES API GATEWAY === */}
      {subTab === 'api_keys' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={createGatewayKey}
            className="lg:col-span-5 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-4"
          >
            <div className="text-sm font-bold text-[var(--foreground)]">Gerar Token API Gateway REST</div>
            <div>
              <label className="text-xs font-semibold text-[var(--muted)]">Nome da Aplicação Externa</label>
              <input
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
              />
              <FieldHelp>
                Use esta chave caso queira comandar seus chips WhatsApp a partir de outro sistema (/api/gateway/send-text, /api/gateway/check-number, /api/gateway/groups).
              </FieldHelp>
            </div>
            <Button type="submit" size="sm" variant="primary">
              Gerar Chave API
            </Button>

            <div className="p-3 rounded-xl bg-black/40 border border-[var(--border)] text-[11px] font-mono text-emerald-300 space-y-1">
              <div className="text-[10px] uppercase text-[var(--muted)] font-sans font-bold">
                Exemplo rápido de chamada HTTP:
              </div>
              <pre className="whitespace-pre-wrap">{`curl -X POST "${window.location.origin}/api/gateway/send-text" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: SUA_CHAVE" \\
  -d '{"to":"5511999998888","text":"Olá via Gateway!"}'`}</pre>
            </div>
          </form>

          <div className="lg:col-span-7 rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
            <div className="text-sm font-bold text-[var(--foreground)]">Chaves Ativas ({apiKeys.length})</div>
            {apiKeys.map((k) => (
              <div
                key={k.id}
                className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-bold text-[var(--foreground)]">{k.name}</div>
                  <div className="text-[11px] font-mono text-[var(--muted)]">
                    Prefixo: {k.prefix}... • Criada em {new Date(k.createdAt).toLocaleDateString('pt-BR')}
                  </div>
                </div>
                <Button size="sm" variant="danger" onPress={() => revokeGatewayKey(k.id)}>
                  Revogar
                </Button>
              </div>
            ))}
            {apiKeys.length === 0 && (
              <div className="text-xs text-[var(--muted)] py-6 text-center">Nenhuma chave de API emitida ainda.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
