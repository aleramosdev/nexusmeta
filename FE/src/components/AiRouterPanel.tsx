import { useEffect, useState } from 'react';
import { Chip } from '@heroui/react';
import { LiquidButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { apiFetch } from '@/services/api';
import type {
  AiCatalogModel,
  AiModalityScope,
  AiProviderId,
  AiProviderInfo,
  AiTier,
  TenantAiRoute,
} from '@/types';

export interface VaultCredentialSummary {
  id: string;
  provider: string;
  label: string;
  keyPreview: string;
  isActive: boolean;
}

interface AiRouterPanelProps {
  vaultCredentials: VaultCredentialSummary[];
  isImpersonating: boolean;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string } | null) => void;
}

interface DraftAiRoute {
  localKey: string;
  id?: string;
  provider: AiProviderId;
  credentialId: string | null;
  modelId: string;
  tier: AiTier;
  modalityScope: AiModalityScope;
  customBaseUrl: string | null;
  isEnabled: boolean;
  cooldownUntil?: string | null;
  lastError?: string | null;
  lastLatencyMs?: number | null;
}

interface AiDiagnosticsReportUi {
  checkedAt: string;
  killSwitchActive: boolean;
  killSwitchReason: string | null;
  vaultKeys: Array<{
    id: string;
    provider: AiProviderId;
    label: string;
    keyPreview: string;
    decryptedOk: boolean;
    liveCheckOk: boolean;
    modelsCount: number;
    error?: string;
  }>;
  routes: Array<{
    id: string;
    priorityOrder: number;
    provider: AiProviderId;
    modelId: string;
    isEnabled: boolean;
    ok: boolean;
    degradedWarning?: boolean;
    latencyMs: number;
    reply?: string;
    error?: string;
    finishReason?: string;
    fallbackModelUsed?: string;
  }>;
  groups: {
    totalGroups: number;
    botEnabledCount: number;
    aiEnabledCount: number;
    byTriggerMode: Record<string, number>;
  };
  healthyRoutesCount: number;
  blockers: string[];
  summary: string;
}

const MODALITY_LABELS: Record<string, string> = {
  text: 'Texto',
  vision: 'Visão',
  audio: 'Áudio',
  json: 'JSON',
  tools: 'Tools',
};

const SCOPE_LABELS: Array<{ value: AiModalityScope; label: string }> = [
  { value: 'all', label: 'Todas Modalidades' },
  { value: 'text', label: 'Somente Texto' },
  { value: 'vision', label: 'Somente Visão (Imagens)' },
  { value: 'audio', label: 'Somente Áudio (STT/Whisper)' },
  { value: 'json', label: 'Somente JSON / Triagem' },
];

function toDraftRoute(r: TenantAiRoute, idx: number): DraftAiRoute {
  return {
    localKey: r.id || `route-${idx}-${Date.now()}`,
    id: r.id,
    provider: r.provider,
    credentialId: r.credentialId,
    modelId: r.modelId,
    tier: r.tier,
    modalityScope: r.modalityScope,
    customBaseUrl: r.customBaseUrl,
    isEnabled: r.isEnabled,
    cooldownUntil: r.cooldownUntil,
    lastError: r.lastError,
    lastLatencyMs: r.lastLatencyMs,
  };
}

