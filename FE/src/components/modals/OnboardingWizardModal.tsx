import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import {
  CopyButton,
  LiquidButton,
  RippleButton,
} from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedProgress,
  AnimatedSheet,
  AnimatedSwitch,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { ErrorShakeBox } from '@/components/transitions/TransitionsKit';
import type {
  AppTab,
  Community,
  DeepNavigationTarget,
  WhatsAppGroup,
  WhatsAppInstance,
} from '@/types';

interface OnboardingWizardModalProps {
  open: boolean;
  onClose: () => void;
  onDismiss: () => Promise<void> | void;
  onNavigate: (tab: AppTab, target?: DeepNavigationTarget) => void;
  onOpenSecurityModal: () => void;
}

const STEPS: Array<{ id: number; title: string; subtitle: string; icon: IconsaxName }> = [
  { id: 1, title: 'Workspace & Alertas', subtitle: 'Marca e WhatsApp do dono', icon: 'setting' },
  { id: 2, title: 'Chip WhatsApp', subtitle: 'Conexão QR ou Pareamento', icon: 'mobileProg' },
  { id: 3, title: 'Agente IA & Chave', subtitle: 'BYOK Gemini / OpenAI', icon: 'magic' },
  { id: 4, title: 'Grupos & Blindagem', subtitle: 'Sincronizar e proteger', icon: 'people' },
  { id: 5, title: 'Pronto p/ Operar', subtitle: 'Resumo e atalhos', icon: 'tickCircle' },
];

