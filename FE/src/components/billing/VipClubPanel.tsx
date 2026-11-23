import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { WhatsAppGroup } from '@/types';

interface VipPlanItem {
  id: string;
  slug: string;
  checkoutUrl: string;
  name: string;
  description: string;
  price: number;
  durationDays: number;
  graceDays: number;
  targetGroupIds: string[];
  autoApproveJoin: boolean;
  exemptIntroCaptcha: boolean;
  welcomeMessage: string;
  isActive: boolean;
}

interface VipSubscriptionItem {
  id: string;
  vipPlanId: string;
  planName: string;
  memberPhone: string;
  memberName: string;
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  amountPaid: number;
  startsAt: string | null;
  expiresAt: string | null;
  inviteUrlIssued: string | null;
  createdAt: string;
}

interface VipStats {
  totalPlans: number;
  activePlans: number;
  activeMembers: number;
  pendingMembers: number;
  expiredMembers: number;
  estimatedMrr: number;
}

export function VipClubPanel() {
  const [loading, setLoading] = useState(true);
  const [plans, setPlans] = useState<VipPlanItem[]>([]);
  const [subs, setSubs] = useState<VipSubscriptionItem[]>([]);
  const [stats, setStats] = useState<VipStats | null>(null);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED'>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form criar plano VIP
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('29.90');
  const [durationDays, setDurationDays] = useState('30');
  const [graceDays, setGraceDays] = useState('2');
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [autoApproveJoin, setAutoApproveJoin] = useState(true);
  const [exemptIntroCaptcha, setExemptIntroCaptcha] = useState(true);
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  // Form concessão manual VIP
  const [grantPlanId, setGrantPlanId] = useState('');
  const [grantName, setGrantName] = useState('');
  const [grantPhone, setGrantPhone] = useState('');
  const [grantDays, setGrantDays] = useState('30');
  const [granting, setGranting] = useState(false);

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [plansRes, subsRes, grpRes] = await Promise.all([
        apiFetch<{ plans: VipPlanItem[]; stats: VipStats }>('/api/vip-club/plans'),
        apiFetch<{ subscriptions: VipSubscriptionItem[] }>(`/api/vip-club/subscriptions?status=${statusFilter}`),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
      ]);
      const loadedPlans = Array.isArray(plansRes.plans) ? plansRes.plans : [];
      setPlans(loadedPlans);
      setStats(plansRes.stats || null);
      setSubs(Array.isArray(subsRes.subscriptions) ? subsRes.subscriptions : []);
      setGroups(Array.isArray(grpRes.groups) ? grpRes.groups : []);
      setGrantPlanId((prev) => prev || loadedPlans[0]?.id || '');
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao carregar Clube VIP.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const toggleGroupSelection = (gid: string) => {
    setSelectedGroupIds((prev) => (prev.includes(gid) ? prev.filter((x) => x !== gid) : [...prev, gid]));
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || selectedGroupIds.length === 0) {
      notify('err', 'Informe o nome do plano VIP e selecione ao menos 1 grupo WhatsApp.');
      return;
    }
    setSavingPlan(true);
    try {
      await apiFetch('/api/vip-club/plans', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim() || undefined,
          description: description.trim() || undefined,
          price: Number(price.replace(',', '.')) || 29.9,
          durationDays: Number(durationDays) || 30,
          graceDays: Number(graceDays) || 2,
          targetGroupIds: selectedGroupIds,
          autoApproveJoin,
          exemptIntroCaptcha,
          welcomeMessage: welcomeMessage.trim() || undefined,
        }),
      });
      setName('');
      setSlug('');
      setDescription('');
      setWelcomeMessage('');
      setSelectedGroupIds([]);
      notify('ok', 'Plano Clube VIP criado! Copie o link público de checkout PIX para divulgar.');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao criar plano VIP.');
    } finally {
      setSavingPlan(false);
    }
  };

  const handleGrantManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantPlanId || !grantName.trim() || !grantPhone.trim()) return;
    setGranting(true);
    try {
      await apiFetch('/api/vip-club/subscriptions/grant', {
        method: 'POST',
        body: JSON.stringify({
          vipPlanId: grantPlanId,
          memberName: grantName.trim(),
          memberPhone: grantPhone.trim(),
          days: Number(grantDays) || undefined,
        }),
      });
      setGrantName('');
      setGrantPhone('');
      notify('ok', 'Acesso VIP liberado manualmente e convite enviado no WhatsApp!');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao liberar VIP manual.');
    } finally {
      setGranting(false);
    }
  };

  const handleActivateSub = async (id: string) => {
    try {
      await apiFetch(`/api/vip-club/subscriptions/${id}/activate`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      notify('ok', 'Assinatura VIP ativada e link entregue ao membro!');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Falha ao ativar assinatura.');
    }
  };

  const handleCancelSub = async (id: string) => {
    try {
      await apiFetch(`/api/vip-club/subscriptions/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      notify('ok', 'Assinatura VIP cancelada.');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Falha ao cancelar assinatura.');
    }
  };

  const handleDeletePlan = async (id: string) => {
    if (!window.confirm('Deseja excluir este plano VIP?')) return;
    try {
      await apiFetch(`/api/vip-club/plans/${id}`, { method: 'DELETE' });
      notify('ok', 'Plano VIP removido.');
      await loadAll();
    } catch (err: any) {
      notify('err', err?.message || 'Falha ao remover plano.');
    }
  };

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* KPIs do Clube VIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AnimatedCard className="p-4">
          <div className="text-[11px] text-[var(--muted)]">Planos VIP Ativos</div>
          <div className="text-2xl font-extrabold text-[var(--foreground)] mt-1">
            {stats?.activePlans ?? 0} <span className="text-xs text-[var(--muted)] font-normal">/ {stats?.totalPlans ?? 0}</span>
          </div>
        </AnimatedCard>
        <AnimatedCard className="p-4">
          <div className="text-[11px] text-[var(--muted)]">Assinantes Ativos</div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">{stats?.activeMembers ?? 0}</div>
        </AnimatedCard>
        <AnimatedCard className="p-4">
          <div className="text-[11px] text-[var(--muted)]">Pendentes / Expirados</div>
          <div className="text-2xl font-extrabold text-amber-400 mt-1">
            {stats?.pendingMembers ?? 0} <span className="text-xs text-[var(--muted)] font-normal">/ {stats?.expiredMembers ?? 0}</span>
          </div>
        </AnimatedCard>
        <AnimatedCard className="p-4">
          <div className="text-[11px] text-[var(--muted)]">MRR Estimado (PIX)</div>
          <div className="text-2xl font-extrabold text-[var(--accent)] mt-1">
            R$ {(stats?.estimatedMrr ?? 0).toFixed(2).replace('.', ',')}
          </div>
        </AnimatedCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Coluna 1: Criar Plano VIP */}
        <AnimatedCard className="xl:col-span-5 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--foreground)]">1. Criar Plano de Clube VIP (PIX Automático)</h3>
              <p className="text-[11px] text-[var(--muted)]">
                O membro paga via PIX na página pública <code>/vip/slug</code>, recebe o convite no WhatsApp e é removido automaticamente ao vencer.
              </p>
            </div>
          </div>

          <form onSubmit={handleCreatePlan} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[var(--muted)] mb-1">Nome do Plano VIP *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Mentoria VIP Mensal"
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Slug do Link (opcional)</label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="mentoria-vip"
                  className="nwa-input font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[var(--muted)] mb-1">Valor (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Duração (dias)</label>
                <input
                  type="number"
                  min="1"
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                  className="nwa-input"
                />
              </div>
              <div>
                <label className="block text-[var(--muted)] mb-1">Carência (dias)</label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={graceDays}
                  onChange={(e) => setGraceDays(e.target.value)}
                  className="nwa-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">Descrição pública na página PIX</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Benefícios inclusos no grupo VIP..."
                className="nwa-input"
              />
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">
                Grupos WhatsApp liberados ({selectedGroupIds.length} selecionado(s)) *
              </label>
              <div className="max-h-36 overflow-y-auto space-y-1 p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)]">
                {groups.length === 0 ? (
                  <div className="text-[11px] text-[var(--muted)] p-2">Sincronize seus grupos primeiro na aba 04.</div>
                ) : (
                  groups.map((g) => {
                    const checked = selectedGroupIds.includes(g.id);
                    return (
                      <label
                        key={g.id}
                        className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-[var(--surface)] cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleGroupSelection(g.id)}
                            className="accent-[var(--accent)]"
                          />
                          <span className="truncate font-medium">{g.name}</span>
                        </span>
                        {g.botIsAdmin && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">Admin</span>
                        )}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-2">
              <AnimatedSwitch
                checked={autoApproveJoin}
                onCheckedChange={setAutoApproveJoin}
                label="Aprovar entrada automaticamente nos grupos fechados"
              />
              <AnimatedSwitch
                checked={exemptIntroCaptcha}
                onCheckedChange={setExemptIntroCaptcha}
                label="Dispensar apresentação obrigatória e Captcha para pagantes VIP"
              />
            </div>

            <div>
              <label className="block text-[var(--muted)] mb-1">Mensagem de Boas-Vindas no PV (opcional)</label>
              <textarea
                rows={2}
                value={welcomeMessage}
                onChange={(e) => setWelcomeMessage(e.target.value)}
                placeholder="Deixe vazio para usar o modelo padrão com link do grupo e data de vencimento."
                className="nwa-input"
              />
            </div>

            <RippleButton type="submit" variant="primary" disabled={savingPlan} className="w-full justify-center">
              <AnimatedIconsax name="crown" size={15} />
              <span>{savingPlan ? 'Criando Plano VIP...' : 'Criar Plano Clube VIP'}</span>
            </RippleButton>
          </form>
        </AnimatedCard>

        {/* Coluna 2: Planos Existentes + Concessão Manual */}
        <div className="xl:col-span-7 space-y-5">
          <AnimatedCard className="p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--foreground)]">2. Seus Planos VIP & Links de Checkout</h3>
              <RippleButton size="sm" variant="secondary" onClick={loadAll}>
                <AnimatedIconsax name="refresh" size={14} spinning={loading} />
                <span>Atualizar</span>
              </RippleButton>
            </div>

            {plans.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--muted)] border border-dashed border-[var(--border)] rounded-xl">
                Nenhum plano VIP criado ainda. Crie o primeiro ao lado para gerar seu link público de checkout PIX e ativar o comando <code>!vip</code> nos grupos!
              </div>
            ) : (
              <div className="space-y-2.5">
                {plans.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-[var(--foreground)]">{p.name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400">
                          R$ {p.price.toFixed(2).replace('.', ',')} / {p.durationDays}d
                        </span>
                        <span className="text-[11px] text-[var(--muted)]">
                          {p.targetGroupIds.length} grupo(s) • Carência {p.graceDays}d
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--accent)] truncate">{p.checkoutUrl}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <RippleButton
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await navigator.clipboard?.writeText(p.checkoutUrl);
                          notify('ok', `Link público "${p.checkoutUrl}" copiado!`);
                        }}
                      >
                        <AnimatedIconsax name="copy" size={13} />
                        <span>Copiar Link PIX</span>
                      </RippleButton>
                      <RippleButton size="sm" variant="danger" onClick={() => handleDeletePlan(p.id)}>
                        <AnimatedIconsax name="trash" size={13} />
                      </RippleButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </AnimatedCard>

          {/* Concessão Manual VIP */}
          {plans.length > 0 && (
            <AnimatedCard className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-[var(--foreground)]">3. Liberar Acesso VIP Manualmente (Cortesia / Comprovante)</h3>
              <form onSubmit={handleGrantManual} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                <select
                  value={grantPlanId}
                  onChange={(e) => setGrantPlanId(e.target.value)}
                  className="nwa-input nwa-select"
                >
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={grantName}
                  onChange={(e) => setGrantName(e.target.value)}
                  placeholder="Nome do membro"
                  className="nwa-input"
                />
                <input
                  type="text"
                  required
                  value={grantPhone}
                  onChange={(e) => setGrantPhone(e.target.value)}
                  placeholder="WhatsApp (55119...)"
                  className="nwa-input font-mono"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="1"
                    value={grantDays}
                    onChange={(e) => setGrantDays(e.target.value)}
                    placeholder="Dias"
                    className="nwa-input w-20"
                  />
                  <RippleButton type="submit" variant="primary" disabled={granting} className="flex-1 justify-center">
                    <span>{granting ? '...' : 'Liberar'}</span>
                  </RippleButton>
                </div>
              </form>
            </AnimatedCard>
          )}
        </div>
      </div>

      {/* Lista de Assinantes VIP */}
      <AnimatedCard className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--foreground)]">4. Membros & Assinaturas VIP ({subs.length})</h3>
            <p className="text-[11px] text-[var(--muted)]">
              Lembretes automáticos 72h e 24h antes do vencimento + remoção automática após o fim da carência.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'ACTIVE', 'PENDING', 'EXPIRED', 'CANCELLED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--accent)]'
                    : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                {st === 'ALL'
                  ? 'Todos'
                  : st === 'ACTIVE'
                  ? 'Ativos'
                  : st === 'PENDING'
                  ? 'Pendentes'
                  : st === 'EXPIRED'
                  ? 'Expirados'
                  : 'Cancelados'}
              </button>
            ))}
          </div>
        </div>

        {subs.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--muted)]">
            Nenhuma assinatura VIP encontrada neste filtro.
          </div>
        ) : (
          <div className="divide-y divide-[var(--separator)] max-h-96 overflow-y-auto pr-1 text-xs">
            {subs.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--foreground)]">{s.memberName}</span>
                    <span className="font-mono text-[11px] text-[var(--muted)]">+{s.memberPhone}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        s.status === 'ACTIVE'
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : s.status === 'PENDING'
                          ? 'bg-amber-500/15 text-amber-400'
                          : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    Plano: <strong className="text-[var(--foreground)]">{s.planName}</strong> • R$ {s.amountPaid.toFixed(2).replace('.', ',')}
                    {s.expiresAt ? ` • Vence: ${new Date(s.expiresAt).toLocaleDateString('pt-BR')}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {s.status !== 'ACTIVE' && (
                    <RippleButton size="sm" variant="primary" onClick={() => handleActivateSub(s.id)}>
                      <span>Ativar</span>
                    </RippleButton>
                  )}
                  {s.status === 'ACTIVE' && (
                    <RippleButton size="sm" variant="danger" onClick={() => handleCancelSub(s.id)}>
                      <span>Cancelar</span>
                    </RippleButton>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </AnimatedCard>
    </div>
  );
}
