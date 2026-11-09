import React, { useState, useEffect, useMemo } from 'react';
import {
  UsersAnimated,
  ClockAnimated,
  SparklesAnimated,
  ShieldCheckAnimated,
} from '../icons/animated/index.js';
import {
  UserPlus,
  Unlock,
  Trash2,
  RefreshCw,
  Phone,
  Search,
  History,
  AlertTriangle,
  CheckCircle2,
  X,
  ExternalLink,
  Calendar,
  DollarSign,
  PauseCircle,
  PlayCircle,
  Ban,
  Edit3,
  BellRing,
  Shield,
  UserCheck,
  User,
  Mail,
  Lock,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { api } from '../../services/api';
import type { UserPublicProfile, SecurityAuditLog } from '../../types';
import { HeroCard, HeroButton, HeroBadge } from '../ui';
import { useApp } from '../../context/AppContext';

export const UsersTab: React.FC = () => {
  const { currentUser, targetTenantId, switchTenant, setActiveTab, addToast } = useApp();
  const [users, setUsers] = useState<UserPublicProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCheckingBilling, setIsCheckingBilling] = useState(false);

  // Modais
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserPublicProfile | null>(null);

  // Filtros
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'superhiperadmin' | 'superadmin' | 'admin' | 'user'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'blocked' | 'locked'>('all');
  const [activeView, setActiveView] = useState<'users' | 'audit'>('users');

  // Form de Criação / Edição
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [paymentDueDay, setPaymentDueDay] = useState(10);
  const [planName, setPlanName] = useState('Plano Profissional Mensal');
  const [planValue, setPlanValue] = useState(197);
  const [billingStatus, setBillingStatus] = useState<'active' | 'paused' | 'blocked'>('active');
  const [role, setRole] = useState<'superhiperadmin' | 'superadmin' | 'admin' | 'user'>('user');
  const [password, setPassword] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchUsersAndLogs = async () => {
    setIsLoading(true);
    try {
      const [usersData, logsData] = await Promise.all([
        api.getUsers().catch(() => []),
        api.getSecurityAuditLogs(60).catch(() => []),
      ]);
      setUsers(usersData);
      setAuditLogs(logsData);
    } catch (err: any) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchUsersAndLogs();
  }, []);

  const resetForm = () => {
    setName('');
    setUsername('');
    setEmail('');
    setPhone('');
    setSecondaryPhone('');
    setPaymentDueDay(10);
    setPlanName('Plano Profissional Mensal');
    setPlanValue(197);
    setBillingStatus('active');
    setRole('user');
    setPassword('');
  };

  const openCreateModal = () => {
    resetForm();
    setEditingUser(null);
    setShowCreateModal(true);
  };

  const openEditModal = (u: UserPublicProfile) => {
    setEditingUser(u);
    setName(u.name || '');
    setUsername(u.username || '');
    setEmail(u.email || '');
    setPhone(u.phone || '');
    setSecondaryPhone(u.secondary_phone || '');
    setPaymentDueDay(u.payment_due_day || 10);
    setPlanName(u.plan_name || 'Plano Profissional Mensal');
    setPlanValue(u.plan_value !== undefined ? u.plan_value : 197);
    setBillingStatus(u.billing_status || (u.is_active ? 'active' : 'blocked'));
    setRole(u.role);
    setPassword('');
    setShowCreateModal(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || (!editingUser && !username.trim())) {
      setFeedback({
        type: 'error',
        message: 'Preencha os campos obrigatórios: Nome Completo, Login e Telefone WhatsApp com DDD.',
      });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);

    try {
      if (editingUser) {
        await api.updateUser(editingUser.id, {
          name: name.trim(),
          email: email.trim() || undefined,
          phone: phone.trim(),
          secondary_phone: secondaryPhone.trim() || undefined,
          role,
          billing_status: billingStatus,
          payment_due_day: Number(paymentDueDay) || 10,
          plan_name: planName.trim(),
          plan_value: Number(planValue) || 0,
          is_active: billingStatus !== 'blocked',
          password: password.trim() ? password.trim() : undefined,
        });

        setFeedback({
          type: 'success',
          message: `Dados do operador ${name.trim()} atualizados com sucesso no sistema.`,
        });
      } else {
        const res = await api.createUser({
          name: name.trim(),
          username: username.trim(),
          email: email.trim() || undefined,
          phone: phone.trim(),
          secondary_phone: secondaryPhone.trim() || undefined,
          role,
          payment_due_day: Number(paymentDueDay) || 10,
          plan_name: planName.trim(),
          plan_value: Number(planValue) || 0,
          billing_status: billingStatus,
          password: password.trim() || undefined,
        });

        setFeedback({
          type: 'success',
          message: res.message || `Operador ${name.trim()} cadastrado com sucesso.`,
        });
      }

      setShowCreateModal(false);
      resetForm();
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Falha ao processar operador.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePromoteAdmin = async (u: UserPublicProfile) => {
    if (!window.confirm(`Confirmar o pagamento e promover ${u.name} a ADMINISTRADOR definitivo? O limite de 48h de teste será removido e todas as funções liberadas com mensagem no WhatsApp.`)) {
      return;
    }
    try {
      await api.promoteToAdmin(u.id);
      addToast({
        type: 'success',
        title: 'Operador Promovido a Admin!',
        message: `${u.name} agora possui acesso permanente e ilimitado ao sistema.`,
      });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao promover operador a administrador.' });
    }
  };

  const handleExtendTrial = async (u: UserPublicProfile, hours = 24) => {
    try {
      await api.extendTrial(u.id, hours);
      addToast({
        type: 'info',
        title: 'Teste Prorrogado',
        message: `O período de teste de ${u.name} foi estendido em +${hours} horas com sucesso.`,
      });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao prorrogar período de teste.' });
    }
  };

  const handlePauseUser = async (u: UserPublicProfile) => {
    try {
      await api.pauseUser(u.id);
      addToast({
        type: 'info',
        title: 'Operador Pausado',
        message: `O acesso e envios de ${u.name} foram temporariamente suspensos.`,
      });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao pausar usuário.' });
    }
  };

  const handleBlockUser = async (u: UserPublicProfile) => {
    if (!window.confirm(`Tem certeza que deseja BLOQUEAR o usuário ${u.name}? O login e disparos serão desativados.`)) {
      return;
    }
    try {
      await api.blockUser(u.id);
      addToast({
        type: 'warn',
        title: 'Operador Bloqueado',
        message: `A conta de ${u.name} foi bloqueada no sistema.`,
      });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao bloquear usuário.' });
    }
  };

  const handleActivateUser = async (u: UserPublicProfile) => {
    try {
      await api.activateUser(u.id);
      addToast({
        type: 'success',
        title: 'Operador Ativado',
        message: `A conta de ${u.name} está agora 100% ativa.`,
      });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao ativar usuário.' });
    }
  };

  const handleUnlock = async (id: string, userName: string) => {
    try {
      await api.unlockUser(id);
      setFeedback({ type: 'success', message: `Conta de ${userName} desbloqueada com sucesso.` });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao desbloquear usuário.' });
    }
  };

  const handleDelete = async (id: string, userName: string) => {
    if (!window.confirm(`Tem certeza que deseja excluir o usuário ${userName}? Esta ação é irreversível.`)) {
      return;
    }
    try {
      await api.deleteUser(id);
      setFeedback({ type: 'success', message: `Usuário ${userName} excluído com sucesso.` });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao excluir usuário.' });
    }
  };

  const handleCheckBillingNow = async () => {
    setIsCheckingBilling(true);
    try {
      const res = await api.checkBilling();
      const count = res.result?.notified || 0;
      setFeedback({
        type: 'success',
        message: `Auditoria de mensalidades concluída: ${res.result?.checked || 0} contas avaliadas. ${count} lembretes emitidos via WhatsApp e E-mail (para cliente e superadmin).`,
      });
      fetchUsersAndLogs();
    } catch (err: any) {
      setFeedback({ type: 'error', message: err.message || 'Erro ao checar vencimentos de faturas.' });
    } finally {
      setIsCheckingBilling(false);
    }
  };

  // Cálculo de dias até o vencimento no mês corrente
  const getBillingDueInfo = (dueDay?: number) => {
    const day = dueDay || 10;
    const now = new Date();
    const currentDay = now.getDate();
    const daysRemaining = day - currentDay;

    if (daysRemaining === 0) {
      return { text: 'Vence Hoje!', color: 'text-amber-500 font-bold', bg: 'bg-amber-500/10 border-amber-500/30' };
    }
    if (daysRemaining > 0 && daysRemaining <= 5) {
      return {
        text: `Vence em ${daysRemaining} dia${daysRemaining > 1 ? 's' : ''}`,
        color: 'text-amber-400 font-semibold',
        bg: 'bg-amber-500/10 border-amber-500/20',
      };
    }
    if (daysRemaining < 0) {
      return {
        text: `Venceu há ${Math.abs(daysRemaining)} dia${Math.abs(daysRemaining) > 1 ? 's' : ''}`,
        color: 'text-rose-400 font-bold',
        bg: 'bg-rose-500/10 border-rose-500/30',
      };
    }
    return {
      text: `Dia ${day} (em ${daysRemaining} dias)`,
      color: 'text-[var(--text-secondary)]',
      bg: 'bg-[var(--bg-surface-recessed)] border-[var(--border-subtle)]',
    };
  };

  // Usuários filtrados
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchSearch =
        u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.username.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (u.email && u.email.toLowerCase().includes(searchTerm.toLowerCase())) ||
        u.phone.includes(searchTerm);

      const matchRole = roleFilter === 'all' || u.role === roleFilter;

      const currentBilling = u.billing_status || (u.is_active ? 'active' : 'blocked');
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'locked' && u.is_locked) ||
        (statusFilter === 'active' && currentBilling === 'active' && !u.is_locked) ||
        (statusFilter === 'paused' && currentBilling === 'paused') ||
        (statusFilter === 'blocked' && currentBilling === 'blocked');

      return matchSearch && matchRole && matchStatus;
    });
  }, [users, searchTerm, roleFilter, statusFilter]);

  const activeCount = users.filter((u) => (u.billing_status || (u.is_active ? 'active' : 'blocked')) === 'active').length;
  const pausedCount = users.filter((u) => u.billing_status === 'paused').length;
  const blockedCount = users.filter((u) => (u.billing_status || (!u.is_active ? 'blocked' : 'active')) === 'blocked').length;
  const totalMonthly = users.reduce((acc, u) => acc + (Number(u.plan_value) || 0), 0);

  return (
    <div className="space-y-6 sm:space-y-7 animate-fade-in text-[var(--text-primary)]">
      {/* Banner Superior & Ações Principais com Tema do Usuário */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-sm backdrop-blur-xl">
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)] shadow-xs">
              <UsersAnimated size={22} className="text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
                Gestão de Clientes, Planos &amp; Permissões
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Controle de assinaturas com alertas automáticos (5d, 1d e vencimento) e trial de 48h com bloqueio automático.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleCheckBillingNow}
            disabled={isCheckingBilling}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--accent)] hover:bg-[var(--accent)]/20 font-semibold text-xs shadow-xs transition-colors cursor-pointer"
            title="Dispara checagem de vencimento e envia alertas aos clientes e ao Superadmin"
          >
            <BellRing className="h-4 w-4 text-[var(--accent)]" />
            <span>Checar Mensalidades Agora</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] font-bold text-xs shadow-sm transition-all active:scale-95 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            <span>Novo Cliente / Operador</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-center justify-between gap-3 shadow-md ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-5 w-5 shrink-0 text-rose-400" />
            )}
            <span className="font-medium">{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="hover:opacity-75 text-xs font-semibold cursor-pointer p-1"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cards de Métricas em Bento Grid com Respiro */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        <HeroCard className="p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-bold uppercase tracking-wider text-[11px]">Clientes Ativos</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-500 border border-emerald-500/25">
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[var(--text-primary)] font-mono">{activeCount}</span>
            <span className="text-xs text-emerald-500 font-semibold">Operando</span>
          </div>
        </HeroCard>

        <HeroCard className="p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-bold uppercase tracking-wider text-[11px]">Contas Pausadas</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/25">
              <PauseCircle className="h-4 w-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-amber-500 font-mono">{pausedCount}</span>
            <span className="text-xs text-[var(--text-tertiary)]">Suspensas</span>
          </div>
        </HeroCard>

        <HeroCard className="p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-bold uppercase tracking-wider text-[11px]">Contas Bloqueadas</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/15 text-rose-500 border border-rose-500/25">
              <Ban className="h-4 w-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-rose-500 font-mono">{blockedCount}</span>
            <span className="text-xs text-[var(--text-tertiary)]">Inadimplentes / Teste fim</span>
          </div>
        </HeroCard>

        <HeroCard className="p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-bold uppercase tracking-wider text-[11px]">Faturamento Mensal</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent)]/15 text-[var(--accent)] border border-[var(--accent)]/25">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-xs text-[var(--text-tertiary)]">R$</span>
            <span className="text-2xl font-extrabold text-[var(--accent)] font-mono">
              {totalMonthly.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-xs text-[var(--text-tertiary)]">/mês</span>
          </div>
        </HeroCard>
      </div>

      {/* Barra de Filtros e Busca */}
      <HeroCard className="p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-tertiary)]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por nome, login, e-mail ou WhatsApp..."
                className="w-full h-9 pl-10 pr-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 bg-[var(--bg-surface-recessed)] p-1 rounded-xl border border-[var(--border-subtle)]">
              {(['all', 'active', 'paused', 'blocked'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer capitalize ${
                    statusFilter === st
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {st === 'all' ? 'Todos' : st === 'active' ? 'Ativos' : st === 'paused' ? 'Pausados' : 'Bloqueados'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-[var(--bg-surface-recessed)] p-1 rounded-xl border border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setActiveView('users')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeView === 'users' ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Clientes ({filteredUsers.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveView('audit')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  activeView === 'audit' ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Auditoria de Segurança
              </button>
            </div>

            <button
              type="button"
              onClick={fetchUsersAndLogs}
              disabled={isLoading}
              className="h-9 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer"
              title="Recarregar dados"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </HeroCard>

      {/* Conteúdo Principal: Tabela de Usuários ou Trilha de Auditoria */}
      {activeView === 'users' ? (
        <HeroCard className="overflow-hidden p-0 border border-[var(--border-subtle)] shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[750px]">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-secondary)] font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-4 px-5">
                    <div className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Cliente / Operador</span>
                    </div>
                  </th>
                  <th className="py-4 px-5">
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Contatos (WhatsApp &amp; Tel 2)</span>
                    </div>
                  </th>
                  <th className="py-4 px-5">
                    <div className="flex items-center gap-1.5">
                      <DollarSign className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Plano &amp; Mensalidade</span>
                    </div>
                  </th>
                  <th className="py-4 px-5">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Vencimento Fatura</span>
                    </div>
                  </th>
                  <th className="py-4 px-5">
                    <div className="flex items-center gap-1.5">
                      <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Status &amp; Permissão</span>
                    </div>
                  </th>
                  <th className="py-4 px-5 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Sliders className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Ações de Gestão</span>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-16 text-center text-[var(--text-tertiary)]">
                      Nenhum cliente ou operador encontrado.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const dueInfo = getBillingDueInfo(u.payment_due_day);
                    const currentStatus = u.billing_status || (u.is_active ? 'active' : 'blocked');
                    const isRoot = u.id === '00000000-0000-4000-8000-000000000001' || u.role === 'superhiperadmin';

                    return (
                      <tr key={u.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                        {/* Nome & Login */}
                        <td className="py-4 px-5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/15 border border-[var(--accent)]/25 text-[var(--accent)] font-bold uppercase text-xs">
                              {u.name.slice(0, 2)}
                            </div>
                            <div className="min-w-0">
                              <p className="font-bold text-[var(--text-primary)] truncate text-sm">{u.name}</p>
                              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)] font-mono">
                                <span>@{u.username}</span>
                                {u.email && (
                                  <>
                                    <span>&bull;</span>
                                    <span className="truncate">{u.email}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Telefones */}
                        <td className="py-4 px-5 font-mono text-xs">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-emerald-500 font-semibold">
                              <Phone className="h-3.5 w-3.5 shrink-0" />
                              <span>+{u.phone}</span>
                            </div>
                            {u.secondary_phone && (
                              <div className="flex items-center gap-1.5 text-[var(--text-tertiary)] text-[11px]">
                                <Phone className="h-3 w-3 shrink-0" />
                                <span>Tel 2: +{u.secondary_phone}</span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Plano & Valor */}
                        <td className="py-4 px-5">
                          <div>
                            <p className="font-bold text-[var(--text-primary)]">{u.plan_name || 'Plano Profissional'}</p>
                            <p className="text-xs text-[var(--accent)] font-mono font-bold mt-0.5">
                              R$ {(Number(u.plan_value) || 0).toFixed(2)}/mês
                            </p>
                          </div>
                        </td>

                        {/* Vencimento & Notificação */}
                        <td className="py-4 px-5">
                          <div className="space-y-1.5">
                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border ${dueInfo.bg} ${dueInfo.color}`}>
                              <Calendar className="h-3.5 w-3.5" />
                              <span>{dueInfo.text}</span>
                            </span>
                            <p className="text-[10px] text-[var(--text-tertiary)]">
                              Alertas: 5d, 1d e no dia
                            </p>
                          </div>
                        </td>

                        {/* Status & Permissão */}
                        <td className="py-4 px-5">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              {currentStatus === 'active' && (
                                <span className="inline-flex items-center gap-1.5 text-emerald-500 text-xs font-bold">
                                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                                  Ativo
                                </span>
                              )}
                              {currentStatus === 'paused' && (
                                <span className="inline-flex items-center gap-1.5 text-amber-500 text-xs font-bold">
                                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                                  Pausado
                                </span>
                              )}
                              {currentStatus === 'blocked' && (
                                <span className="inline-flex items-center gap-1.5 text-rose-500 text-xs font-bold">
                                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                                  Bloqueado
                                </span>
                              )}

                              {/* Role Badge */}
                              <span className="inline-block px-2 py-0.5 rounded-md text-[10px] uppercase font-extrabold tracking-wider bg-[var(--bg-surface-recessed)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
                                {u.role}
                              </span>
                            </div>

                            {/* Badge do Trial de 48 Horas */}
                            {Boolean(u.is_trial) && (
                              <div>
                                {u.trial_ends_at && new Date(u.trial_ends_at) > new Date() ? (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 border border-amber-500/30 text-amber-400">
                                    <ClockAnimated size={14} className="text-amber-400" />
                                    <span>Teste: {Math.max(0, Math.ceil((new Date(u.trial_ends_at).getTime() - Date.now()) / 3600000))}h restantes</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-500/15 border border-rose-500/30 text-rose-400">
                                    <Ban className="h-3.5 w-3.5" />
                                    <span>Teste 48h Expirado</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Ações */}
                        <td className="py-4 px-5 text-right">
                          <div className="flex items-center justify-end gap-2 flex-wrap">
                            {/* Botão de Promoção Imediata para Admin (Pós-Pagamento) */}
                            {u.role === 'user' && (
                              <button
                                type="button"
                                onClick={() => handlePromoteAdmin(u)}
                                className="px-2.5 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors shadow-xs"
                                title="Confirmar pagamento e promover a Administrador definitivo"
                              >
                                <SparklesAnimated size={16} />
                                <span>Promover a Admin</span>
                              </button>
                            )}

                            {/* Prorrogar Teste (+24h) */}
                            {u.role === 'user' && Boolean(u.is_trial) && (
                              <button
                                type="button"
                                onClick={() => handleExtendTrial(u, 24)}
                                className="px-2.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold cursor-pointer transition-colors flex items-center gap-1 shadow-xs"
                                title="Prorrogar período de teste em +24 horas"
                              >
                                <ClockAnimated size={14} className="text-amber-400" />
                                <span>+24h</span>
                              </button>
                            )}

                            {/* Tenant Switcher para Superadmin */}
                            {(currentUser?.role === 'superhiperadmin' || currentUser?.role === 'superadmin') && u.id !== currentUser.id && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (targetTenantId === u.id) {
                                    await switchTenant(null);
                                  } else {
                                    await switchTenant(u.id);
                                    setActiveTab('dashboard');
                                  }
                                }}
                                className={`p-2 rounded-xl border text-xs transition-colors cursor-pointer ${
                                  targetTenantId === u.id
                                    ? 'border-amber-500/40 text-amber-400 bg-amber-500/10'
                                    : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                                }`}
                                title={targetTenantId === u.id ? 'Sair do modo operador' : 'Gerenciar espaço isolado deste operador'}
                              >
                                <ExternalLink className="h-4 w-4" />
                              </button>
                            )}

                            {/* Botão de Edição */}
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/10 transition-colors cursor-pointer"
                              title="Editar dados completos do cliente"
                            >
                              <Edit3 className="h-4 w-4" />
                            </button>

                            {/* Pausar / Despausar */}
                            {!isRoot && (
                              currentStatus === 'paused' ? (
                                <button
                                  type="button"
                                  onClick={() => handleActivateUser(u)}
                                  className="p-2 rounded-xl border border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                                  title="Retomar/Ativar conta"
                                >
                                  <PlayCircle className="h-4 w-4" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handlePauseUser(u)}
                                  className="p-2 rounded-xl border border-amber-500/30 text-amber-500 hover:bg-amber-500/10 transition-colors cursor-pointer"
                                  title="Pausar envios e cobrança"
                                >
                                  <PauseCircle className="h-4 w-4" />
                                </button>
                              )
                            )}

                            {/* Bloquear / Desbloquear */}
                            {!isRoot && (
                              currentStatus === 'blocked' ? (
                                <button
                                  type="button"
                                  onClick={() => handleActivateUser(u)}
                                  className="p-2 rounded-xl border border-emerald-500/30 text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                                  title="Desbloquear cliente"
                                >
                                  <Unlock className="h-4 w-4" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleBlockUser(u)}
                                  className="p-2 rounded-xl border border-rose-500/30 text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                  title="Bloquear cliente"
                                >
                                  <Ban className="h-4 w-4" />
                                </button>
                              )
                            )}

                            {/* Excluir */}
                            {!isRoot && u.id !== currentUser?.id && (
                              <button
                                type="button"
                                onClick={() => handleDelete(u.id, u.name)}
                                className="p-2 rounded-xl border border-[var(--border-subtle)] text-[var(--text-tertiary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title="Excluir cliente do sistema"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span>Exibindo {filteredUsers.length} de {users.length} contas cadastradas</span>
            <span className="font-mono">NexusMeta AI &bull; Sistema de Cobrança Integrado</span>
          </div>
        </HeroCard>
      ) : (
        /* Visualização de Auditoria de Segurança */
        <HeroCard className="overflow-hidden p-0 space-y-0 border border-[var(--border-subtle)]">
          <div className="p-5 border-b border-[var(--border-subtle)] flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-[var(--text-primary)] flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--accent)]" />
                <span>Trilha de Auditoria &amp; Segurança Operacional</span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Histórico permanente de logins, bloqueios, eventos de cobrança e alterações de clientes
              </p>
            </div>
            <HeroBadge variant="neutral" size="sm">
              {auditLogs.length} eventos
            </HeroBadge>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[750px]">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-secondary)] font-bold">
                <tr>
                  <th className="py-3.5 px-5">Data e Hora</th>
                  <th className="py-3.5 px-5">Tipo do Evento</th>
                  <th className="py-3.5 px-5">Usuário</th>
                  <th className="py-3.5 px-5">Endereço IP</th>
                  <th className="py-3.5 px-5">Detalhes Técnicos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-[var(--text-primary)]">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-14 text-center text-[var(--text-tertiary)]">
                      Nenhum registro de auditoria no momento.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[var(--bg-hover)] transition-colors">
                      <td className="py-3.5 px-5 text-[var(--text-secondary)] whitespace-nowrap font-mono text-[11px]">
                        {new Date(log.created_at).toLocaleString('pt-BR')}
                      </td>
                      <td className="py-3.5 px-5 whitespace-nowrap">
                        <HeroBadge variant="neutral" size="sm">
                          {log.event_type}
                        </HeroBadge>
                      </td>
                      <td className="py-3.5 px-5 font-bold text-[var(--text-primary)]">
                        {log.username || '-'}
                      </td>
                      <td className="py-3.5 px-5 text-[var(--text-secondary)] font-mono text-[11px]">
                        {log.ip_address}
                      </td>
                      <td className="py-3.5 px-5 text-[var(--text-secondary)] max-w-sm truncate text-[11px] font-mono">
                        {log.details ? JSON.stringify(log.details) : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </HeroCard>
      )}

      {/* Modal Completo de Cadastro / Edição de Cliente com Espaçamento e Respiro */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-md animate-fade-in overflow-y-auto">
          <div className="w-full max-w-2xl my-8 rounded-3xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-7 sm:p-9 shadow-2xl space-y-6">
            <div className="flex items-center justify-between pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-3.5">
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)]/15 border border-[var(--accent)]/30 text-[var(--accent)]">
                  {editingUser ? <Edit3 className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-[var(--text-primary)]">
                    {editingUser ? `Editar Cliente: ${editingUser.name}` : 'Cadastrar Novo Cliente / Operador'}
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Ficha completa de cadastro, cobrança e parâmetros de notificação de fatura
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="space-y-6">
              {/* Seção 1: Identificação Pessoal */}
              <div className="space-y-3">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5" />
                  <span>1. Dados Pessoais &amp; Acesso</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Nome Completo *
                    </label>
                    <div className="relative flex items-center">
                      <User className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Ex: Carlos Alberto Souza"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Login / Usuário {!editingUser && '*'}
                    </label>
                    <div className="relative flex items-center">
                      <Shield className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                      <input
                        type="text"
                        required={!editingUser}
                        disabled={Boolean(editingUser)}
                        value={username}
                        onChange={(e) => setUsername(e.target.value.toLowerCase().trim())}
                        placeholder="Ex: carlos.souza"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none font-mono disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Seção 2: Contatos (WhatsApp e Tel 2) */}
              <div className="space-y-3">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  <span>2. Contatos &amp; Notificações</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      E-mail
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value.toLowerCase().trim())}
                        placeholder="Ex: carlos@empresa.com.br"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Telefone 1 (WhatsApp) *
                    </label>
                    <div className="relative flex items-center">
                      <Phone className="absolute left-3.5 h-4 w-4 text-emerald-500 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="Ex: 5511987654321"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Telefone 2 (Secundário)
                    </label>
                    <div className="relative flex items-center">
                      <Phone className="absolute left-3.5 h-4 w-4 text-[var(--text-tertiary)] pointer-events-none" />
                      <input
                        type="text"
                        value={secondaryPhone}
                        onChange={(e) => setSecondaryPhone(e.target.value.replace(/\D/g, ''))}
                        placeholder="Ex: 5511976543210"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Seção 3: Plano & Cobrança */}
              <div className="space-y-3">
                <span className="block text-xs font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5" />
                  <span>3. Plano &amp; Vencimento da Mensalidade</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Nome do Plano
                    </label>
                    <div className="relative flex items-center">
                      <Sparkles className="absolute left-3.5 h-4 w-4 text-[var(--accent)] pointer-events-none" />
                      <input
                        type="text"
                        value={planName}
                        onChange={(e) => setPlanName(e.target.value)}
                        placeholder="Ex: Plano Trimestral Pro"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Valor Mensal R$
                    </label>
                    <div className="relative flex items-center">
                      <DollarSign className="absolute left-3.5 h-4 w-4 text-emerald-500 pointer-events-none" />
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={planValue}
                        onChange={(e) => setPlanValue(parseFloat(e.target.value) || 0)}
                        placeholder="Ex: 197.00"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5">
                      Dia de Vencimento
                    </label>
                    <div className="relative flex items-center">
                      <Calendar className="absolute left-3.5 h-4 w-4 text-[var(--accent)] pointer-events-none" />
                      <input
                        type="number"
                        min="1"
                        max="31"
                        value={paymentDueDay}
                        onChange={(e) => setPaymentDueDay(parseInt(e.target.value, 10) || 10)}
                        placeholder="Ex: 10"
                        className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-10 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Seção 4: Status da Assinatura & Nível de Permissão */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                    <Shield className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Status da Assinatura</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { id: 'active', label: 'Ativo', icon: CheckCircle2 },
                      { id: 'paused', label: 'Pausado', icon: PauseCircle },
                      { id: 'blocked', label: 'Bloqueado', icon: Ban },
                    ].map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setBillingStatus(item.id as any)}
                          className={`p-2.5 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                            billingStatus === item.id
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)] shadow-xs'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <ItemIcon className="h-3.5 w-3.5" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Perfil de Permissão</span>
                  </label>
                  <div className="grid grid-cols-3 gap-2.5">
                    {[
                      { id: 'user', label: 'Operador', icon: User },
                      { id: 'admin', label: 'Admin', icon: Shield },
                      { id: 'superadmin', label: 'Superadmin', icon: Sparkles },
                    ].map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setRole(item.id as any)}
                          className={`p-2.5 rounded-xl border text-center text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                            role === item.id
                              ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)] shadow-xs'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <ItemIcon className="h-3.5 w-3.5" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Informação Dinâmica baseada no Perfil */}
              {role === 'user' && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 space-y-1">
                  <p className="font-bold flex items-center gap-2">
                    <ClockAnimated size={16} className="text-amber-400" />
                    <span>Regra Comercial: Degustação por 48 Horas</span>
                  </p>
                  <p className="text-[var(--text-secondary)] text-[11px] leading-relaxed">
                    O operador terá <strong>48 horas de teste gratuito</strong>. Após esse prazo, o sistema suspende o usuário e notifica você no WhatsApp para receber o pagamento e promovê-lo a Admin.
                  </p>
                </div>
              )}

              {role === 'admin' && (
                <div className="p-3.5 rounded-2xl bg-[var(--accent)]/10 border border-[var(--accent)]/25 text-xs text-[var(--accent)] space-y-1">
                  <p className="font-bold flex items-center gap-2">
                    <SparklesAnimated size={16} className="text-[var(--accent)]" />
                    <span>Acesso Comercial Ilimitado</span>
                  </p>
                  <p className="text-[var(--text-secondary)] text-[11px] leading-relaxed">
                    Plano definitivo sem expiração. Todos os módulos liberados para o cliente. O Admin <strong>não tem acesso</strong> à gestão de usuários (exclusiva do Superadmin).
                  </p>
                </div>
              )}

              {/* Seção 5: Senha */}
              <div>
                <label className="block text-xs font-bold text-[var(--text-secondary)] mb-1.5 flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>{editingUser ? 'Nova Senha (deixe em branco para manter a atual)' : 'Senha de Acesso (mínimo 6 caracteres)'}</span>
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-tertiary)]" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={editingUser ? 'Digite apenas se desejar redefinir a senha' : 'Deixe em branco para gerar aleatória e despachar via WhatsApp'}
                    className="w-full h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {/* Alerta de Notificação de Vencimento Integrada */}
              <div className="p-4 rounded-2xl bg-[var(--bg-surface-recessed)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-1.5">
                <p className="font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <BellRing className="h-4 w-4 text-[var(--accent)]" />
                  <span>Régua de Notificações Automáticas:</span>
                </p>
                <p className="text-[11px] leading-relaxed">
                  O sistema dispara lembretes com dados da fatura para o <strong>cliente</strong> e uma cópia para o <strong>administrador</strong> em 3 marcos:
                  <span className="font-bold text-[var(--accent)]"> 5 dias antes</span>,
                  <span className="font-bold text-amber-400"> 1 dia antes</span> e
                  <span className="font-bold text-rose-400"> no dia do vencimento</span>.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--border-subtle)]">
                <HeroButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowCreateModal(false)}
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Cancelar</span>
                </HeroButton>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-[var(--accent-foreground)] font-bold text-xs shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isSubmitting ? 'Processando...' : editingUser ? 'Salvar Alterações' : 'Cadastrar Operador'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