export function OnboardingWizardModal({
  open,
  onClose,
  onDismiss,
  onNavigate,
  onOpenSecurityModal,
}: OnboardingWizardModalProps) {
  const { tenant, plan, refreshSession, lastInstanceEvent } = useAuth();

  const [step, setStep] = useState<number>(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  // Passo 1: Workspace & Alertas
  const [brandName, setBrandName] = useState('');
  const [alertPhone, setAlertPhone] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(true);

  // Passo 2: Chips WhatsApp
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [newChipName, setNewChipName] = useState('Chip Principal');
  const [pairingPhone, setPairingPhone] = useState('');
  const [pairingCodeResult, setPairingCodeResult] = useState<string | null>(null);

  // Passo 3: Agente IA
  const [aiName, setAiName] = useState('Gege');
  const [aiRoleTitle, setAiRoleTitle] = useState('Moderador Destemido');
  const [aiPersonality, setAiPersonality] = useState('culto_e_natural');
  const [geminiKey, setGeminiKey] = useState('');
  const [hasSavedGeminiKey, setHasSavedGeminiKey] = useState(false);
  const [vaultCredentialsCount, setVaultCredentialsCount] = useState(0);

  // Passo 4: Comunidades & Grupos
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [applyDefaultShield, setApplyDefaultShield] = useState(true);
  const [applyPresentation, setApplyPresentation] = useState(true);
  const [applyBotEnabled, setApplyBotEnabled] = useState(true);

  const loadWizardData = async () => {
    try {
      const [instRes, aiRes, credRes, grpRes, commRes] = await Promise.all([
        apiFetch<{ instances: WhatsAppInstance[] }>('/api/instances').catch(() => ({ instances: [] })),
        apiFetch<{ config: any }>('/api/ai/config').catch(() => ({ config: null })),
        apiFetch<{ credentials: any[] }>('/api/credentials').catch(() => ({ credentials: [] })),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
        apiFetch<{ communities: Community[] }>('/api/groups/communities').catch(() => ({ communities: [] })),
      ]);

      setInstances(instRes.instances || []);
      if (aiRes.config) {
        setHasSavedGeminiKey(Boolean(aiRes.config.hasCustomGeminiKey));
        setAiName(aiRes.config.aiName || 'Gege');
        setAiRoleTitle(aiRes.config.aiRoleTitle || 'Moderador Destemido');
        setAiPersonality(aiRes.config.aiPersonality || 'culto_e_natural');
      }
      setVaultCredentialsCount((credRes.credentials || []).length);
      setGroups(grpRes.groups || []);
      setCommunities(commRes.communities || []);
    } catch {}
  };

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setPairingCodeResult(null);
    setBrandName(tenant?.customBrandName || tenant?.name || 'NexusWA');
    setAlertPhone(tenant?.alertWhatsappPhone || '');
    setAlertsEnabled(tenant?.alertsEnabled !== false);
    const savedStep = Number(tenant?.globalSettings?.onboarding?.lastStep || 1);
    setStep(savedStep >= 1 && savedStep <= 5 ? savedStep : 1);
    loadWizardData();
  }, [open, tenant?.id]);

  // Atualiza QR / status em tempo real via SSE durante o Passo 2
  useEffect(() => {
    if (!open || !lastInstanceEvent) return;
    setInstances((prev) => {
      const idx = prev.findIndex((i) => i.id === lastInstanceEvent.id);
      if (idx === -1) return [...prev, lastInstanceEvent];
      const next = [...prev];
      next[idx] = { ...next[idx], ...lastInstanceEvent };
      return next;
    });
  }, [open, lastInstanceEvent]);

  const hasConnectedChip = useMemo(() => instances.some((i) => i.status === 'connected'), [instances]);
  const primaryInst = useMemo(
    () => instances.find((i) => i.role === 'PRIMARY') || instances[0] || null,
    [instances]
  );
  const hasAiReady = useMemo(
    () =>
      hasSavedGeminiKey ||
      vaultCredentialsCount > 0 ||
      Boolean(plan?.allowGlobalAiKey) ||
      geminiKey.trim().length >= 8,
    [hasSavedGeminiKey, vaultCredentialsCount, plan?.allowGlobalAiKey, geminiKey]
  );
  const adminGroupsCount = useMemo(() => groups.filter((g) => g.botIsAdmin).length, [groups]);

  const triggerStepError = (text: string) => {
    setFeedback({ type: 'err', text });
    setShakeKey((k) => k + 1);
  };

  const persistOnboardingProgress = async (lastStep: number, completed = false) => {
    await apiFetch('/api/groups/global-settings', {
      method: 'PATCH',
      body: JSON.stringify({
        onboarding: {
          lastStep,
          ...(completed ? { completedAt: new Date().toISOString() } : {}),
        },
      }),
    });
  };

  const handleSaveStep1 = async () => {
    if (!brandName.trim()) {
      triggerStepError('Informe o nome da sua marca ou comunidade para identificar o workspace.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/auth/workspace-settings', {
        method: 'PUT',
        body: JSON.stringify({
          customBrandName: brandName.trim(),
          alertWhatsappPhone: alertPhone.trim(),
          alertsEnabled,
          sendTestAlert: false,
        }),
      });
      await persistOnboardingProgress(2);
      await refreshSession();
      setStep(2);
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao salvar configurações iniciais do workspace.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndConnectChip = async () => {
    setBusy(true);
    setFeedback(null);
    setPairingCodeResult(null);
    try {
      let targetInst = primaryInst;
      if (!targetInst) {
        const created = await apiFetch<{ instance: WhatsAppInstance }>('/api/instances', {
          method: 'POST',
          body: JSON.stringify({ name: newChipName.trim() || 'Chip Principal', role: 'PRIMARY' }),
        });
        targetInst = created.instance;
      }
      await apiFetch(`/api/instances/${targetInst.id}/connect`, {
        method: 'POST',
        body: JSON.stringify({ forceFresh: true }),
      });
      await loadWizardData();
      setFeedback({
        type: 'ok',
        text: 'Sessão iniciada! Leia o QR Code abaixo ou gere o código numérico de 8 dígitos.',
      });
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao iniciar conexão do chip.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPairingCode = async () => {
    if (!primaryInst) {
      triggerStepError('Crie/inicie o Chip Principal primeiro.');
      return;
    }
    if (pairingPhone.replace(/\D/g, '').length < 10) {
      triggerStepError('Digite o número completo com DDI + DDD (ex: 5511999998888).');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ pairingCode: string }>(`/api/instances/${primaryInst.id}/pairing-code`, {
        method: 'POST',
        body: JSON.stringify({ phoneNumber: pairingPhone.trim() }),
      });
      setPairingCodeResult(res.pairingCode);
      setFeedback({
        type: 'ok',
        text: 'Código de pareamento gerado! No WhatsApp do celular vá em Aparelhos Conectados -> Conectar com número.',
      });
      await loadWizardData();
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao gerar código de pareamento.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceStep2 = async () => {
    if (!hasConnectedChip) {
      triggerStepError(
        'Conecte ao menos 1 chip WhatsApp antes de avançar. Escaneie o QR Code ou use o código de pareamento acima.'
      );
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await persistOnboardingProgress(3);
      await refreshSession();
      setStep(3);
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao salvar progresso da etapa 2.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStep3 = async () => {
    if (!aiName.trim()) {
      triggerStepError('Defina um nome para o seu Agente de IA.');
      return;
    }
    if (!hasAiReady) {
      triggerStepError(
        'Cole sua chave da API Gemini (ou adicione outra chave no cofre de IA) antes de avançar.'
      );
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        aiName: aiName.trim(),
        aiRoleTitle: aiRoleTitle.trim() || 'Moderador Destemido',
        aiPersonality,
      };
      if (geminiKey.trim()) {
        payload.geminiApiKey = geminiKey.trim();
      }
      await apiFetch('/api/ai/config', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await persistOnboardingProgress(4);
      setGeminiKey('');
      await loadWizardData();
      await refreshSession();
      setStep(4);
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao salvar configurações da IA.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncGroupsInWizard = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ chipsSynced: number; totalGroups: number }>('/api/groups/sync-all', {
        method: 'POST',
      });
      await loadWizardData();
      setFeedback({
        type: 'ok',
        text: `Sincronização concluída: ${res.totalGroups} grupo(s) e comunidades importados!`,
      });
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao sincronizar comunidades e grupos.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStep4 = async () => {
    if (groups.length === 0) {
      triggerStepError(
        'Sincronize ao menos um grupo do WhatsApp antes de avançar. Clique em "Sincronizar do WhatsApp".'
      );
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const basePatch: Record<string, unknown> = {
        botEnabled: applyBotEnabled,
        presentationEnabled: applyPresentation,
        ...(applyDefaultShield
          ? {
              antiLinkMode: 'whatsapp_groups_only',
              antiFloodEnabled: true,
              antiRaidEnabled: true,
              enforceGlobalBlacklist: true,
            }
          : {}),
      };

      // Aplica em lote para grupos administrados via comunidades ou grupos individuais
      if (communities.length > 0) {
        await Promise.all(
          communities.map((c) =>
            apiFetch(`/api/groups/communities/${c.id}/bulk-config`, {
              method: 'POST',
              body: JSON.stringify({ config: basePatch, onlyAdminGroups: true }),
            }).catch(() => {})
          )
        );
      } else {
        const adminGroups = groups.filter((g) => g.botIsAdmin);
        await Promise.all(
          adminGroups.slice(0, 20).map((g) =>
            apiFetch(`/api/groups/${g.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ config: basePatch }),
            }).catch(() => {})
          )
        );
      }

      await persistOnboardingProgress(5);
      await refreshSession();
      setStep(5);
    } catch (err: any) {
      triggerStepError(err?.message || 'Erro ao aplicar proteções iniciais.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (goToTab?: AppTab, target?: DeepNavigationTarget) => {
    setBusy(true);
    try {
      await persistOnboardingProgress(5, true);
      await refreshSession();
      onClose();
      if (goToTab) onNavigate(goToTab, target);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatedSheet
      open={open}
      onClose={onClose}
      title="Assistente de Configuração Guiada (Passo a Passo)"
      subtitle="Siga a ordem recomendada para evitar falhas entre Chips, IA e Regras de Grupos."
      icon="cpuSetting"
      badge={
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/30">
          Etapa {step} de {STEPS.length}
        </span>
      }
      size="2xl"
      headerExtra={
        <div className="space-y-3">
          <AnimatedProgress value={step} max={STEPS.length} />
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {STEPS.map((s) => {
              const active = step === s.id;
              const completed = step > s.id;
              const locked = s.id > step;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    if (locked) {
                      triggerStepError(
                        `Conclua e salve a etapa ${step} ("${STEPS[step - 1].title}") antes de avançar.`
                      );
                      return;
                    }
                    setFeedback(null);
                    setStep(s.id);
                  }}
                  className={`p-2 rounded-xl border text-left transition flex items-center gap-2 ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--foreground)] cursor-pointer'
                      : completed
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400 cursor-pointer'
                        : 'border-[var(--border)] bg-[var(--surface-secondary)]/50 text-[var(--muted)] opacity-70 cursor-not-allowed'
                  }`}
                >
                  <AnimatedIconsax
                    name={completed ? 'tickCircle' : locked ? 'lock' : s.icon}
                    size={15}
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold truncate">
                      {s.id}. {s.title}
                    </div>
                    <div className="text-[10px] opacity-80 truncate hidden sm:block">{s.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      }
      footer={
        <>
          <div className="flex items-center gap-2">
            {step > 1 && (
              <RippleButton
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setFeedback(null);
                  setStep((s) => Math.max(1, s - 1));
                }}
              >
                <AnimatedIconsax name="arrowLeft" size={14} />
                <span>Voltar</span>
              </RippleButton>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] px-2 py-1 cursor-pointer"
            >
              Configurar Depois
            </button>
          </div>

          <div className="flex items-center gap-2">
            {step === 1 && (
              <LiquidButton type="button" disabled={busy} onClick={handleSaveStep1}>
                <span>{busy ? 'Salvando...' : 'Salvar e Avançar'}</span>
                <AnimatedIconsax name="arrowRight" size={14} />
              </LiquidButton>
            )}
            {step === 2 && (
              <LiquidButton type="button" disabled={busy} onClick={handleAdvanceStep2}>
                <span>{busy ? 'Validando...' : 'Confirmar Chip & Avançar'}</span>
                <AnimatedIconsax name="arrowRight" size={14} />
              </LiquidButton>
            )}
            {step === 3 && (
              <LiquidButton type="button" disabled={busy} onClick={handleSaveStep3}>
                <span>{busy ? 'Salvando...' : 'Salvar IA & Avançar'}</span>
                <AnimatedIconsax name="arrowRight" size={14} />
              </LiquidButton>
            )}
            {step === 4 && (
              <LiquidButton type="button" disabled={busy} onClick={handleSaveStep4}>
                <span>{busy ? 'Aplicando...' : 'Aplicar Proteções & Avançar'}</span>
                <AnimatedIconsax name="arrowRight" size={14} />
              </LiquidButton>
            )}
            {step === 5 && (
              <LiquidButton type="button" disabled={busy} onClick={() => handleCompleteOnboarding('overview')}>
                <AnimatedIconsax name="tickCircle" size={15} />
                <span>{busy ? 'Finalizando...' : 'Concluir Configuração'}</span>
              </LiquidButton>
            )}
          </div>
        </>
      }
    >
      {feedback && (
        <ErrorShakeBox shakeKey={shakeKey} hasError={feedback.type === 'err'}>
          <div
            className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}
          >
            <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
            <span className="min-w-0 break-words">{feedback.text}</span>
          </div>
        </ErrorShakeBox>
      )}

      {/* PASSO 1: WORKSPACE & ALERTAS */}
      {step === 1 && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
            <div className="font-bold text-sm text-[var(--foreground)]">
              1. Identidade da Marca &amp; Alertas Proativos no WhatsApp
            </div>
            <p className="text-[var(--muted)]">
              Personalize como seu painel aparece e informe o WhatsApp do administrador responsável para receber alertas críticos caso algum chip desconecte ou a API falhe.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[var(--muted)] mb-1">Nome da Marca / Workspace *</label>
                <input
                  type="text"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Ex: NexusWA Comunidade VIP"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">
                  WhatsApp de Alertas (DDI + DDD + Número)
                </label>
                <input
                  type="text"
                  value={alertPhone}
                  onChange={(e) => setAlertPhone(e.target.value)}
                  placeholder="Ex: 5511999998888"
                  className="nwa-input"
                />
              </div>
            </div>

            <div className="pt-1">
              <AnimatedSwitch
                checked={alertsEnabled}
                onCheckedChange={setAlertsEnabled}
                label="Enviar alertas automáticos de queda de chip ou erro crítico no WhatsApp acima"
              />
            </div>
          </div>
        </div>
      )}

      {/* PASSO 2: CHIP WHATSAPP */}
      {step === 2 && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[var(--foreground)]">
                  2. Conecte seu Chip WhatsApp Principal
                </div>
                <p className="text-[var(--muted)] mt-0.5">
                  O bot precisa de pelo menos 1 chip conectado para ler seus grupos e moderação em tempo real.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  hasConnectedChip
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                }`}
              >
                {hasConnectedChip ? 'Chip Conectado' : 'Aguardando Pareamento'}
              </span>
            </div>

            {!primaryInst && (
              <div className="flex flex-wrap gap-2 items-end pt-1">
                <div className="flex-1 min-w-[200px]">
                  <label className="block text-[var(--muted)] mb-1">Apelido do Chip Principal</label>
                  <input
                    type="text"
                    value={newChipName}
                    onChange={(e) => setNewChipName(e.target.value)}
                    className="nwa-input"
                  />
                </div>
                <RippleButton type="button" disabled={busy} onClick={handleCreateAndConnectChip}>
                  <AnimatedIconsax name="add" size={15} />
                  <span>{busy ? 'Iniciando...' : 'Criar Chip & Gerar QR'}</span>
                </RippleButton>
              </div>
            )}

            {primaryInst && !hasConnectedChip && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex flex-col items-center justify-center gap-3">
                  {primaryInst.qrCodeDataUrl ? (
                    <>
                      <img
                        src={primaryInst.qrCodeDataUrl}
                        alt="QR Code WhatsApp"
                        className="w-48 h-48 rounded-xl bg-white p-2 object-contain"
                      />
                      <span className="text-[11px] text-center text-[var(--muted)]">
                        WhatsApp &rarr; Aparelhos Conectados &rarr; Conectar um aparelho
                      </span>
                    </>
                  ) : (
                    <>
                      <AnimatedIconsax name="mobileProg" size={32} className="text-[var(--accent)]" />
                      <div className="text-[11px] text-center text-[var(--muted)]">
                        Clique para gerar um QR Code novo para <strong>{primaryInst.name}</strong>.
                      </div>
                      <RippleButton type="button" disabled={busy} onClick={handleCreateAndConnectChip}>
                        <AnimatedIconsax name="refresh" size={14} spinning={busy} />
                        <span>Gerar QR Code</span>
                      </RippleButton>
                    </>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-3">
                  <div className="font-bold text-[var(--foreground)]">Ou conecte via Código de 8 Dígitos</div>
                  <p className="text-[11px] text-[var(--muted)]">
                    Se preferir sem câmera, digite o número com DDI + DDD e confirme no celular.
                  </p>
                  <input
                    type="text"
                    value={pairingPhone}
                    onChange={(e) => setPairingPhone(e.target.value)}
                    placeholder="5511999998888"
                    className="nwa-input"
                  />
                  <RippleButton type="button" variant="secondary" disabled={busy} onClick={handleRequestPairingCode}>
                    <AnimatedIconsax name="key" size={14} />
                    <span>Gerar Código Numérico</span>
                  </RippleButton>

                  {(pairingCodeResult || primaryInst.pairingCode) && (
                    <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-sm text-emerald-400 tracking-widest">
                        {pairingCodeResult || primaryInst.pairingCode}
                      </span>
                      <CopyButton
                        content={pairingCodeResult || primaryInst.pairingCode || ''}
                        label="Copiar"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {instances.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {instances.map((inst) => (
                  <div
                    key={inst.id}
                    className="p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--foreground)] truncate">
                        {inst.name} ({inst.role})
                      </div>
                      <div className="text-[11px] text-[var(--muted)]">
                        {inst.userPhone ? `+${inst.userPhone}` : 'Sem número pareado ainda'}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        inst.status === 'connected'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-amber-500/15 text-amber-400'
                      }`}
                    >
                      {inst.status === 'connected' ? 'Conectado' : inst.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PASSO 3: AGENTE IA BYOK */}
      {step === 3 && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[var(--foreground)]">
                  3. Configure seu Agente de IA &amp; Chave Própria (BYOK)
                </div>
                <p className="text-[var(--muted)] mt-0.5">
                  A chave é criptografada com AES-256-GCM no seu workspace para analisar mídias novas e responder dúvidas.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                  hasSavedGeminiKey || vaultCredentialsCount > 0 || plan?.allowGlobalAiKey
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                }`}
              >
                {hasSavedGeminiKey || vaultCredentialsCount > 0
                  ? 'Chave Configurada'
                  : plan?.allowGlobalAiKey
                    ? 'Plano c/ Chave Global'
                    : 'Chave Necessária'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">Nome do Agente *</label>
                <input
                  type="text"
                  value={aiName}
                  onChange={(e) => setAiName(e.target.value)}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Cargo / Função</label>
                <input
                  type="text"
                  value={aiRoleTitle}
                  onChange={(e) => setAiRoleTitle(e.target.value)}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Personalidade</label>
                <select
                  value={aiPersonality}
                  onChange={(e) => setAiPersonality(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  <option value="culto_e_natural">Culto, Esclarecido e Natural</option>
                  <option value="acolhedor_e_didatico">Acolhedor, Paciente e Didático</option>
                  <option value="academico_historiador">Erudito / Detalhado</option>
                  <option value="direto_e_enigmatico">Direto e Firme</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">
                {hasSavedGeminiKey
                  ? 'Nova Chave Google Gemini (opcional — deixe em branco para manter a chave atual salva)'
                  : 'Chave API Google Gemini (AIza...) *'}
              </label>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={
                  hasSavedGeminiKey
                    ? 'Chave atual ativa no cofre · digite apenas se quiser substituir'
                    : 'Cole aqui sua API Key do Google AI Studio (AIzaSy...)'
                }
                className="nwa-input font-mono"
              />
            </div>
          </div>
        </div>
      )}

      {/* PASSO 4: SINCRONIZAR GRUPOS & BLINDAGEM INICIAL */}
      {step === 4 && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[var(--foreground)]">
                  4. Sincronize suas Comunidades &amp; Grupos
                </div>
                <p className="text-[var(--muted)] mt-0.5">
                  Importe os grupos do aparelho conectado e aplique um pacote inicial seguro de moderação.
                </p>
              </div>
              <RippleButton type="button" disabled={busy} onClick={handleSyncGroupsInWizard}>
                <AnimatedIconsax name="refresh" size={14} spinning={busy} />
                <span>{busy ? 'Sincronizando...' : 'Sincronizar do WhatsApp'}</span>
              </RippleButton>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Comunidades</div>
                <div className="text-lg font-bold text-[var(--foreground)]">{communities.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Total de Grupos</div>
                <div className="text-lg font-bold text-[var(--foreground)]">{groups.length}</div>
              </div>
              <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--muted)]">Sou Admin</div>
                <div className="text-lg font-bold text-emerald-400">{adminGroupsCount}</div>
              </div>
            </div>

            <div className="space-y-2.5 p-3.5 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
              <div className="font-bold text-[var(--foreground)]">
                Padrão recomendado ao avançar (grupos onde sou Admin):
              </div>
              <AnimatedSwitch
                checked={applyBotEnabled}
                onCheckedChange={setApplyBotEnabled}
                label="Ativar operação e comandos do Bot nos grupos administrados"
              />
              <AnimatedSwitch
                checked={applyDefaultShield}
                onCheckedChange={setApplyDefaultShield}
                label="Ativar Blindagem Base (Anti-Link de Grupos, Anti-Flood, Anti-Raid e Blacklist Universal)"
              />
              <AnimatedSwitch
                checked={applyPresentation}
                onCheckedChange={setApplyPresentation}
                label="Exigir Apresentação de novos membros com dispensa de veteranos"
              />
            </div>
          </div>
        </div>
      )}

      {/* PASSO 5: CONCLUSÃO */}
      {step === 5 && (
        <div className="space-y-4 text-xs">
          <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
            <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
              <AnimatedIconsax name="tickCircle" size={20} />
              <span>Workspace Configurado na Ordem Ideal!</span>
            </div>
            <p className="text-[var(--foreground)]/85">
              Todas as etapas essenciais (Workspace, Chip, IA BYOK e Grupos) estão alinhadas. Agora você pode ajustar regras específicas por grupo ou ativar a autenticação 2FA da sua conta.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleCompleteOnboarding('groups')}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-left transition cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-[var(--foreground)]">Abrir Comunidades &amp; Grupos</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Editar regras finas em Configurações Avançadas
                </div>
              </div>
              <AnimatedIconsax name="arrowRight" size={16} className="text-[var(--accent)]" />
            </button>

            <button
              type="button"
              onClick={async () => {
                await handleCompleteOnboarding();
                onOpenSecurityModal();
              }}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-left transition cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-[var(--foreground)]">Ativar Proteção 2FA da Conta</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Configurar TOTP / E-mail em dois fatores
                </div>
              </div>
              <AnimatedIconsax name="shieldSecurity" size={16} className="text-[var(--accent)]" />
            </button>

            <button
              type="button"
              onClick={() => handleCompleteOnboarding('commands')}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-left transition cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-[var(--foreground)]">Personalizar Comandos (!)</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Prefixos, respostas e permissões
                </div>
              </div>
              <AnimatedIconsax name="code" size={16} className="text-[var(--accent)]" />
            </button>

            <button
              type="button"
              onClick={() => handleCompleteOnboarding('workflows')}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-left transition cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-[var(--foreground)]">Explorar Automações n8n</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Fluxos visuais e webhooks de integração
                </div>
              </div>
              <AnimatedIconsax name="flash" size={16} className="text-[var(--accent)]" />
            </button>

            <button
              type="button"
              onClick={async () => {
                await handleCompleteOnboarding();
                onNavigate('overview', { openPwaModal: true });
              }}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-left transition cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-[var(--foreground)]">Instalar App no Celular ou PC</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Android, iPhone (Safari) e Desktop standalone
                </div>
              </div>
              <AnimatedIconsax name="mobile" size={16} className="text-[var(--accent)]" />
            </button>

            <button
              type="button"
              onClick={() => handleCompleteOnboarding('faq')}
              className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)]/50 text-left transition cursor-pointer flex items-center justify-between gap-2"
            >
              <div>
                <div className="font-bold text-[var(--foreground)]">Abrir FAQ &amp; Tutoriais Completos</div>
                <div className="text-[11px] text-[var(--muted)]">
                  Manual minucioso de todas as funções
                </div>
              </div>
              <AnimatedIconsax name="document" size={16} className="text-[var(--accent)]" />
            </button>
          </div>
        </div>
      )}
    </AnimatedSheet>
  );
}
