import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedCard,
  AnimatedDialog,
  AnimatedSheet,
  AnimatedSwitch,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import { ModulesCenterPanel } from '@/components/ModulesCenterPanel';
import type {
  AppTab,
  CommandDiagnosticIssue,
  DeepNavigationTarget,
  SystemModuleInfo,
  TenantCommand,
} from '@/types';

const CATEGORY_LABELS: Record<string, string> = {
  ALL: 'Todos',
  geral: 'Gerais',
  grupo: 'Grupo & Staff',
  moderacao: 'Moderação & Mutes',
  seguranca: 'Blindagem',
  automacao: 'IA & Apresentação',
  utilidades: 'Notas & AFK',
  jogos: 'Jogos & Arcade',
  diversao: 'Diversão & Social',
  economia: 'Economia Gold',
  cassino: 'Cassino',
  rpg: 'RPG & Fazenda',
  personalizado: 'Personalizados',
};

const QUICK_VARS = ['{mencao}', '{nome}', '{numero}', '{grupo}', '{comunidade}', '{args}', '{hora}', '{padrao}'];

export function CommandsTab({
  initialTarget,
  onConsumeTarget,
  onNavigate,
}: {
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
}) {
  const [subView, setSubView] = useState<'commands' | 'modules' | 'presets'>('commands');
  const [commands, setCommands] = useState<TenantCommand[]>([]);
  const [deletedDefaults, setDeletedDefaults] = useState<Array<{ commandKey: string; triggerName: string; category: string }>>([]);
  const [actionKeys, setActionKeys] = useState<Array<{ key: string; label: string; category?: string; moduleKey?: string }>>([]);
  const [modulesList, setModulesList] = useState<SystemModuleInfo[]>([]);
  const [issues, setIssues] = useState<CommandDiagnosticIssue[]>([]);

  const [filterCategory, setFilterCategory] = useState('ALL');
  const [filterModule, setFilterModule] = useState('ALL');
  const [search, setSearch] = useState('');
  const [bulkPrefix, setBulkPrefix] = useState('!');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPerm, setBulkPerm] = useState<'ALL' | 'ADMINS' | 'OWNER'>('ADMINS');
  const [bulkSinglePrefix, setBulkSinglePrefix] = useState<'!' | '/' | '.' | '#'>('!');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TenantCommand | null>(null);
  const [fCommandKey, setFCommandKey] = useState('CUSTOM_TEXT');
  const [fCategory, setFCategory] = useState('personalizado');
  const [fModuleKey, setFModuleKey] = useState('core');
  const [fPrefix, setFPrefix] = useState('!');
  const [fTrigger, setFTrigger] = useState('');
  const [fAliases, setFAliases] = useState('');
  const [fPermission, setFPermission] = useState<'ALL' | 'ADMINS' | 'OWNER'>('ADMINS');
  const [fDescription, setFDescription] = useState('');
  const [fCustomReply, setFCustomReply] = useState('');
  const [fDeleteTrigger, setFDeleteTrigger] = useState(false);
  const [fEnabled, setFEnabled] = useState(true);
  const [fTriggerMode, setFTriggerMode] = useState<'PREFIX' | 'KEYWORD' | 'REGEX'>('PREFIX');
  const [fCooldownSeconds, setFCooldownSeconds] = useState(0);
  const [fAutoDeleteReplySec, setFAutoDeleteReplySec] = useState(0);
  const [fRequiresBotAdmin, setFRequiresBotAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'reset' }
    | { kind: 'delete'; id: string; label: string; isSystem: boolean }
    | { kind: 'bulk_delete'; count: number }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const [simInput, setSimInput] = useState('!comandos');
  const [simRole, setSimRole] = useState<'ALL' | 'ADMINS' | 'OWNER'>('ALL');

  const loadCommands = async () => {
    try {
      const [cmdRes, diagRes, modRes] = await Promise.all([
        apiFetch<{
          commands: TenantCommand[];
          deletedDefaults: Array<{ commandKey: string; triggerName: string; category: string }>;
          availableActionKeys: Array<{ key: string; label: string; category?: string; moduleKey?: string }>;
        }>('/api/commands'),
        apiFetch<{ issues: CommandDiagnosticIssue[] }>('/api/commands/diagnose').catch(() => ({ issues: [] })),
        apiFetch<{ modules: SystemModuleInfo[] }>('/api/system-modules').catch(() => ({ modules: [] })),
      ]);
      setCommands(cmdRes.commands || []);
      setDeletedDefaults(cmdRes.deletedDefaults || []);
      setActionKeys(cmdRes.availableActionKeys || []);
      setIssues(diagRes.issues || []);
      setModulesList(modRes.modules || []);
    } catch {}
  };

  useEffect(() => {
    loadCommands();
  }, []);

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.subTab === 'modules' || initialTarget.subTab === 'presets' || initialTarget.subTab === 'commands') {
      setSubView(initialTarget.subTab);
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);

  const disabledModuleSet = useMemo(
    () => new Set(modulesList.filter((m) => !m.isGlobalEnabled).map((m) => m.id)),
    [modulesList]
  );

  const openCreateModal = () => {
    setEditing(null);
    setFCommandKey('CUSTOM_TEXT');
    setFCategory('personalizado');
    setFModuleKey('core');
    setFPrefix('!');
    setFTrigger('');
    setFAliases('');
    setFPermission('ALL');
    setFDescription('');
    setFCustomReply('');
    setFDeleteTrigger(false);
    setFEnabled(true);
    setFTriggerMode('PREFIX');
    setFCooldownSeconds(0);
    setFAutoDeleteReplySec(0);
    setFRequiresBotAdmin(false);
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (cmd: TenantCommand) => {
    setEditing(cmd);
    setFCommandKey(cmd.commandKey);
    setFCategory(cmd.category || 'geral');
    setFModuleKey(cmd.moduleKey || 'core');
    setFPrefix(cmd.prefix);
    setFTrigger(cmd.triggerName);
    setFAliases((cmd.aliases || []).join(', '));
    setFPermission(cmd.permission);
    setFDescription(cmd.description);
    setFCustomReply(cmd.customReply || '');
    setFDeleteTrigger(cmd.deleteTriggerMsg);
    setFEnabled(cmd.isEnabled);
    setFTriggerMode(cmd.triggerMode || 'PREFIX');
    setFCooldownSeconds(Number(cmd.cooldownSeconds || 0));
    setFAutoDeleteReplySec(Number(cmd.autoDeleteReplySec || 0));
    setFRequiresBotAdmin(Boolean(cmd.requiresBotAdmin));
    setModalError(null);
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!fTrigger.trim()) {
      setModalError('Informe o comando principal / gatilho antes de salvar.');
      return;
    }
    if (fCommandKey === 'CUSTOM_TEXT' && !fCustomReply.trim()) {
      setModalError('Informe a mensagem de resposta para o comando personalizado.');
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      if (editing) {
        await apiFetch(`/api/commands/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            commandKey: fCommandKey,
            category: fCategory,
            moduleKey: fModuleKey,
            prefix: fPrefix,
            triggerName: fTrigger,
            aliases: fAliases,
            permission: fPermission,
            description: fDescription,
            customReply: fCustomReply,
            deleteTriggerMsg: fDeleteTrigger,
            isEnabled: fEnabled,
            triggerMode: fTriggerMode,
            cooldownSeconds: fCooldownSeconds,
            autoDeleteReplySec: fAutoDeleteReplySec,
            requiresBotAdmin: fRequiresBotAdmin,
          }),
        });
        setFeedback({ type: 'ok', text: `Comando ${fPrefix}${fTrigger} atualizado e ativo no WhatsApp.` });
      } else {
        await apiFetch('/api/commands', {
          method: 'POST',
          body: JSON.stringify({
            commandKey: fCommandKey,
            category: fCategory,
            moduleKey: fModuleKey,
            prefix: fPrefix,
            triggerName: fTrigger,
            aliases: fAliases,
            permission: fPermission,
            description: fDescription,
            customReply: fCustomReply,
            deleteTriggerMsg: fDeleteTrigger,
            isEnabled: fEnabled,
            triggerMode: fTriggerMode,
            cooldownSeconds: fCooldownSeconds,
            autoDeleteReplySec: fAutoDeleteReplySec,
            requiresBotAdmin: fRequiresBotAdmin,
          }),
        });
        setFeedback({ type: 'ok', text: `Novo comando ${fPrefix}${fTrigger} criado com sucesso.` });
      }
      setModalOpen(false);
      await loadCommands();
    } catch (err: any) {
      setModalError(err?.message || 'Erro ao salvar comando.');
    } finally {
      setSaving(false);
    }
  };

  const executeConfirmAction = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    setFeedback(null);
    try {
      if (confirmAction.kind === 'reset') {
        await apiFetch('/api/commands/reset-defaults', { method: 'POST' });
        await loadCommands();
        setSelectedIds([]);
        setFeedback({ type: 'ok', text: 'Todos os 92 comandos nativos foram restaurados para o padrão.' });
      } else if (confirmAction.kind === 'bulk_delete') {
        const res = await apiFetch<{ affected: number }>('/api/commands/bulk-action', {
          method: 'POST',
          body: JSON.stringify({ ids: selectedIds, action: 'delete' }),
        });
        setSelectedIds([]);
        await loadCommands();
        setFeedback({ type: 'ok', text: `${res.affected} comando(s) excluído(s).` });
      } else {
        await apiFetch(`/api/commands/${confirmAction.id}`, { method: 'DELETE' });
        setSelectedIds((prev) => prev.filter((x) => x !== confirmAction.id));
        await loadCommands();
        setFeedback({ type: 'ok', text: `Comando ${confirmAction.label} excluído com sucesso.` });
      }
      setConfirmAction(null);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao executar ação.' });
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleBulkAction = async (
    action: 'enable' | 'disable' | 'set_prefix' | 'set_permission',
    extra?: { prefix?: string; permission?: string }
  ) => {
    if (!selectedIds.length) return;
    setFeedback(null);
    try {
      const res = await apiFetch<{ affected: number }>('/api/commands/bulk-action', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, action, ...extra }),
      });
      await loadCommands();
      setFeedback({ type: 'ok', text: `Ação em lote concluída em ${res.affected} comando(s).` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro na ação em lote.' });
    }
  };

  const handleClone = async (cmd: TenantCommand) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/commands/${cmd.id}/clone`, { method: 'POST' });
      await loadCommands();
      setFeedback({ type: 'ok', text: `Comando ${cmd.prefix}${cmd.triggerName} clonado com sucesso.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao clonar comando.' });
    }
  };

  const handleExport = async () => {
    try {
      const res = await apiFetch<{ commands: any[]; count: number }>('/api/commands/export');
      const blob = new Blob([JSON.stringify(res.commands, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nexuswa-comandos-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setFeedback({ type: 'ok', text: `${res.count} comandos exportados em JSON.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao exportar comandos.' });
    }
  };

  const handleImport = async () => {
    setImportBusy(true);
    setFeedback(null);
    try {
      const parsed = JSON.parse(importText);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.commands) ? parsed.commands : [];
      if (!arr.length) throw new Error('Cole um array JSON válido de comandos.');
      const res = await apiFetch<{ created: number; updated: number }>('/api/commands/import', {
        method: 'POST',
        body: JSON.stringify({ commands: arr }),
      });
      setImportOpen(false);
      setImportText('');
      await loadCommands();
      setFeedback({ type: 'ok', text: `Importação concluída: ${res.created} criados, ${res.updated} atualizados.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'JSON inválido ao importar comandos.' });
    } finally {
      setImportBusy(false);
    }
  };

  const handleFixConflicts = async () => {
    try {
      const res = await apiFetch<{ fixedCount: number }>('/api/commands/fix-conflicts', { method: 'POST' });
      await loadCommands();
      setFeedback({ type: 'ok', text: `${res.fixedCount} conflito(s)/regex inválidos resolvidos automaticamente.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao corrigir conflitos.' });
    }
  };

  const quickToggle = async (cmd: TenantCommand, field: 'isEnabled' | 'deleteTriggerMsg', val: boolean) => {
    setCommands((prev) => prev.map((c) => (c.id === cmd.id ? { ...c, [field]: val } : c)));
    try {
      await apiFetch(`/api/commands/${cmd.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: val }),
      });
    } catch {
      await loadCommands();
    }
  };

  const quickPermission = async (cmd: TenantCommand, perm: 'ALL' | 'ADMINS' | 'OWNER') => {
    setCommands((prev) => prev.map((c) => (c.id === cmd.id ? { ...c, permission: perm } : c)));
    try {
      await apiFetch(`/api/commands/${cmd.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ permission: perm }),
      });
    } catch {
      await loadCommands();
    }
  };

  const filtered = useMemo(() => {
    return commands.filter((c) => {
      if (filterCategory !== 'ALL' && c.category !== filterCategory) return false;
      if (filterModule !== 'ALL' && (c.moduleKey || 'core') !== filterModule) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.triggerName.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.commandKey.toLowerCase().includes(q) ||
        (c.aliases || []).some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [commands, filterCategory, filterModule, search]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((c) => selectedIds.includes(c.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filtered.map((c) => c.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...filtered.map((c) => c.id)])));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="Comandos WhatsApp & Central Modular" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Gerencie todos os {commands.length} comandos do bot, ative/desative os 19 módulos do sistema e personalize presets e templates.
          </p>
        </div>

        {/* Sub-view Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
          {[
            { id: 'commands' as const, label: `Comandos (${commands.length})`, icon: 'code' as const },
            { id: 'modules' as const, label: `Central Modular (${modulesList.length || 19})`, icon: 'game' as const },
            { id: 'presets' as const, label: 'Auto-Respostas & Templates', icon: 'message2' as const },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubView(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                subView === tab.id
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-[var(--muted)] hover:text-[var(--foreground)]'
              }`}
            >
              <AnimatedIconsax name={tab.icon} size={14} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      <SectionGuideBanner
        title="Arquitetura Modular & Controle Total dos Comandos"
        summary="Todos os 91 comandos nativos (moderação, blindagem, IA, notas, jogos, economia, cassino, RPG) e seus comandos personalizados são controlados aqui. Você pode ativar/desativar, editar gatilho/resposta, clonar, excluir com tombstone seguro ou desligar blocos inteiros na Central Modular."
        faqCategory="comandos-modulos"
        badge="91 Comandos + 19 Módulos"
        icon="code"
        onNavigate={onNavigate}
        steps={[
          {
            title: '1. Edite, Clone ou Exclua Qualquer Comando',
            detail:
              'Comandos nativos excluídos ficam ocultos do bot e do !comandos (com tombstone seguro na coluna deleted_system_commands) e podem ser restaurados 1 a 1 a qualquer hora sem voltar no próximo seed.',
          },
          {
            title: '2. Desligue Módulos Inteiros na Central Modular',
            detail:
              'Na sub-aba "Central Modular (19)" no topo você liga/desliga blocos completos (ex: Cassino, Economia, Jogos) em 1 clique ou aplica pacotes prontos (Corporativo, Comunitário, Entretenimento).',
          },
          {
            title: '3. Sobrescreva Comandos Por Grupo (Local)',
            detail:
              'Dentro de 04 · Comunidades & Grupos -> Configurações Avançadas você pode desativar comandos específicos apenas em um grupo sem afetar o restante.',
          },
          {
            title: '4. Revise Diagnóstico e Telemetria Antes de Publicar',
            detail:
              'Cada linha mostra execuções bem-sucedidas e bloqueios de permissão. O Diagnóstico Automático alerta sobre gatilhos duplicados, REGEX inseguras e comandos ativos ligados a módulos desligados.',
          },
        ]}
        options={[
          {
            term: 'Tombstone de Comando Nativo',
            explanation:
              'Registro permanente que impede um comando nativo excluído (como !historico, já aposentado pelo histórico nativo) de ser recriado automaticamente na reinicialização.',
          },
          {
            term: 'Permissões Granulares',
            explanation:
              'Defina se cada comando responde apenas no grupo, apenas no privado, só para Admins/Moderadores ou aberto para todos os membros.',
          },
          {
            term: 'Ações em Lote (Bulk)',
            explanation:
              'Use as caixas de seleção à esquerda da tabela para trocar prefixo global (!, /, ., #), alterar permissões ou excluir múltiplos comandos simultaneamente.',
          },
        ]}
        zeroTokenTips={[
          'Comandos de resposta fixa, notas (!notas), regras (!regras), sorteios e boas-vindas consomem 0 tokens de IA.',
          'O histórico de mensagens no PV foi removido em favor do Histórico Nativo do WhatsApp — zerando custos de IA e tráfego privado em novos membros.',
        ]}
        mistakesToAvoid={[
          'Criar dois comandos personalizados com o mesmo gatilho ou prefixo conflitante — use o botão de Diagnóstico Automático para checar.',
          'Deixar comandos administrativos (ban, kick, limpar, link) com permissão aberta para membros comuns.',
        ]}
      />

      {subView !== 'commands' ? (
        <ModulesCenterPanel mode={subView} onCommandsChanged={loadCommands} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs">
                <span className="text-[var(--muted)]">Prefixo global:</span>
                <select
                  value={bulkPrefix}
                  onChange={(e) => setBulkPrefix(e.target.value)}
                  className="bg-transparent font-mono font-bold text-[var(--foreground)] focus:outline-none"
                >
                  {['!', '/', '.', '#'].map((p) => (
                    <option key={p} value={p} className="bg-[var(--surface)]">
                      {p}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch('/api/commands/bulk-prefix', {
                      method: 'POST',
                      body: JSON.stringify({ prefix: bulkPrefix }),
                    });
                    await loadCommands();
                    setFeedback({ type: 'ok', text: `Prefixo alterado para "${bulkPrefix}" em todos os comandos.` });
                  }}
                  className="px-2 py-0.5 rounded-lg bg-[var(--surface-secondary)] text-[var(--accent)] font-semibold hover:opacity-80 cursor-pointer"
                >
                  Aplicar
                </button>
              </div>
              <RippleButton variant="secondary" onClick={handleExport}>
                <AnimatedIconsax name="download" size={14} />
                <span>Exportar JSON</span>
              </RippleButton>
              <RippleButton variant="secondary" onClick={() => setImportOpen(true)}>
                <AnimatedIconsax name="folderAdd" size={14} />
                <span>Importar JSON</span>
              </RippleButton>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <RippleButton variant="secondary" onClick={() => setConfirmAction({ kind: 'reset' })}>
                <AnimatedIconsax name="refresh" size={15} />
                <span>Restaurar Todos (92)</span>
              </RippleButton>
              <RippleButton onClick={openCreateModal}>
                <AnimatedIconsax name="add" size={16} />
                <span>Novo Comando</span>
              </RippleButton>
            </div>
          </div>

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

          {/* Diagnóstico Inteligente & Comandos Nativos Excluídos */}
          {(issues.length > 0 || deletedDefaults.length > 0) && (
            <AnimatedCard className="p-4 space-y-3 border border-[var(--border)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[var(--foreground)] flex items-center gap-2">
                  <AnimatedIconsax name="shieldSecurity" size={16} className="text-amber-400" />
                  <span>Diagnóstico Modular ({issues.length} alerta(s))</span>
                </div>
                {issues.some((i) => i.kind === 'duplicate_trigger' || i.kind === 'invalid_regex') && (
                  <RippleButton variant="secondary" className="px-2.5 py-1" onClick={handleFixConflicts}>
                    <AnimatedIconsax name="magic" size={13} />
                    <span>Corrigir Conflitos</span>
                  </RippleButton>
                )}
              </div>

              {issues.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  {issues.map((iss) => (
                    <div
                      key={iss.id}
                      className={`p-2.5 rounded-xl border ${
                        iss.severity === 'error'
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                          : iss.severity === 'warn'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                          : 'bg-[var(--surface-secondary)]/60 border-[var(--border)] text-[var(--muted)]'
                      }`}
                    >
                      <div className="font-bold text-[var(--foreground)]">{iss.title}</div>
                      <div className="text-[11px] mt-0.5">{iss.detail}</div>
                    </div>
                  ))}
                </div>
              )}

              {deletedDefaults.length > 0 && (
                <div className="pt-2 border-t border-[var(--separator)] flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-[var(--muted)] font-semibold">Comandos nativos excluídos:</span>
                  {deletedDefaults.map((d) => (
                    <button
                      key={d.commandKey}
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/commands/restore-default/${encodeURIComponent(d.commandKey)}`, {
                          method: 'POST',
                        });
                        await loadCommands();
                        setFeedback({ type: 'ok', text: `Comando !${d.triggerName} restaurado.` });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)] text-[11px] font-mono text-[var(--foreground)] flex items-center gap-1 cursor-pointer"
                    >
                      <AnimatedIconsax name="refresh" size={11} />
                      <span>Restaurar !{d.triggerName}</span>
                    </button>
                  ))}
                </div>
              )}
            </AnimatedCard>
          )}

          {/* Barra de Filtros */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
                const count =
                  key === 'ALL' ? commands.length : commands.filter((c) => (c.category || 'geral') === key).length;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterCategory(key)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                      filterCategory === key
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <select
                value={filterModule}
                onChange={(e) => setFilterModule(e.target.value)}
                className="nwa-input nwa-select max-w-[260px]"
              >
                <option value="ALL">Módulo: Todos os Módulos</option>
                <option value="core">Central / Core</option>
                {modulesList.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {!m.isGlobalEnabled ? '(Desativado)' : ''}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar comando, chave ou apelido..."
                className="nwa-input max-w-[280px]"
              />
            </div>
          </div>

          {/* Barra de Ações em Lote */}
          {selectedIds.length > 0 && (
            <AnimatedCard className="p-3.5 border border-[var(--accent)]/50 bg-[var(--accent)]/5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="font-bold text-[var(--foreground)]">
                {selectedIds.length} comando(s) selecionado(s)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <RippleButton variant="secondary" className="px-2.5 py-1" onClick={() => handleBulkAction('enable')}>
                  <AnimatedIconsax name="tickCircle" size={13} />
                  <span>Ativar</span>
                </RippleButton>
                <RippleButton variant="secondary" className="px-2.5 py-1" onClick={() => handleBulkAction('disable')}>
                  <AnimatedIconsax name="close" size={13} />
                  <span>Desativar</span>
                </RippleButton>
                <div className="flex items-center gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2 py-1">
                  <select
                    value={bulkSinglePrefix}
                    onChange={(e) => setBulkSinglePrefix(e.target.value as any)}
                    className="bg-transparent font-mono font-bold focus:outline-none"
                  >
                    {['!', '/', '.', '#'].map((p) => (
                      <option key={p} value={p} className="bg-[var(--surface)]">
                        {p}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleBulkAction('set_prefix', { prefix: bulkSinglePrefix })}
                    className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                  >
                    Prefixo
                  </button>
                </div>
                <div className="flex items-center gap-1 bg-[var(--surface)] border border-[var(--border)] rounded-lg px-2 py-1">
                  <select
                    value={bulkPerm}
                    onChange={(e) => setBulkPerm(e.target.value as any)}
                    className="bg-transparent font-semibold focus:outline-none"
                  >
                    <option value="ALL" className="bg-[var(--surface)]">Todos</option>
                    <option value="ADMINS" className="bg-[var(--surface)]">Admins</option>
                    <option value="OWNER" className="bg-[var(--surface)]">Dono</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => handleBulkAction('set_permission', { permission: bulkPerm })}
                    className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
                  >
                    Permissão
                  </button>
                </div>
                <RippleButton
                  variant="danger"
                  className="px-2.5 py-1"
                  onClick={() => setConfirmAction({ kind: 'bulk_delete', count: selectedIds.length })}
                >
                  <AnimatedIconsax name="trash" size={13} />
                  <span>Excluir</span>
                </RippleButton>
              </div>
            </AnimatedCard>
          )}

          <AnimatedCard className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-secondary)] text-[var(--muted)] uppercase border-b border-[var(--border)]">
                  <tr>
                    <th className="p-3.5 w-8">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="accent-[var(--accent)] cursor-pointer"
                      />
                    </th>
                    <th className="p-3.5">Ativo</th>
                    <th className="p-3.5">Comando & Apelidos</th>
                    <th className="p-3.5">Ação / Telemetria</th>
                    <th className="p-3.5">Quem Pode Usar</th>
                    <th className="p-3.5">Apagar Msg</th>
                    <th className="p-3.5 text-right">Configurar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--separator)]">
                  {filtered.map((cmd) => {
                    const modDisabled =
                      (cmd.moduleKey || 'core') !== 'core' && disabledModuleSet.has(cmd.moduleKey || '');
                    return (
                      <tr key={cmd.id} className="hover:bg-[var(--surface-secondary)]/40 transition-colors">
                        <td className="p-3.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(cmd.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, cmd.id] : prev.filter((id) => id !== cmd.id)
                              )
                            }
                            className="accent-[var(--accent)] cursor-pointer"
                          />
                        </td>
                        <td className="p-3.5">
                          <AnimatedSwitch
                            checked={cmd.isEnabled}
                            onCheckedChange={(v) => quickToggle(cmd, 'isEnabled', v)}
                          />
                        </td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-[var(--surface-secondary)] border border-[var(--border)] font-mono font-bold text-[var(--accent)]">
                              {cmd.triggerMode === 'PREFIX' || !cmd.triggerMode ? `${cmd.prefix}${cmd.triggerName}` : cmd.triggerName}
                            </span>
                            {!cmd.isSystem && (
                              <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 text-[10px] font-semibold">
                                Custom
                              </span>
                            )}
                            {modDisabled && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 text-[10px] font-semibold">
                                Módulo OFF
                              </span>
                            )}
                          </div>
                          {cmd.aliases?.length > 0 && (
                            <div className="text-[11px] text-[var(--muted)] mt-1 font-mono">
                              Aliases: {cmd.aliases.map((a) => `${cmd.prefix}${a}`).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 max-w-sm">
                          <div className="font-medium text-[var(--foreground)]">{cmd.description}</div>
                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] text-[var(--muted)]">
                            <span className="font-mono">[{cmd.category}]</span>
                            <span>Usos: {cmd.execCount ?? 0}</span>
                            {(cmd.deniedCount ?? 0) > 0 && (
                              <span className="text-rose-400">Negados: {cmd.deniedCount}</span>
                            )}
                            {cmd.customReply && <span className="text-[var(--accent)]">Resposta editada</span>}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <select
                            value={cmd.permission}
                            onChange={(e) => quickPermission(cmd, e.target.value as any)}
                            className="px-2.5 py-1.5 rounded-lg bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                          >
                            <option value="ALL">Todos do Grupo</option>
                            <option value="ADMINS">Somente Admins</option>
                            <option value="OWNER">Dono / Admin Principal</option>
                          </select>
                        </td>
                        <td className="p-3.5">
                          <AnimatedSwitch
                            checked={cmd.deleteTriggerMsg}
                            onCheckedChange={(v) => quickToggle(cmd, 'deleteTriggerMsg', v)}
                          />
                        </td>
                        <td className="p-3.5">
                          <div className="flex justify-end gap-1.5">
                            <RippleButton variant="secondary" className="px-2.5 py-1.5" onClick={() => openEditModal(cmd)}>
                              <AnimatedIconsax name="setting" size={14} />
                              <span>Editar</span>
                            </RippleButton>
                            <IconButton
                              icon="copy"
                              tone="default"
                              title="Clonar Comando"
                              onClick={() => handleClone(cmd)}
                            />
                            <IconButton
                              icon="trash"
                              tone="rose"
                              title="Excluir Comando"
                              onClick={() =>
                                setConfirmAction({
                                  kind: 'delete',
                                  id: cmd.id,
                                  label: `${cmd.prefix}${cmd.triggerName}`,
                                  isSystem: cmd.isSystem,
                                })
                              }
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-[var(--muted)]">
                        Nenhum comando encontrado para este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </AnimatedCard>

          <AnimatedSheet
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            title={editing ? `Personalizar ${editing.prefix}${editing.triggerName}` : 'Criar Novo Comando WhatsApp'}
            subtitle="Defina palavra de ativação, apelidos alternativos, categoria, módulo e resposta personalizada."
            icon="code"
            size="lg"
            footer={
              <>
                <span className="text-[11px] text-[var(--muted)]">Dica: use {'{padrao}'} para incluir a resposta padrão junto com seu texto.</span>
                <div className="flex items-center gap-2">
                  <RippleButton type="button" variant="secondary" onClick={() => setModalOpen(false)}>
                    <span>Cancelar</span>
                  </RippleButton>
                  <RippleButton
                    type="button"
                    disabled={saving}
                    onClick={() => (document.getElementById('command-editor-form') as HTMLFormElement | null)?.requestSubmit()}
                  >
                    <AnimatedIconsax name="tickCircle" size={16} />
                    <span>{saving ? 'Salvando...' : 'Salvar Comando'}</span>
                  </RippleButton>
                </div>
              </>
            }
          >
            <form id="command-editor-form" noValidate onSubmit={handleSaveModal} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2">
                  <AnimatedIconsax name="warning" size={16} className="shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[var(--muted)] mb-1">Ação Executada pelo Bot</label>
                  <select
                    value={fCommandKey}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      setFCommandKey(nextKey);
                      const found = actionKeys.find((a) => a.key === nextKey);
                      if (found && !editing) {
                        if (found.category) setFCategory(found.category);
                        if (found.moduleKey) setFModuleKey(found.moduleKey);
                      }
                    }}
                    className="nwa-input nwa-select"
                  >
                    {actionKeys.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Categoria</label>
                  <select value={fCategory} onChange={(e) => setFCategory(e.target.value)} className="nwa-input nwa-select">
                    {Object.entries(CATEGORY_LABELS)
                      .filter(([k]) => k !== 'ALL')
                      .map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[var(--muted)] mb-1">Prefixo</label>
                  <select value={fPrefix} onChange={(e) => setFPrefix(e.target.value)} className="nwa-input nwa-select">
                    {['!', '/', '.', '#'].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[var(--muted)] mb-1">Comando Principal *</label>
                  <input
                    type="text"
                    required
                    value={fTrigger}
                    onChange={(e) => setFTrigger(e.target.value)}
                    placeholder="Ex: trancar, regras, suporte"
                    className="nwa-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Permissão</label>
                  <select
                    value={fPermission}
                    onChange={(e) => setFPermission(e.target.value as any)}
                    className="nwa-input nwa-select"
                  >
                    <option value="ALL">Todos</option>
                    <option value="ADMINS">Admins</option>
                    <option value="OWNER">Dono</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--muted)] mb-1">Apelidos / Aliases (vírgula)</label>
                  <input
                    type="text"
                    value={fAliases}
                    onChange={(e) => setFAliases(e.target.value)}
                    placeholder="ex: lock, bloquear"
                    className="nwa-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Módulo Vinculado</label>
                  <select value={fModuleKey} onChange={(e) => setFModuleKey(e.target.value)} className="nwa-input nwa-select">
                    <option value="core">Core / Sempre Ativo</option>
                    {modulesList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Descrição no !comandos</label>
                  <input
                    type="text"
                    value={fDescription}
                    onChange={(e) => setFDescription(e.target.value)}
                    placeholder="O que este comando faz"
                    className="nwa-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[var(--muted)] mb-1">Modo de Disparo</label>
                  <select
                    value={fTriggerMode}
                    onChange={(e) => setFTriggerMode(e.target.value as any)}
                    className="nwa-input nwa-select"
                  >
                    <option value="PREFIX">Prefixo ({fPrefix}comando)</option>
                    <option value="KEYWORD">Palavra-Chave no Texto</option>
                    <option value="REGEX">Expressão Regular (Regex)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Cooldown por Membro (seg)</label>
                  <input
                    type="number"
                    min={0}
                    max={86400}
                    value={fCooldownSeconds}
                    onChange={(e) => setFCooldownSeconds(Number(e.target.value))}
                    className="nwa-input"
                  />
                </div>
                <div>
                  <label className="block text-[var(--muted)] mb-1">Auto-Apagar Resposta (seg)</label>
                  <input
                    type="number"
                    min={0}
                    max={3600}
                    value={fAutoDeleteReplySec}
                    onChange={(e) => setFAutoDeleteReplySec(Number(e.target.value))}
                    className="nwa-input"
                  />
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <label className="block text-[var(--muted)]">
                    {fCommandKey === 'CUSTOM_TEXT'
                      ? 'Mensagem de Resposta no Grupo *'
                      : 'Mensagem Personalizada (opcional — deixe em branco para usar a padrão do sistema)'}
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {QUICK_VARS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setFCustomReply((prev) => `${prev}${prev ? ' ' : ''}${v}`)}
                        className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] text-[10px] font-mono text-[var(--accent)] cursor-pointer"
                      >
                        +{v}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={4}
                  value={fCustomReply}
                  onChange={(e) => setFCustomReply(e.target.value)}
                  placeholder="Ex: Olá {mencao}, bem-vindo ao grupo *{grupo}* às {hora}!"
                  className="nwa-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
                  <AnimatedSwitch checked={fEnabled} onCheckedChange={setFEnabled} label="Comando Ativo" />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
                  <AnimatedSwitch
                    checked={fDeleteTrigger}
                    onCheckedChange={setFDeleteTrigger}
                    label="Apagar mensagem de disparo"
                  />
                </div>
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)]">
                  <AnimatedSwitch
                    checked={fRequiresBotAdmin}
                    onCheckedChange={setFRequiresBotAdmin}
                    label="Exigir Bot Admin"
                  />
                </div>
              </div>
            </form>
          </AnimatedSheet>

          <AnimatedDialog
            open={Boolean(confirmAction)}
            onClose={() => !confirmBusy && setConfirmAction(null)}
            title={
              confirmAction?.kind === 'reset'
                ? 'Restaurar Todos os Comandos Padrão'
                : confirmAction?.kind === 'bulk_delete'
                ? `Excluir ${confirmAction.count} Comando(s)`
                : 'Excluir Comando'
            }
            subtitle="Confirme a operação para atualizar os comandos do workspace."
            icon="warning"
            size="sm"
            footer={
              <>
                <RippleButton type="button" variant="secondary" disabled={confirmBusy} onClick={() => setConfirmAction(null)}>
                  <span>Cancelar</span>
                </RippleButton>
                <RippleButton type="button" variant="danger" disabled={confirmBusy} onClick={executeConfirmAction}>
                  <AnimatedIconsax name={confirmAction?.kind === 'reset' ? 'refresh' : 'trash'} size={15} />
                  <span>{confirmBusy ? 'Aplicando...' : 'Confirmar'}</span>
                </RippleButton>
              </>
            }
          >
            <div className="text-xs text-[var(--foreground)] leading-relaxed">
              {confirmAction?.kind === 'reset'
                ? 'Restaurar todos os 92 comandos nativos para o padrão? Seus comandos personalizados não serão apagados.'
                : confirmAction?.kind === 'bulk_delete'
                ? `Excluir os ${confirmAction.count} comandos selecionados? Comandos nativos removidos ficam ocultos e podem ser restaurados depois.`
                : confirmAction?.kind === 'delete'
                ? confirmAction.isSystem
                  ? `Excluir o comando nativo "${confirmAction.label}"? Ele deixará de responder no WhatsApp e sumirá do !comandos, mas você poderá restaurá-lo a qualquer momento.`
                  : `Excluir permanentemente o comando "${confirmAction.label}"?`
                : null}
            </div>
          </AnimatedDialog>

          {/* Importar Comandos JSON Dialog */}
          <AnimatedDialog
            open={importOpen}
            onClose={() => !importBusy && setImportOpen(false)}
            title="Importar Comandos via JSON"
            subtitle="Cole um JSON exportado anteriormente ou selecione um arquivo .json."
            icon="folderAdd"
            size="md"
            footer={
              <>
                <RippleButton type="button" variant="secondary" disabled={importBusy} onClick={() => setImportOpen(false)}>
                  <span>Cancelar</span>
                </RippleButton>
                <RippleButton type="button" disabled={importBusy || !importText.trim()} onClick={handleImport}>
                  <AnimatedIconsax name="tickCircle" size={14} />
                  <span>{importBusy ? 'Importando...' : 'Importar Agora'}</span>
                </RippleButton>
              </>
            }
          >
            <div className="space-y-3 text-xs">
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setImportText(String(reader.result || ''));
                  reader.readAsText(file);
                }}
                className="nwa-input"
              />
              <textarea
                rows={7}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder='[{"triggerName":"pix","commandKey":"CUSTOM_TEXT","prefix":"!","permission":"ALL","customReply":"Chave PIX: ..."}]'
                className="nwa-input font-mono"
              />
            </div>
          </AnimatedDialog>

          {/* Simulador Interativo de Comandos */}
          <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                  <AnimatedIconsax name="flash" size={16} className="text-[var(--accent)]" />
                  <span>Simulador Rápido de Comandos (Sandbox)</span>
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Digite como um participante digitaria no WhatsApp para testar disparo, módulo vinculado, permissão e resposta gerada.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
              <input
                type="text"
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Ex: !regras, !slot 50, !minerar, ou palavra-chave"
                className="md:col-span-8 nwa-input"
              />
              <select
                value={simRole}
                onChange={(e) => setSimRole(e.target.value as any)}
                className="md:col-span-4 nwa-input nwa-select"
              >
                <option value="ALL">Simular como: Membro Comum</option>
                <option value="ADMINS">Simular como: Administrador do Grupo</option>
                <option value="OWNER">Simular como: Dono da Conta</option>
              </select>
            </div>

            {(() => {
              const text = simInput.trim();
              if (!text) return null;
              const lower = text.toLowerCase();
              const matched = commands.find((c) => {
                if (!c.isEnabled) return false;
                const mode = c.triggerMode || 'PREFIX';
                const triggers = [c.triggerName, ...(c.aliases || [])].filter(Boolean);
                if (mode === 'KEYWORD') {
                  return triggers.some((t) => lower.includes(t.toLowerCase()));
                }
                if (mode === 'REGEX') {
                  return triggers.some((t) => {
                    try {
                      return new RegExp(t, 'i').test(text);
                    } catch {
                      return false;
                    }
                  });
                }
                return triggers.some((t) => {
                  const full = `${c.prefix}${t}`.toLowerCase();
                  return lower === full || lower.startsWith(`${full} `);
                });
              });

              if (!matched) {
                return (
                  <div className="p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-xs text-[var(--muted)]">
                    Nenhum comando ativo correspondeu a <strong className="text-[var(--foreground)]">{text}</strong>.
                  </div>
                );
              }

              const modBlocked =
                (matched.moduleKey || 'core') !== 'core' && disabledModuleSet.has(matched.moduleKey || '');
              const allowed =
                !modBlocked &&
                (matched.permission === 'ALL' ||
                  (matched.permission === 'ADMINS' && (simRole === 'ADMINS' || simRole === 'OWNER')) ||
                  (matched.permission === 'OWNER' && simRole === 'OWNER'));

              const previewText = (matched.customReply || `[Ação nativa do módulo "${matched.moduleKey}": ${matched.commandKey}]`)
                .replace(/\{mencao\}/gi, '@MembroTeste')
                .replace(/\{nome\}/gi, 'Visitante Teste')
                .replace(/\{numero\}/gi, '5511999990000')
                .replace(/\{grupo\}/gi, 'Grupo Demonstração')
                .replace(/\{comunidade\}/gi, 'Comunidade Central')
                .replace(/\{args\}/gi, text.split(/\s+/).slice(1).join(' ') || '(vazio)')
                .replace(/\{hora\}/gi, new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));

              return (
                <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[var(--foreground)]">
                      Comando detectado: {matched.prefix}{matched.triggerName} ({matched.commandKey} • {matched.moduleKey || 'core'})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        allowed ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                      }`}
                    >
                      {modBlocked
                        ? `Bloqueado (Módulo ${matched.moduleKey} desativado)`
                        : allowed
                        ? 'Permissão Concedida'
                        : `Bloqueado (Requer ${matched.permission})`}
                    </span>
                  </div>
                  {allowed && (
                    <div className="p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--border)] whitespace-pre-wrap text-[var(--foreground)]">
                      {previewText}
                    </div>
                  )}
                </div>
              );
            })()}
          </AnimatedCard>
        </>
      )}
    </div>
  );
}
