import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedCard,
  AnimatedDialog,
  AnimatedSheet,
  AnimatedSwitch,
  AnimatedTabs,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { CountingNumber, GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { Plan, SuperAdminTenant } from '@/types';

interface ClientFormState {
  name: string;
  username: string;
  email: string;
  secondaryEmail: string;
  password: string;
  cpf: string;
  rg: string;
  phone: string;
  phone2: string;
  addressZip: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  addressNeighborhood: string;
  addressCity: string;
  addressState: string;
  workspaceName: string;
  planId: string;
  subscriptionStatus: 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'SUSPENDED' | 'CANCELLED';
  days: number;
  billingDueDay: number;
  paymentGateway: 'mercadopago' | 'paypal' | 'manual';
  autoRenew: boolean;
  ownerActive: boolean;
  billingNotes: string;
  notes: string;
}

const EMPTY_FORM: ClientFormState = {
  name: '',
  username: '',
  email: '',
  secondaryEmail: '',
  password: '',
  cpf: '',
  rg: '',
  phone: '',
  phone2: '',
  addressZip: '',
  addressStreet: '',
  addressNumber: '',
  addressComplement: '',
  addressNeighborhood: '',
  addressCity: '',
  addressState: '',
  workspaceName: '',
  planId: 'plan-pro',
  subscriptionStatus: 'TRIAL',
  days: 7,
  billingDueDay: 10,
  paymentGateway: 'mercadopago',
  autoRenew: true,
  ownerActive: true,
  billingNotes: '',
  notes: '',
};

export function SuperAdminTab({ onImpersonated }: { onImpersonated: () => void }) {
  const { impersonateTenant } = useAuth();
  const [overview, setOverview] = useState<any>(null);
  const [tenants, setTenants] = useState<SuperAdminTenant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [clientTab, setClientTab] = useState<'identity' | 'address' | 'billing'>('identity');
  const [editingTenantId, setEditingTenantId] = useState<string | null>(null);
  const [form, setForm] = useState<ClientFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [showClientPassword, setShowClientPassword] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [confirmAction, setConfirmAction] = useState<
    { kind: 'delete_tenant'; id: string; name: string } | { kind: 'delete_plan'; pl: any } | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState<string | null>(null);
  const [planSaving, setPlanSaving] = useState(false);
  const [planModalError, setPlanModalError] = useState<string | null>(null);
  const [planForm, setPlanForm] = useState({
    name: '',
    description: '',
    priceMonthly: 19.9,
    defaultTrialDays: 7,
    maxChips: 2,
    maxGroups: 10,
    maxCommunities: 2,
    aiMonthlyLimit: 5000,
    allowGlobalAiKey: false,
    isActive: true,
    sortOrder: 10,
    featuresText: '',
  });

  const openCreatePlanModal = () => {
    setEditingPlanId(null);
    setPlanModalError(null);
    setPlanForm({
      name: '',
      description: '',
      priceMonthly: 19.9,
      defaultTrialDays: 7,
      maxChips: 2,
      maxGroups: 10,
      maxCommunities: 2,
      aiMonthlyLimit: 5000,
      allowGlobalAiKey: false,
      isActive: true,
      sortOrder: plans.length + 1,
      featuresText: 'Acesso completo ao painel\nWorkflows internos e Webhooks\nChip WhatsApp e API de IA por conta do cliente',
    });
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (pl: any) => {
    setEditingPlanId(pl.id);
    setPlanModalError(null);
    const feats = Array.isArray(pl.features) ? pl.features : [];
    setPlanForm({
      name: pl.name || '',
      description: pl.description || '',
      priceMonthly: Number(pl.priceMonthly ?? 0),
      defaultTrialDays: Number(pl.defaultTrialDays ?? 7),
      maxChips: Number(pl.maxChips ?? 1),
      maxGroups: Number(pl.maxGroups ?? 5),
      maxCommunities: Number(pl.maxCommunities ?? 1),
      aiMonthlyLimit: Number(pl.aiMonthlyLimit ?? 1000),
      allowGlobalAiKey: Boolean(pl.allowGlobalAiKey),
      isActive: pl.isActive !== false,
      sortOrder: Number(pl.sortOrder ?? 0),
      featuresText: feats.join('\n'),
    });
    setPlanModalOpen(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setPlanModalError(null);
    if (!planForm.name.trim()) {
      setPlanModalError('Informe o nome do plano antes de salvar.');
      return;
    }
    setPlanSaving(true);
    setFeedback(null);
    try {
      const features = planForm.featuresText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        name: planForm.name.trim(),
        description: planForm.description.trim(),
        priceMonthly: Number(planForm.priceMonthly),
        defaultTrialDays: Number(planForm.defaultTrialDays),
        maxChips: Number(planForm.maxChips),
        maxGroups: Number(planForm.maxGroups),
        maxCommunities: Number(planForm.maxCommunities),
        aiMonthlyLimit: Number(planForm.aiMonthlyLimit),
        allowGlobalAiKey: Boolean(planForm.allowGlobalAiKey),
        isActive: Boolean(planForm.isActive),
        sortOrder: Number(planForm.sortOrder),
        features,
      };
      if (editingPlanId) {
        await apiFetch(`/api/super-admin/plans/${editingPlanId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: `Plano "${payload.name}" atualizado com sucesso.` });
      } else {
        await apiFetch('/api/super-admin/plans', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback({ type: 'ok', text: `Plano "${payload.name}" criado no catálogo BYO.` });
      }
      setPlanModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setPlanModalError(err?.message || 'Erro ao salvar plano.');
    } finally {
      setPlanSaving(false);
    }
  };

  const handleDeletePlan = async (pl: any) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ deleted?: boolean; archived?: boolean; message?: string }>(
        `/api/super-admin/plans/${pl.id}`,
        { method: 'DELETE' }
      );
      setFeedback({
        type: 'ok',
        text: res?.message || (res?.archived ? `Plano "${pl.name}" desativado.` : `Plano "${pl.name}" removido.`),
      });
      await loadAll();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao remover plano.' });
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.kind === 'delete_tenant') {
        await apiFetch(`/api/super-admin/tenants/${confirmAction.id}`, { method: 'DELETE' });
        setFeedback({ type: 'ok', text: `Cliente "${confirmAction.name}" excluído permanentemente.` });
        await loadAll();
      } else if (confirmAction.kind === 'delete_plan') {
        await handleDeletePlan(confirmAction.pl);
      }
      setConfirmAction(null);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao executar ação.' });
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadAll = async () => {
    try {
      const [ovRes, tRes, plRes, pyRes] = await Promise.all([
        apiFetch<{ overview: any }>('/api/super-admin/overview'),
        apiFetch<{ tenants: SuperAdminTenant[] }>('/api/super-admin/tenants'),
        apiFetch<{ plans: Plan[] }>('/api/super-admin/plans'),
        apiFetch<{ payments: any[] }>('/api/super-admin/payments'),
      ]);
      setOverview(ovRes.overview);
      setTenants(tRes.tenants || []);
      setPlans(plRes.plans || []);
      setPayments(pyRes.payments || []);
    } catch {}
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openCreateModal = () => {
    setEditingTenantId(null);
    setClientTab('identity');
    setModalError(null);
    setShowClientPassword(false);
    setForm({
      ...EMPTY_FORM,
      planId: plans[1]?.id || plans[0]?.id || 'plan-pro',
    });
    setModalOpen(true);
  };

  const openEditModal = (t: SuperAdminTenant) => {
    setEditingTenantId(t.id);
    setClientTab('identity');
    setModalError(null);
    setShowClientPassword(false);
    setForm({
      name: t.ownerName || '',
      username: t.ownerUsername || '',
      email: t.ownerEmail || '',
      secondaryEmail: t.ownerSecondaryEmail || '',
      password: '',
      cpf: t.ownerCpf || '',
      rg: t.ownerRg || '',
      phone: t.ownerPhone || '',
      phone2: t.ownerPhone2 || '',
      addressZip: t.ownerAddressZip || '',
      addressStreet: t.ownerAddressStreet || '',
      addressNumber: t.ownerAddressNumber || '',
      addressComplement: t.ownerAddressComplement || '',
      addressNeighborhood: t.ownerAddressNeighborhood || '',
      addressCity: t.ownerAddressCity || '',
      addressState: t.ownerAddressState || '',
      workspaceName: t.name || '',
      planId: t.planId || 'plan-pro',
      subscriptionStatus: t.subscriptionStatus,
      days: t.trialDays || 7,
      billingDueDay: t.billingDueDay || 10,
      paymentGateway: t.paymentGateway || 'mercadopago',
      autoRenew: t.autoRenew,
      ownerActive: t.ownerActive,
      billingNotes: t.billingNotes || '',
      notes: t.ownerNotes || '',
    });
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setModalError(null);
    if (!form.name.trim()) {
      setClientTab('identity');
      setModalError('Informe o Nome Completo do responsável na aba 1.');
      return;
    }
    if (!form.email.trim()) {
      setClientTab('billing');
      setModalError('Informe o E-mail Principal de acesso na aba 3.');
      return;
    }
    if (form.password.trim().length > 0 && form.password.trim().length < 6) {
      setClientTab('billing');
      setModalError('A senha deve ter no mínimo 6 caracteres (ou deixe vazia para manter/padrão).');
      return;
    }
    setSubmitting(true);
    try {
      if (editingTenantId) {
        await apiFetch(`/api/super-admin/tenants/${editingTenantId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: form.workspaceName || form.name,
            planId: form.planId,
            subscriptionStatus: form.subscriptionStatus,
            trialDays: form.days,
            autoRenew: form.autoRenew,
            billingDueDay: form.billingDueDay,
            paymentGateway: form.paymentGateway,
            billingNotes: form.billingNotes,
            ownerName: form.name,
            ownerUsername: form.username || undefined,
            ownerEmail: form.email,
            ownerSecondaryEmail: form.secondaryEmail || null,
            ownerPhone: form.phone,
            ownerPhone2: form.phone2,
            ownerCpf: form.cpf,
            ownerRg: form.rg,
            ownerAddressZip: form.addressZip,
            ownerAddressStreet: form.addressStreet,
            ownerAddressNumber: form.addressNumber,
            ownerAddressComplement: form.addressComplement,
            ownerAddressNeighborhood: form.addressNeighborhood,
            ownerAddressCity: form.addressCity,
            ownerAddressState: form.addressState,
            ownerNotes: form.notes,
            ownerActive: form.ownerActive,
            newPassword: form.password.trim().length >= 6 ? form.password.trim() : undefined,
          }),
        });
        setFeedback({ type: 'ok', text: `Cadastro de "${form.name}" atualizado com sucesso.` });
      } else {
        const res = await apiFetch<{ username: string }>('/api/super-admin/tenants', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            workspaceName: form.workspaceName || `Comunidade ${form.name}`,
            password: form.password.trim() || '123456',
          }),
        });
        setFeedback({
          type: 'ok',
          text: `Cliente cadastrado! Usuário de acesso: ${res.username} (Vencimento todo dia ${form.billingDueDay}).`,
        });
      }
      setModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setModalError(err?.message || 'Erro ao salvar cadastro.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGrantDays = async (tenantId: string, days: number, mode: 'trial' | 'active') => {
    await apiFetch(`/api/super-admin/tenants/${tenantId}/grant-days`, {
      method: 'POST',
      body: JSON.stringify({ days, mode }),
    });
    await loadAll();
    setFeedback({ type: 'ok', text: `Concedido +${days} dia(s) (${mode.toUpperCase()}) com sucesso.` });
  };

  const handleImpersonate = async (tenantId: string) => {
    await impersonateTenant(tenantId);
    onImpersonated();
  };

  const filteredTenants = tenants.filter((t) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      t.name.toLowerCase().includes(q) ||
      (t.ownerName || '').toLowerCase().includes(q) ||
      (t.ownerEmail || '').toLowerCase().includes(q) ||
      (t.ownerCpf || '').includes(q) ||
      (t.ownerPhone || '').includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2.5">
            <AnimatedIconsax name="crown" size={26} className="text-[var(--accent)]" preset="float" />
            <GradientText text="11 · Painel do Usuário Geral (Administração SaaS)" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Cadastre novos usuários com ficha completa, gerencie vencimentos e acesse o sistema de qualquer cliente com APIs privadas protegidas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <RippleButton variant="secondary" onClick={loadAll}>
            <AnimatedIconsax name="refresh" size={16} />
            <span>Atualizar</span>
          </RippleButton>
          <RippleButton onClick={openCreateModal}>
            <AnimatedIconsax name="add" size={16} />
            <span>Cadastrar Novo Usuário</span>
          </RippleButton>
        </div>
      </div>

      <GuideBanner
        title="Painel Administrativo Master — Guia Rápido do Dono do SaaS"
        summary="Somente você (Super Admin) enxerga esta tela. Aqui você cadastra clientes manualmente (já que o auto-cadastro público é bloqueado), gerencia vencimentos/dias de teste, configura seus planos BYO e acessa o workspace do cliente para suporte."
        steps={[
          {
            title: '1. Cadastrar Novo Usuário',
            detail:
              'Clique em "Cadastrar Novo Usuário" para preencher Nome, CPF, Endereço, Telefones 1/2, Plano e Dia de Vencimento mensal.',
          },
          {
            title: '2. Acessar Sistema do Cliente (Suporte)',
            detail:
              'Clique no botão "Acessar Sistema" na linha do cliente para ajudar a configurar grupos/comandos. Por segurança e privacidade LGPD, você não vê nem altera as chaves API/Webhooks privados dele.',
          },
          {
            title: '3. Editar Planos BYO',
            detail:
              'Na seção "Planos SaaS — Somente Software BYO", ajuste mensalidades e limites de chips/grupos quando quiser.',
          },
        ]}
        tip="Ao dar +7 dias ou ativar manualmente um cliente via botões rápidos na tabela, o bloqueio de assinatura dele é liberado imediatamente."
      />

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          <AnimatedIconsax name={feedback.type === 'ok' ? 'tickCircle' : 'warning'} size={16} />
          <span>{feedback.text}</span>
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <AnimatedCard tilt className={`p-5 ${cardBg}`}>
            <div className="text-xs text-[var(--muted)] flex items-center justify-between">
              <span>Workspaces</span>
              <AnimatedIconsax name="people" size={18} className="text-[var(--accent)]" />
            </div>
            <div className="text-2xl font-extrabold mt-2">
              <CountingNumber number={overview.totalTenants} />
            </div>
            <div className="text-[11px] text-emerald-400 mt-1">
              {overview.activeCount} Ativos • {overview.trialCount} em Teste
            </div>
          </AnimatedCard>

          <AnimatedCard tilt className={`p-5 ${cardBg}`}>
            <div className="text-xs text-[var(--muted)] flex items-center justify-between">
              <span>Receita Total</span>
              <AnimatedIconsax name="dollar" size={18} className="text-emerald-400" />
            </div>
            <div className="text-2xl font-extrabold mt-2 text-emerald-400">
              <CountingNumber number={Number(overview.totalRevenue || 0)} prefix="R$ " decimals={2} />
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-1">
              Mês: R$ {Number(overview.monthRevenue || 0).toFixed(2).replace('.', ',')}
            </div>
          </AnimatedCard>

          <AnimatedCard tilt className={`p-5 ${cardBg}`}>
            <div className="text-xs text-[var(--muted)]">Chips Online</div>
            <div className="text-2xl font-extrabold mt-2">
              <CountingNumber number={overview.connectedChips} /> / {overview.totalChips}
            </div>
            <div className="text-[11px] text-[var(--muted)] mt-1">Conectados agora</div>
          </AnimatedCard>

          <AnimatedCard tilt className={`p-5 ${cardBg}`}>
            <div className="text-xs text-[var(--muted)]">Grupos na Plataforma</div>
            <div className="text-2xl font-extrabold mt-2">
              <CountingNumber number={overview.totalGroups} />
            </div>
            <div className="text-[11px] text-amber-400 mt-1">{overview.suspendedCount} pendente(s)</div>
          </AnimatedCard>
        </div>
      )}

      <AnimatedCard className={`${cardBg} overflow-hidden p-0`}>
        <div className="p-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div className="font-bold text-sm">Clientes Registrados ({filteredTenants.length})</div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por nome, CPF, e-mail ou telefone..."
            className="nwa-input max-w-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--surface-secondary)] text-[var(--muted)] uppercase border-b border-[var(--border)]">
              <tr>
                <th className="p-3.5">Cliente & Documentos</th>
                <th className="p-3.5">Contato & Endereço</th>
                <th className="p-3.5">Plano & Status</th>
                <th className="p-3.5">Vencimento / Pago</th>
                <th className="p-3.5">Consumo</th>
                <th className="p-3.5 text-right">Administrar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--separator)]">
              {filteredTenants.map((t) => (
                <tr key={t.id} className="hover:bg-[var(--surface-secondary)]/40">
                  <td className="p-3.5">
                    <div className="font-bold text-sm text-[var(--foreground)]">{t.name}</div>
                    <div className="text-[var(--foreground)] mt-0.5">{t.ownerName}</div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Login: <span className="font-mono">{t.ownerUsername}</span>
                      {t.ownerCpf ? ` • CPF: ${t.ownerCpf}` : ''}
                    </div>
                  </td>
                  <td className="p-3.5 space-y-0.5">
                    <div className="text-[var(--foreground)]">{t.ownerEmail}</div>
                    <div className="text-[11px] text-[var(--muted)]">
                      Tel 1: {t.ownerPhone || 'N/I'}
                      {t.ownerPhone2 ? ` • Tel 2: ${t.ownerPhone2}` : ''}
                    </div>
                    {t.ownerAddressCity && (
                      <div className="text-[11px] text-[var(--muted)] truncate max-w-[220px]">
                        {t.ownerAddressStreet ? `${t.ownerAddressStreet}, ${t.ownerAddressNumber || 'S/N'} - ` : ''}
                        {t.ownerAddressCity}/{t.ownerAddressState || ''}
                      </div>
                    )}
                  </td>
                  <td className="p-3.5 space-y-1">
                    <select
                      value={t.planId}
                      onChange={async (e) => {
                        await apiFetch(`/api/super-admin/tenants/${t.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ planId: e.target.value }),
                        });
                        await loadAll();
                      }}
                      className="block px-2 py-1 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                    >
                      {plans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={t.subscriptionStatus}
                      onChange={async (e) => {
                        await apiFetch(`/api/super-admin/tenants/${t.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ subscriptionStatus: e.target.value }),
                        });
                        await loadAll();
                      }}
                      className="block px-2 py-1 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-emerald-400 font-semibold"
                    >
                      <option value="TRIAL">TRIAL</option>
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="PAST_DUE">PAST_DUE</option>
                      <option value="SUSPENDED">SUSPENDED</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                  </td>
                  <td className="p-3.5">
                    <div className="font-semibold text-[var(--foreground)]">
                      Vencimento: todo dia {t.billingDueDay || 10}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {t.currentPeriodEnd
                        ? `Ativo até ${new Date(t.currentPeriodEnd).toLocaleDateString('pt-BR')}`
                        : t.trialEndsAt
                        ? `Trial até ${new Date(t.trialEndsAt).toLocaleDateString('pt-BR')}`
                        : 'Sem prazo'}
                    </div>
                    <div className="text-emerald-400 font-bold mt-0.5">
                      R$ {t.totalPaid.toFixed(2).replace('.', ',')}
                    </div>
                  </td>
                  <td className="p-3.5">
                    <div>
                      Chips: <strong>{t.connectedChipsCount}/{t.chipsCount}</strong> • Grupos:{' '}
                      <strong>{t.groupsCount}</strong>
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">
                      IA: {t.hasCustomGeminiKey ? 'Chave Própria (oculta)' : `${t.aiUsageCount} msgs`}
                    </div>
                  </td>
                  <td className="p-3.5 whitespace-nowrap">
                    <div className="flex flex-nowrap items-center justify-end gap-1.5">
                      <RippleButton size="sm" variant="primary" className="px-2.5 py-1.5" onClick={() => handleImpersonate(t.id)}>
                        <AnimatedIconsax name="eye" size={14} />
                        <span>Acessar Sistema</span>
                      </RippleButton>
                      <RippleButton size="sm" variant="secondary" className="px-2.5 py-1.5" onClick={() => openEditModal(t)}>
                        <AnimatedIconsax name="setting" size={14} />
                        <span>Editar</span>
                      </RippleButton>
                      <IconButton
                        icon="calendar"
                        tone="emerald"
                        title="+30 dias Ativo"
                        onClick={() => handleGrantDays(t.id, 30, 'active')}
                      />
                      <IconButton
                        icon="clock"
                        tone="amber"
                        title="+7 dias Teste"
                        onClick={() => handleGrantDays(t.id, 7, 'trial')}
                      />
                      <IconButton
                        icon="trash"
                        tone="rose"
                        title="Excluir Cliente"
                        onClick={() => setConfirmAction({ kind: 'delete_tenant', id: t.id, name: t.name })}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AnimatedCard>

      {/* Planos SaaS (Software-Only BYO: cliente fornece chips e APIs de IA) */}
      <AnimatedCard className={`${cardBg} overflow-hidden p-0`}>
        <div className="p-4 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm flex items-center gap-2">
              <AnimatedIconsax name="card" size={18} className="text-[var(--accent)]" />
              <span>Planos SaaS — Somente Software BYO ({plans.length})</span>
            </div>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Você fornece apenas a plataforma e automação: chips WhatsApp e chaves de IA ficam por conta de cada cliente.
            </p>
          </div>
          <RippleButton onClick={openCreatePlanModal} className="text-xs px-3 py-1.5">
            <AnimatedIconsax name="add" size={15} />
            <span>Novo Plano</span>
          </RippleButton>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4">
          {plans.map((pl: any) => (
            <div
              key={pl.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-[var(--foreground)]">{pl.name}</div>
                    <div className="text-[11px] font-mono text-[var(--muted)]">{pl.slug}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      pl.isActive !== false
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                        : 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30'
                    }`}
                  >
                    {pl.isActive !== false ? 'Ativo' : 'Inativo'}
                  </span>
                </div>

                <div className="mt-2 flex items-baseline gap-1">
                  <span className="text-2xl font-extrabold text-[var(--accent)]">
                    R$ {Number(pl.priceMonthly ?? 0).toFixed(2).replace('.', ',')}
                  </span>
                  <span className="text-xs text-[var(--muted)]">/mês</span>
                </div>
                {pl.description && (
                  <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">{pl.description}</p>
                )}

                <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]">
                    Chips: <strong className="text-[var(--foreground)]">{pl.maxChips}</strong>
                  </div>
                  <div className="px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]">
                    Grupos: <strong className="text-[var(--foreground)]">{pl.maxGroups}</strong>
                  </div>
                  <div className="px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]">
                    Comunid.: <strong className="text-[var(--foreground)]">{pl.maxCommunities}</strong>
                  </div>
                  <div className="px-2 py-1 rounded bg-[var(--surface)] border border-[var(--border)]">
                    Trial: <strong className="text-[var(--foreground)]">{pl.defaultTrialDays ?? 7}d</strong>
                  </div>
                </div>

                <div className="mt-2 text-[10px]">
                  <span
                    className={`inline-block px-2 py-0.5 rounded border ${
                      pl.allowGlobalAiKey
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                    }`}
                  >
                    {pl.allowGlobalAiKey ? 'Permite IA Global' : 'BYO Chip + BYO API IA'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => openEditPlanModal(pl)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--surface)] hover:bg-[var(--accent)]/15 border border-[var(--border)] text-[var(--foreground)] transition"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAction({ kind: 'delete_plan', pl })}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 transition cursor-pointer"
                >
                  Excluir
                </button>
              </div>
            </div>
          ))}
        </div>
      </AnimatedCard>

      <AnimatedSheet
        open={planModalOpen}
        onClose={() => setPlanModalOpen(false)}
        title={editingPlanId ? `Editar Plano — ${planForm.name}` : 'Novo Plano SaaS (Somente Software BYO)'}
        subtitle="Defina preços acessíveis e limites operacionais. Clientes conectam seus próprios chips e chaves de IA."
        icon="tag"
        size="lg"
        footer={
          <>
            <span className="text-[11px] text-[var(--muted)]">Planos BYO não consomem créditos do servidor</span>
            <div className="flex items-center gap-2">
              <RippleButton type="button" variant="secondary" onClick={() => setPlanModalOpen(false)}>
                <span>Cancelar</span>
              </RippleButton>
              <RippleButton
                type="button"
                disabled={planSaving}
                onClick={() => (document.getElementById('plan-editor-form') as HTMLFormElement | null)?.requestSubmit()}
              >
                <AnimatedIconsax name="tickCircle" size={16} />
                <span>{planSaving ? 'Salvando...' : editingPlanId ? 'Salvar Plano' : 'Criar Plano'}</span>
              </RippleButton>
            </div>
          </>
        }
      >
        <form id="plan-editor-form" noValidate onSubmit={handleSavePlan} className="space-y-4 text-xs">
          {planModalError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2">
              <AnimatedIconsax name="warning" size={16} className="shrink-0" />
              <span>{planModalError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--muted)] mb-1">Nome do Plano *</label>
              <input
                type="text"
                required
                value={planForm.name}
                onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                placeholder="Ex: Start Software"
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Mensalidade (R$) *</label>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={planForm.priceMonthly}
                onChange={(e) => setPlanForm({ ...planForm, priceMonthly: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Máx. Chips WhatsApp (BYO)</label>
              <input
                type="number"
                min={1}
                value={planForm.maxChips}
                onChange={(e) => setPlanForm({ ...planForm, maxChips: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Máx. Grupos</label>
              <input
                type="number"
                min={1}
                value={planForm.maxGroups}
                onChange={(e) => setPlanForm({ ...planForm, maxGroups: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Máx. Comunidades</label>
              <input
                type="number"
                min={1}
                value={planForm.maxCommunities}
                onChange={(e) => setPlanForm({ ...planForm, maxCommunities: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Dias de Trial Padrão</label>
              <input
                type="number"
                min={0}
                value={planForm.defaultTrialDays}
                onChange={(e) => setPlanForm({ ...planForm, defaultTrialDays: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Limite Operações IA/mês</label>
              <input
                type="number"
                min={0}
                value={planForm.aiMonthlyLimit}
                onChange={(e) => setPlanForm({ ...planForm, aiMonthlyLimit: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Ordem no Catálogo</label>
              <input
                type="number"
                value={planForm.sortOrder}
                onChange={(e) => setPlanForm({ ...planForm, sortOrder: Number(e.target.value) })}
                className="nwa-input"
              />
            </div>
          </div>

          <div>
            <label className="block text-[var(--muted)] mb-1">Descrição</label>
            <input
              type="text"
              value={planForm.description}
              onChange={(e) => setPlanForm({ ...planForm, description: e.target.value })}
              placeholder="Somente software: cliente conecta chip e chave de IA própria"
              className="nwa-input"
            />
          </div>

          <div>
            <label className="block text-[var(--muted)] mb-1">Benefícios (1 por linha)</label>
            <textarea
              rows={4}
              value={planForm.featuresText}
              onChange={(e) => setPlanForm({ ...planForm, featuresText: e.target.value })}
              className="nwa-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
              <AnimatedSwitch
                checked={planForm.isActive}
                onCheckedChange={(v) => setPlanForm({ ...planForm, isActive: v })}
                label="Plano ativo para contratação"
              />
            </div>
            <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
              <AnimatedSwitch
                checked={planForm.allowGlobalAiKey}
                onCheckedChange={(v) => setPlanForm({ ...planForm, allowGlobalAiKey: v })}
                label="Permitir chave global do SaaS (desmarcado = BYO)"
              />
            </div>
          </div>
        </form>
      </AnimatedSheet>

      <AnimatedCard className={`${cardBg} overflow-hidden p-0`}>
        <div className="p-4 border-b border-[var(--border)] font-bold text-sm">
          Pagamentos Globais ({payments.length})
        </div>
        <div className="overflow-x-auto max-h-64">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--surface-secondary)] text-[var(--muted)] uppercase border-b border-[var(--border)]">
              <tr>
                <th className="p-3">Cliente</th>
                <th className="p-3">Plano</th>
                <th className="p-3">Gateway</th>
                <th className="p-3">Valor</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--separator)]">
              {payments.map((py) => (
                <tr key={py.id}>
                  <td className="p-3 font-semibold">{py.tenant_name || py.tenant_id}</td>
                  <td className="p-3">{py.plan_name || py.plan_id}</td>
                  <td className="p-3 uppercase">
                    {py.gateway} • {py.method}
                  </td>
                  <td className="p-3 font-bold">R$ {Number(py.amount || 0).toFixed(2).replace('.', ',')}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        py.status === 'approved' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {py.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AnimatedCard>

      {/* Modal Completo de Cadastro & Edicao de Cliente */}
      <AnimatedSheet
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTenantId ? `Editar Cadastro — ${form.workspaceName || form.name}` : 'Cadastrar Novo Cliente / Usuário'}
        subtitle="Preencha os dados completos do titular, endereço, vencimento mensal e plano de acesso."
        icon="securityUser"
        size="xl"
        headerExtra={
          <AnimatedTabs
            value={clientTab}
            onChange={(next) => {
              setModalError(null);
              setClientTab(next);
            }}
            tabs={[
              { id: 'identity', label: '1. Dados Pessoais', icon: 'userTick' },
              { id: 'address', label: '2. Endereço', icon: 'global' },
              { id: 'billing', label: '3. Acesso & Cobrança', icon: 'card' },
            ]}
          />
        }
        footer={
          <>
            <span className="text-[11px] text-[var(--muted)]">
              Obrigatórios (*): Nome Completo (Aba 1) e E-mail Principal (Aba 3)
            </span>
            <div className="flex items-center gap-2">
              <RippleButton type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                <span>Cancelar</span>
              </RippleButton>
              <RippleButton
                type="button"
                disabled={submitting}
                onClick={() => (document.getElementById('tenant-editor-form') as HTMLFormElement | null)?.requestSubmit()}
              >
                <AnimatedIconsax name="tickCircle" size={16} />
                <span>{submitting ? 'Salvando...' : editingTenantId ? 'Salvar Alterações' : 'Criar Cliente & Gerar Acesso'}</span>
              </RippleButton>
            </div>
          </>
        }
      >
        <form id="tenant-editor-form" noValidate onSubmit={handleSaveModal} className="space-y-4 text-xs">
          {modalError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2">
              <AnimatedIconsax name="warning" size={16} className="shrink-0" />
              <span>{modalError}</span>
            </div>
          )}
          {/* Bloco 1: Identidade e Contato */}
          <div className={clientTab === 'identity' ? 'space-y-3' : 'hidden'}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
              1. Dados Pessoais & Contato
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Nome completo do responsável"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Nome do Workspace / Empresa</label>
                <input
                  type="text"
                  value={form.workspaceName}
                  onChange={(e) => setForm({ ...form, workspaceName: e.target.value })}
                  placeholder="Ex: Comunidade Alfa"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">CPF</label>
                <input
                  type="text"
                  value={form.cpf}
                  onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                  placeholder="000.000.000-00"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">RG / Documento</label>
                <input
                  type="text"
                  value={form.rg}
                  onChange={(e) => setForm({ ...form, rg: e.target.value })}
                  placeholder="Número do RG"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Telefone 1 (WhatsApp Principal)</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="5521999999999"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Telefone 2 (Recado / Alternativo)</label>
                <input
                  type="text"
                  value={form.phone2}
                  onChange={(e) => setForm({ ...form, phone2: e.target.value })}
                  placeholder="5521988888888"
                  className="nwa-input"
                />
              </div>
            </div>
          </div>

          {/* Bloco 2: Endereço */}
          <div className={clientTab === 'address' ? 'space-y-3' : 'hidden'}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
              2. Endereço Residencial / Comercial
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[var(--muted)] mb-1">CEP</label>
                <input
                  type="text"
                  value={form.addressZip}
                  onChange={(e) => setForm({ ...form, addressZip: e.target.value })}
                  placeholder="00000-000"
                  className="nwa-input"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[var(--muted)] mb-1">Logradouro / Rua</label>
                <input
                  type="text"
                  value={form.addressStreet}
                  onChange={(e) => setForm({ ...form, addressStreet: e.target.value })}
                  placeholder="Av. Brasil, Rua..."
                  className="nwa-input"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[var(--muted)] mb-1">Número</label>
                <input
                  type="text"
                  value={form.addressNumber}
                  onChange={(e) => setForm({ ...form, addressNumber: e.target.value })}
                  placeholder="100"
                  className="nwa-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[var(--muted)] mb-1">Complemento</label>
                <input
                  type="text"
                  value={form.addressComplement}
                  onChange={(e) => setForm({ ...form, addressComplement: e.target.value })}
                  placeholder="Apto, Bloco, Sala..."
                  className="nwa-input"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[var(--muted)] mb-1">Bairro</label>
                <input
                  type="text"
                  value={form.addressNeighborhood}
                  onChange={(e) => setForm({ ...form, addressNeighborhood: e.target.value })}
                  placeholder="Bairro"
                  className="nwa-input"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[var(--muted)] mb-1">Cidade</label>
                <input
                  type="text"
                  value={form.addressCity}
                  onChange={(e) => setForm({ ...form, addressCity: e.target.value })}
                  placeholder="Cidade"
                  className="nwa-input"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-[var(--muted)] mb-1">UF</label>
                <input
                  type="text"
                  maxLength={2}
                  value={form.addressState}
                  onChange={(e) => setForm({ ...form, addressState: e.target.value.toUpperCase() })}
                  placeholder="RJ"
                  className="nwa-input uppercase"
                />
              </div>
            </div>
          </div>

          {/* Bloco 3: Acesso e Cobrança */}
          <div className={clientTab === 'billing' ? 'space-y-3' : 'hidden'}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
              3. Credenciais de Acesso & Cobrança
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">E-mail Principal *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="cliente@email.com"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Usuário de Login</label>
                <input
                  type="text"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="Opcional (auto se vazio)"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">
                  {editingTenantId ? 'Nova Senha (vazio mantém)' : 'Senha Inicial *'}
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showClientPassword ? 'text' : 'password'}
                    required={!editingTenantId}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={editingTenantId ? 'Deixe vazio para manter' : 'Mín. 6 caracteres'}
                    className="nwa-input pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowClientPassword((prev) => !prev)}
                    title={showClientPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    <AnimatedIconsax name={showClientPassword ? 'eyeSlash' : 'eye'} size={15} />
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Plano</label>
                <select
                  value={form.planId}
                  onChange={(e) => setForm({ ...form, planId: e.target.value })}
                  className="nwa-input nwa-select"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (R$ {p.priceMonthly.toFixed(2).replace('.', ',')})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Status Inicial</label>
                <select
                  value={form.subscriptionStatus}
                  onChange={(e) => setForm({ ...form, subscriptionStatus: e.target.value as any })}
                  className="nwa-input nwa-select"
                >
                  <option value="TRIAL">TESTE (Trial)</option>
                  <option value="ACTIVE">ATIVO (Pago/Liberado)</option>
                  <option value="PAST_DUE">EM ATRASO</option>
                  <option value="SUSPENDED">SUSPENSO</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Dia de Vencimento Mensal</label>
                <select
                  value={form.billingDueDay}
                  onChange={(e) => setForm({ ...form, billingDueDay: Number(e.target.value) })}
                  className="nwa-input nwa-select"
                >
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      Todo dia {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Dias de Validade / Teste</label>
                <input
                  type="number"
                  min={1}
                  value={form.days}
                  onChange={(e) => setForm({ ...form, days: Number(e.target.value) })}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Gateway Preferencial</label>
                <select
                  value={form.paymentGateway}
                  onChange={(e) => setForm({ ...form, paymentGateway: e.target.value as any })}
                  className="nwa-input nwa-select"
                >
                  <option value="mercadopago">Mercado Pago (PIX/Cartão)</option>
                  <option value="paypal" disabled>
                    PayPal (Em construção)
                  </option>
                  <option value="manual">Manual / Transferência</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">E-mail Secundário</label>
                <input
                  type="email"
                  value={form.secondaryEmail}
                  onChange={(e) => setForm({ ...form, secondaryEmail: e.target.value })}
                  placeholder="financeiro@cliente.com"
                  className="nwa-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[var(--muted)] mb-1">Observações Internas</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Anotações sobre o cliente..."
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Notas de Cobrança</label>
                <textarea
                  rows={2}
                  value={form.billingNotes}
                  onChange={(e) => setForm({ ...form, billingNotes: e.target.value })}
                  placeholder="Condições de pagamento, acordos, etc."
                  className="nwa-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
                <AnimatedSwitch
                  checked={form.autoRenew}
                  onCheckedChange={(v) => setForm({ ...form, autoRenew: v })}
                  label="Renovação Automática"
                />
              </div>
              {editingTenantId && (
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
                  <AnimatedSwitch
                    checked={form.ownerActive}
                    onCheckedChange={(v) => setForm({ ...form, ownerActive: v })}
                    label="Login do Usuário Ativo"
                  />
                </div>
              )}
            </div>
          </div>
        </form>
      </AnimatedSheet>

      <AnimatedDialog
        open={Boolean(confirmAction)}
        onClose={() => !confirmBusy && setConfirmAction(null)}
        title={confirmAction?.kind === 'delete_plan' ? 'Remover Plano SaaS' : 'Excluir Cliente Permanentemente'}
        subtitle="Esta ação afeta diretamente os dados do catálogo ou workspace selecionado."
        icon="warning"
        size="sm"
        footer={
          <>
            <RippleButton type="button" variant="secondary" disabled={confirmBusy} onClick={() => setConfirmAction(null)}>
              <span>Cancelar</span>
            </RippleButton>
            <RippleButton type="button" variant="danger" disabled={confirmBusy} onClick={executeConfirmAction}>
              <AnimatedIconsax name="trash" size={15} />
              <span>{confirmBusy ? 'Processando...' : 'Confirmar Exclusão'}</span>
            </RippleButton>
          </>
        }
      >
        <div className="text-xs text-[var(--foreground)] leading-relaxed">
          {confirmAction?.kind === 'delete_tenant' ? (
            <>
              Tem certeza que deseja excluir permanentemente o workspace{' '}
              <strong>"{confirmAction.name}"</strong>, seus grupos, chips e registros vinculados?
            </>
          ) : confirmAction?.kind === 'delete_plan' ? (
            <>
              Confirmar remoção do plano <strong>"{confirmAction.pl?.name}"</strong>? Se houver assinantes vinculados, o plano será arquivado/desativado com segurança.
            </>
          ) : null}
        </div>
      </AnimatedDialog>
    </div>
  );
}