export function AiRouterPanel({ vaultCredentials, isImpersonating, onFeedback }: AiRouterPanelProps) {
  const [providers, setProviders] = useState<AiProviderInfo[]>([]);
  const [catalogModels, setCatalogModels] = useState<AiCatalogModel[]>([]);
  const [liveModels, setLiveModels] = useState<AiCatalogModel[]>([]);
  const [liveSource, setLiveSource] = useState<'idle' | 'live_api' | 'catalog_fallback'>('idle');

  const [tierFilter, setTierFilter] = useState<'free' | 'paid' | 'all'>('free');
  const [providerFilter, setProviderFilter] = useState<AiProviderId | 'all'>('all');
  const [catalogSearch, setCatalogSearch] = useState('');

  const [discoverProvider, setDiscoverProvider] = useState<AiProviderId>('gemini');
  const [discoverCredId, setDiscoverCredId] = useState<string>('');
  const [discoverCustomUrl, setDiscoverCustomUrl] = useState('');
  const [discovering, setDiscovering] = useState(false);

  const [routes, setRoutes] = useState<DraftAiRoute[]>([]);
  const [savingRoutes, setSavingRoutes] = useState(false);
  const [repairingRoutes, setRepairingRoutes] = useState(false);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<AiDiagnosticsReportUi | null>(null);
  const [testingKey, setTestingKey] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; latencyMs: number; msg: string; degradedWarning?: boolean }>
  >({});

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadCatalogAndRoutes = async () => {
    try {
      const [catRes, rtRes] = await Promise.all([
        apiFetch<{ providers: AiProviderInfo[]; models: AiCatalogModel[] }>('/api/ai/catalog'),
        apiFetch<{ routes: TenantAiRoute[] }>('/api/ai/routes'),
      ]);
      setProviders(catRes.providers || []);
      setCatalogModels(catRes.models || []);
      setRoutes((rtRes.routes || []).map(toDraftRoute));
    } catch {
      // ignore initial load failures cleanly
    }
  };

  useEffect(() => {
    void loadCatalogAndRoutes();
  }, []);

  const findCredentialForProvider = (provider: AiProviderId): string | null => {
    const found = vaultCredentials.find((c) => c.provider.toLowerCase() === provider && c.isActive);
    return found ? found.id : null;
  };

  const handleDiscoverModels = async () => {
    setDiscovering(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{
        models: AiCatalogModel[];
        liveCount: number;
        source: 'live_api' | 'catalog_fallback';
      }>('/api/ai/providers/discover-models', {
        method: 'POST',
        body: JSON.stringify({
          provider: discoverProvider,
          credentialId: discoverCredId || findCredentialForProvider(discoverProvider),
          customBaseUrl: discoverProvider === 'custom' ? discoverCustomUrl.trim() || null : null,
        }),
      });
      setLiveModels(res.models || []);
      setLiveSource(res.source);
      setProviderFilter(discoverProvider);
      onFeedback({
        type: 'ok',
        text:
          res.source === 'live_api'
            ? `${res.liveCount} modelo(s) ativos descobertos ao vivo na API ${discoverProvider.toUpperCase()}!`
            : `Usando catálogo verificado para ${discoverProvider.toUpperCase()} (adicione uma chave no cofre para listar modelos extras ao vivo).`,
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao descobrir modelos do provedor.' });
    } finally {
      setDiscovering(false);
    }
  };

  const handleAddCatalogModel = (model: AiCatalogModel) => {
    const scope: AiModalityScope =
      model.modalities.length === 1 && model.modalities[0] === 'audio' ? 'audio' : 'all';
    const next: DraftAiRoute = {
      localKey: `${model.provider}-${model.modelId}-${Date.now()}`,
      provider: model.provider,
      credentialId: findCredentialForProvider(model.provider),
      modelId: model.modelId,
      tier: model.tier,
      modalityScope: scope,
      customBaseUrl: model.provider === 'custom' ? discoverCustomUrl.trim() || null : null,
      isEnabled: true,
    };
    setRoutes((prev) => [...prev, next]);
    onFeedback({
      type: 'ok',
      text: `Modelo "${model.label}" adicionado na posição P${routes.length + 1}. Clique em "Salvar Fila de Fallback" para ativar.`,
    });
  };

  const handleAddBlankRoute = () => {
    const hasGemini = Boolean(findCredentialForProvider('gemini'));
    const defaultProv: AiProviderId = hasGemini ? 'gemini' : 'openrouter';
    setRoutes((prev) => [
      ...prev,
      {
        localKey: `custom-${Date.now()}`,
        provider: defaultProv,
        credentialId: findCredentialForProvider(defaultProv),
        modelId: defaultProv === 'gemini' ? 'gemini-3.8-flash' : 'openrouter/free',
        tier: 'free',
        modalityScope: 'all',
        customBaseUrl: null,
        isEnabled: true,
      },
    ]);
  };

  const handleAutoRepairRoutes = async () => {
    setRepairingRoutes(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{
        routes: TenantAiRoute[];
        verifiedWorking: string[];
        removedBroken: string[];
        summary: string;
      }>('/api/ai/routes/auto-repair', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setRoutes((res.routes || []).map(toDraftRoute));
      setTestResults({});
      onFeedback({
        type: 'ok',
        text: res.summary || `Fila auto-corrigida com ${(res.routes || []).length} rota(s) saudáveis!`,
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao auto-corrigir fila de rotas.' });
    } finally {
      setRepairingRoutes(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setRunningDiagnostics(true);
    onFeedback(null);
    try {
      const res = await apiFetch<{ diagnostics: AiDiagnosticsReportUi }>('/api/ai/diagnostics', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setDiagnostics(res.diagnostics || null);
      if (res.diagnostics) {
        onFeedback({
          type: res.diagnostics.blockers.length === 0 ? 'ok' : 'err',
          text: res.diagnostics.summary,
        });
      }
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao executar Raio-X da IA.' });
    } finally {
      setRunningDiagnostics(false);
    }
  };

  const handleDisableKillSwitchInline = async () => {
    try {
      const res = await apiFetch<{ emergencyKillSwitch: any }>('/api/groups/emergency-killswitch', {
        method: 'POST',
        body: JSON.stringify({ active: false, reason: 'Retomado via Raio-X da IA' }),
      });
      if (res?.emergencyKillSwitch) {
        window.dispatchEvent(new CustomEvent('nexuswa:killswitch-changed', { detail: res.emergencyKillSwitch }));
      }
      await handleRunDiagnostics();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao desativar Botão de Pânico.' });
    }
  };

  const moveRoute = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= routes.length) return;
    setRoutes((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const updateRoute = (idx: number, patch: Partial<DraftAiRoute>) => {
    setRoutes((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeRoute = (idx: number) => {
    setRoutes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveRoutes = async () => {
    setSavingRoutes(true);
    onFeedback(null);
    try {
      const payload = routes.map((r) => ({
        ...(r.id ? { id: r.id } : {}),
        provider: r.provider,
        credentialId: r.credentialId || null,
        modelId: r.modelId.trim(),
        tier: r.tier,
        modalityScope: r.modalityScope,
        customBaseUrl: r.provider === 'custom' ? r.customBaseUrl?.trim() || null : null,
        isEnabled: r.isEnabled,
      }));
      const res = await apiFetch<{ routes: TenantAiRoute[] }>('/api/ai/routes', {
        method: 'PUT',
        body: JSON.stringify({ routes: payload }),
      });
      setRoutes((res.routes || []).map(toDraftRoute));
      onFeedback({
        type: 'ok',
        text: `Fila Multi-IA salva com ${(res.routes || []).length} rota(s) em ordem de fallback automático!`,
      });
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao salvar fila de fallback.' });
    } finally {
      setSavingRoutes(false);
    }
  };

  const handleTestRoute = async (route: DraftAiRoute) => {
    setTestingKey(route.localKey);
    try {
      const res = await apiFetch<{
        ok: boolean;
        latencyMs: number;
        reply?: string;
        error?: string;
        degradedWarning?: boolean;
      }>(
        '/api/ai/routes/test',
        {
          method: 'POST',
          body: JSON.stringify({
            provider: route.provider,
            modelId: route.modelId.trim(),
            credentialId: route.credentialId || null,
            customBaseUrl: route.provider === 'custom' ? route.customBaseUrl?.trim() || null : null,
          }),
        }
      );
      setTestResults((prev) => ({
        ...prev,
        [route.localKey]: {
          ok: Boolean(res.ok),
          latencyMs: res.latencyMs || 0,
          degradedWarning: Boolean(res.degradedWarning),
          msg: res.ok ? res.reply || 'OK' : res.error || 'Falha no provedor',
        },
      }));
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [route.localKey]: {
          ok: false,
          latencyMs: 0,
          msg: err?.message || 'Erro ao testar rota',
        },
      }));
    } finally {
      setTestingKey(null);
    }
  };

  // Combina catalogo curado e modelos live descobertos evitando duplicados
  const mergedCatalog: AiCatalogModel[] = (() => {
    if (liveModels.length === 0) return catalogModels;
    const seen = new Set(liveModels.map((m) => `${m.provider}:${m.modelId}`));
    return [...liveModels, ...catalogModels.filter((m) => !seen.has(`${m.provider}:${m.modelId}`))];
  })();

  const displayedCatalog = mergedCatalog.filter((m) => {
    if (tierFilter !== 'all' && m.tier !== tierFilter) return false;
    if (providerFilter !== 'all' && m.provider !== providerFilter) return false;
    if (catalogSearch.trim()) {
      const q = catalogSearch.trim().toLowerCase();
      return (
        m.label.toLowerCase().includes(q) ||
        m.modelId.toLowerCase().includes(q) ||
        m.provider.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const freeCount = mergedCatalog.filter((m) => m.tier === 'free').length;
  const paidCount = mergedCatalog.filter((m) => m.tier === 'paid').length;

  return (
    <div className="space-y-6">
      {/* FILA ILIMITADA DE FALLBACK MULTI-IA */}
      <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AnimatedIconsax name="cpuSetting" size={20} className="text-emerald-400" preset="pulse" />
            <div>
              <h2 className="text-sm font-bold text-[var(--foreground)]">
                Fila Ilimitada de Fallback Multi-IA (P1 até PN)
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Ordene quantas inteligências e provedores desejar (Gratuitos primeiro, Pagos como backup). Em caso de erro 429/cota ou timeout, o bot troca automaticamente para a próxima rota compatível.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <RippleButton
              type="button"
              variant="secondary"
              disabled={runningDiagnostics || isImpersonating}
              onClick={handleRunDiagnostics}
            >
              <AnimatedIconsax name="shieldSecurity" size={15} spinning={runningDiagnostics} />
              <span>{runningDiagnostics ? 'Analisando IA...' : 'Raio-X Completo'}</span>
            </RippleButton>
            <RippleButton
              type="button"
              variant="secondary"
              disabled={repairingRoutes || isImpersonating}
              onClick={handleAutoRepairRoutes}
            >
              <AnimatedIconsax name="magic" size={15} spinning={repairingRoutes} />
              <span>{repairingRoutes ? 'Corrigindo (<4s)...' : 'Auto-Corrigir Fila (Modelos Ativos)'}</span>
            </RippleButton>
            <RippleButton type="button" variant="secondary" onClick={handleAddBlankRoute}>
              <AnimatedIconsax name="add" size={15} />
              <span>Adicionar Rota Manual</span>
            </RippleButton>
            <LiquidButton type="button" onClick={handleSaveRoutes} disabled={savingRoutes}>
              <AnimatedIconsax name="tickCircle" size={15} />
              <span>{savingRoutes ? 'Salvando Fila...' : `Salvar Fila (${routes.length})`}</span>
            </LiquidButton>
          </div>
        </div>

        {/* RAIO-X COMPLETO DA IA */}
        {diagnostics && (
          <div
            className={`p-4 rounded-xl border text-xs space-y-3 ${
              diagnostics.blockers.length === 0
                ? 'bg-emerald-500/8 border-emerald-500/35'
                : 'bg-rose-500/10 border-rose-500/40'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
                <AnimatedIconsax name="activity" size={15} className="text-[var(--accent)]" />
                <span>Raio-X da IA — {diagnostics.summary}</span>
              </div>
              <span className="text-[10px] font-mono text-[var(--muted)]">
                {new Date(diagnostics.checkedAt).toLocaleTimeString('pt-BR')}
              </span>
            </div>

            {diagnostics.blockers.length > 0 && (
              <div className="space-y-1.5">
                {diagnostics.blockers.map((b, i) => (
                  <div
                    key={i}
                    className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-500/40 text-rose-200 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <AnimatedIconsax name="warning" size={14} className="text-rose-300 shrink-0" />
                      <span>{b}</span>
                    </span>
                    {diagnostics.killSwitchActive && i === 0 && (
                      <button
                        type="button"
                        onClick={handleDisableKillSwitchInline}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] hover:bg-rose-500 cursor-pointer"
                      >
                        Desligar Pânico Agora
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <div className="p-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                <div className="font-bold text-[11px] text-[var(--muted)] uppercase">Chaves no Cofre ({diagnostics.vaultKeys.length})</div>
                {diagnostics.vaultKeys.length === 0 ? (
                  <div className="text-rose-300">Nenhuma chave cadastrada.</div>
                ) : (
                  diagnostics.vaultKeys.map((k) => (
                    <div key={k.id} className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate font-mono">
                        {k.provider.toUpperCase()} ({k.keyPreview})
                      </span>
                      <span className={k.liveCheckOk ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                        {k.liveCheckOk ? `OK (${k.modelsCount})` : k.error || 'ERRO'}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="p-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                <div className="font-bold text-[11px] text-[var(--muted)] uppercase">
                  Rotas Testadas ({diagnostics.healthyRoutesCount}/{diagnostics.routes.length} OK)
                </div>
                {diagnostics.routes.length === 0 ? (
                  <div className="text-[var(--muted)]">Usando fallback automático Gemini.</div>
                ) : (
                  diagnostics.routes.map((rt) => (
                    <div key={rt.id} className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate font-mono">
                        P{rt.priorityOrder} {rt.provider}/{rt.modelId}
                      </span>
                      <span
                        className={
                          !rt.isEnabled
                            ? 'text-[var(--muted)]'
                            : rt.ok
                            ? rt.degradedWarning
                              ? 'text-amber-300 font-bold'
                              : 'text-emerald-400 font-bold'
                            : 'text-rose-400 font-bold'
                        }
                        title={rt.error || rt.reply || ''}
                      >
                        {!rt.isEnabled ? 'PAUSADA' : rt.ok ? `OK ${rt.latencyMs}ms` : 'FALHA'}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="p-3 rounded-lg bg-[var(--surface)] border border-[var(--border)] space-y-1.5">
                <div className="font-bold text-[11px] text-[var(--muted)] uppercase">Prontidão nos Grupos</div>
                <div className="text-[11px] space-y-0.5">
                  <div>Grupos sincronizados: <strong>{diagnostics.groups.totalGroups}</strong></div>
                  <div>Com bot ligado: <strong>{diagnostics.groups.botEnabledCount}</strong></div>
                  <div>
                    Com IA ativada:{' '}
                    <strong className={diagnostics.groups.aiEnabledCount > 0 ? 'text-emerald-400' : 'text-amber-300'}>
                      {diagnostics.groups.aiEnabledCount}
                    </strong>
                  </div>
                  <div className="text-[10px] text-[var(--muted)] pt-0.5">
                    Dica: no WhatsApp envie <code>!testaria</code> em qualquer grupo para testar ao vivo.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {routes.length === 0 ? (
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] text-xs text-[var(--muted)]">
            Nenhuma rota personalizada ativa na fila — o sistema usa a chave Google Gemini padrão/BYOK automaticamente. Clique em qualquer modelo no catálogo abaixo ou em "Adicionar Rota Manual" para montar seu failover Multi-Provedores.
          </div>
        ) : (
          <div className="space-y-2.5">
            {routes.map((r, idx) => {
              const matchingCreds = vaultCredentials.filter(
                (c) => c.provider.toLowerCase() === r.provider && c.isActive
              );
              const ping = testResults[r.localKey];
              const isCooling = r.cooldownUntil && new Date(r.cooldownUntil).getTime() > Date.now();
              const modelLower = r.modelId.toLowerCase();
              const isNonChatWarn = /(?:^|[-_/])tts(?:$|[-_/])|native-audio|imagen|veo|embedding|dall-e/i.test(
                modelLower
              );
              const isDeprecatedWarn =
                r.provider === 'gemini' && /^(?:gemini-1\.|gemini-2\.0|gemini-2\.5)/i.test(modelLower);
              return (
                <div
                  key={r.localKey}
                  className={`p-3.5 rounded-xl bg-[var(--surface-secondary)]/70 border space-y-3 text-xs ${
                    isNonChatWarn || isDeprecatedWarn ? 'border-amber-500/45' : 'border-[var(--border)]'
                  }`}
                >
                  {(isNonChatWarn || isDeprecatedWarn) && (
                    <div className="px-3 py-1.5 rounded-lg bg-amber-500/12 border border-amber-500/35 text-amber-300 text-[11px] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        {isNonChatWarn
                          ? `Atenção: "${r.modelId}" é um modelo especializado (TTS/Imagem/Embedding) e falha no chat/visão. Use "gemini-3.8-flash" ou clique em Auto-Corrigir Fila.`
                          : `Atenção: "${r.modelId}" foi descontinuado pelo Google (404). Clique em "Auto-Corrigir Fila" para migrar para gemini-3.8-flash / gemini-3.5-flash-lite.`}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--accent)]/15 text-[var(--accent)] font-mono font-bold">
                        P{idx + 1}
                      </span>
                      <Chip size="sm" variant="soft" color={r.tier === 'free' ? 'success' : 'warning'}>
                        {r.tier === 'free' ? 'GRATUITO' : 'PAGO'}
                      </Chip>
                      {isCooling && (
                        <Chip size="sm" variant="soft" color="danger">
                          Cooldown até {new Date(r.cooldownUntil!).toLocaleTimeString('pt-BR')}
                        </Chip>
                      )}
                      {r.lastLatencyMs && !ping && (
                        <span className="text-[11px] font-mono text-[var(--muted)]">
                          Último ping: {r.lastLatencyMs}ms
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <AnimatedSwitch
                        checked={r.isEnabled}
                        onCheckedChange={(v) => updateRoute(idx, { isEnabled: v })}
                        label={r.isEnabled ? 'Ativa' : 'Pausada'}
                      />
                      <button
                        type="button"
                        onClick={() => moveRoute(idx, -1)}
                        disabled={idx === 0}
                        title="Subir prioridade"
                        className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40 cursor-pointer"
                      >
                        <AnimatedIconsax name="arrowDown" size={14} className="rotate-180" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRoute(idx, 1)}
                        disabled={idx === routes.length - 1}
                        title="Descer prioridade"
                        className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] disabled:opacity-40 cursor-pointer"
                      >
                        <AnimatedIconsax name="arrowDown" size={14} />
                      </button>
                      <RippleButton
                        type="button"
                        variant="secondary"
                        className="px-2.5 py-1"
                        disabled={testingKey === r.localKey || isImpersonating}
                        onClick={() => handleTestRoute(r)}
                      >
                        <AnimatedIconsax name="flash" size={13} spinning={testingKey === r.localKey} />
                        <span>{testingKey === r.localKey ? 'Testando...' : 'Testar'}</span>
                      </RippleButton>
                      <button
                        type="button"
                        onClick={() => removeRoute(idx)}
                        title="Remover rota"
                        className="p-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <AnimatedIconsax name="trash" size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[var(--muted)] mb-1">Provedor</label>
                      <select
                        value={r.provider}
                        onChange={(e) => {
                          const p = e.target.value as AiProviderId;
                          const provMeta = providers.find((pr) => pr.id === p);
                          updateRoute(idx, {
                            provider: p,
                            tier: provMeta?.hasFreeTier ? 'free' : 'paid',
                            credentialId: findCredentialForProvider(p),
                          });
                        }}
                        className="nwa-input nwa-select"
                      >
                        {providers.length > 0 ? (
                          providers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))
                        ) : (
                          <>
                            <option value="gemini">Google Gemini</option>
                            <option value="groq">Groq Cloud</option>
                            <option value="openrouter">OpenRouter</option>
                            <option value="mistral">Mistral AI</option>
                            <option value="openai">OpenAI</option>
                            <option value="anthropic">Anthropic</option>
                            <option value="deepseek">DeepSeek</option>
                            <option value="custom">Custom OpenAI-Compatible</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--muted)] mb-1">Chave do Cofre</label>
                      <select
                        value={r.credentialId || ''}
                        onChange={(e) => updateRoute(idx, { credentialId: e.target.value || null })}
                        className="nwa-input nwa-select"
                      >
                        <option value="">
                          {r.provider === 'gemini' ? 'Chave Gemini BYOK / Global' : 'Automático por Provedor'}
                        </option>
                        {matchingCreds.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label} ({c.keyPreview})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="lg:col-span-2">
                      <label className="block text-[11px] text-[var(--muted)] mb-1">ID do Modelo</label>
                      <input
                        type="text"
                        value={r.modelId}
                        onChange={(e) => updateRoute(idx, { modelId: e.target.value })}
                        placeholder="Ex: llama-3.3-70b-versatile ou gpt-4o-mini"
                        className="nwa-input font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-[var(--muted)] mb-1">Escopo &amp; Custo</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={r.modalityScope}
                          onChange={(e) => updateRoute(idx, { modalityScope: e.target.value as AiModalityScope })}
                          className="nwa-input nwa-select"
                        >
                          {SCOPE_LABELS.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={r.tier}
                          onChange={(e) => updateRoute(idx, { tier: e.target.value as AiTier })}
                          className="nwa-input nwa-select"
                        >
                          <option value="free">Gratuito</option>
                          <option value="paid">Pago</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {r.provider === 'custom' && (
                    <div>
                      <label className="block text-[11px] text-[var(--muted)] mb-1">
                        Endpoint HTTPS Base OpenAI-Compatible (protegido contra SSRF/IPs locais)
                      </label>
                      <input
                        type="url"
                        value={r.customBaseUrl || ''}
                        onChange={(e) => updateRoute(idx, { customBaseUrl: e.target.value })}
                        placeholder="https://api.together.xyz/v1"
                        className="nwa-input font-mono"
                      />
                    </div>
                  )}

                  {(ping || r.lastError) && (
                    <div
                      className={`px-3 py-1.5 rounded-lg text-[11px] font-mono ${
                        ping?.ok && ping?.degradedWarning
                          ? 'bg-amber-500/12 text-amber-300 border border-amber-500/35'
                          : ping?.ok
                          ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                          : 'bg-rose-500/10 text-rose-300 border border-rose-500/30'
                      }`}
                    >
                      {ping
                        ? `${ping.ok ? (ping.degradedWarning ? 'CHAVE OK (PICO 503)' : 'OK') : 'FALHA'} (${ping.latencyMs}ms): ${ping.msg}`
                        : `Última falha registrada: ${r.lastError}`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </AnimatedCard>

      {/* CATÁLOGO CURADO (GRATUITOS VS PAGOS) + DESCOBERTA AO VIVO */}
      <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AnimatedIconsax name="magic" size={20} className="text-cyan-400" />
            <div>
              <h2 className="text-sm font-bold text-[var(--foreground)]">
                Catálogo de Provedores &amp; Modelos Verificados (Gratuitos vs Pagos)
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Adicione modelos gratuitos (Free Tier) ou pagos diretamente para a fila de fallback em 1 clique, ou descubra ao vivo na API do provedor.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setTierFilter('free')}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition ${
                tierFilter === 'free'
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
              }`}
            >
              Gratuitos ({freeCount})
            </button>
            <button
              type="button"
              onClick={() => setTierFilter('paid')}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition ${
                tierFilter === 'paid'
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                  : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
              }`}
            >
              Pagos ({paidCount})
            </button>
            <button
              type="button"
              onClick={() => setTierFilter('all')}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer transition ${
                tierFilter === 'all'
                  ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
              }`}
            >
              Todos
            </button>
          </div>
        </div>

        {/* Descoberta ao vivo + filtro */}
        <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs items-end">
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Filtrar Catálogo</label>
            <select
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value as AiProviderId | 'all')}
              className="nwa-input nwa-select"
            >
              <option value="all">Todos os Provedores</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.hasFreeTier ? 'Tem Grátis' : 'Pago'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Buscar Modelo</label>
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Llama, Whisper, Gemini, Qwen..."
              className="nwa-input"
            />
          </div>
          <div>
            <label className="block text-[11px] text-[var(--muted)] mb-1">Provedor p/ Descoberta ao Vivo</label>
            <div className="flex gap-1.5">
              <select
                value={discoverProvider}
                onChange={(e) => {
                  const p = e.target.value as AiProviderId;
                  setDiscoverProvider(p);
                  setDiscoverCredId(findCredentialForProvider(p) || '');
                }}
                className="nwa-input nwa-select"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id.toUpperCase()}
                  </option>
                ))}
              </select>
              {discoverProvider === 'custom' && (
                <input
                  type="url"
                  value={discoverCustomUrl}
                  onChange={(e) => setDiscoverCustomUrl(e.target.value)}
                  placeholder="https://.../v1"
                  className="nwa-input"
                />
              )}
            </div>
          </div>
          <RippleButton
            type="button"
            variant="secondary"
            disabled={discovering || isImpersonating}
            onClick={handleDiscoverModels}
          >
            <AnimatedIconsax name="refresh" size={14} spinning={discovering} />
            <span>
              {discovering
                ? 'Consultando /models...'
                : liveSource === 'live_api'
                ? 'Atualizar Modelos Ao Vivo'
                : 'Descobrir Modelos na API'}
            </span>
          </RippleButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs max-h-[380px] overflow-y-auto pr-1">
          {displayedCatalog.map((m) => (
            <div
              key={`${m.provider}:${m.modelId}`}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/55 border border-[var(--border)] flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)]">
                    {m.provider}
                  </span>
                  <Chip size="sm" variant="soft" color={m.tier === 'free' ? 'success' : 'warning'}>
                    {m.tier === 'free' ? 'GRATUITO' : 'PAGO'}
                  </Chip>
                </div>
                <div className="font-bold text-[var(--foreground)]">{m.label}</div>
                <div className="text-[11px] font-mono text-[var(--accent)] break-all">{m.modelId}</div>
                {m.notes && <div className="text-[11px] text-[var(--muted)] leading-snug">{m.notes}</div>}
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {m.modalities.map((mod) => (
                    <span
                      key={mod}
                      className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)]"
                    >
                      {MODALITY_LABELS[mod] || mod}
                    </span>
                  ))}
                  {m.contextWindow ? (
                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--surface)] border border-[var(--border)] text-[var(--muted)] font-mono">
                      {Math.round(m.contextWindow / 1000)}k ctx
                    </span>
                  ) : null}
                </div>
              </div>

              <RippleButton
                type="button"
                variant="secondary"
                className="w-full justify-center py-1.5"
                onClick={() => handleAddCatalogModel(m)}
              >
                <AnimatedIconsax name="add" size={14} />
                <span>Adicionar na Fila (P{routes.length + 1})</span>
              </RippleButton>
            </div>
          ))}
        </div>
      </AnimatedCard>
    </div>
  );
}
