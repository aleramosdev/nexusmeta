import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedCard,
  AnimatedDialog,
  AnimatedSwitch,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import type {
  AutoResponsePresetItem,
  Community,
  GroupTemplates,
  SystemModuleInfo,
  SystemModulePreset,
} from '@/types';

const MODULE_CATEGORY_LABELS: Record<string, { label: string; icon: IconsaxName }> = {
  ALL: { label: 'Todos (19)', icon: 'game' },
  seguranca: { label: 'Segurança', icon: 'shieldSecurity' },
  ia_automacao: { label: 'IA & Automação', icon: 'magic' },
  engajamento: { label: 'Engajamento', icon: 'award' },
  economia: { label: 'Economia & RPG', icon: 'coin' },
  entretenimento: { label: 'Jogos & Diversão', icon: 'game' },
  gestao: { label: 'Gestão & Staff', icon: 'people' },
};

const TEMPLATE_VARIABLES = [
  '{mencao}',
  '{nome}',
  '{grupo}',
  '{comunidade}',
  '{minutos}',
  '{motivo}',
  '{regras}',
  '{hora}',
];

const TEMPLATE_FIELD_DEFS: Array<{ key: keyof GroupTemplates; label: string; defaultText: string }> = [
  {
    key: 'welcomeNew',
    label: 'Boas-vindas para Novo Membro',
    defaultText:
      'Olá {mencao}! Seja bem-vindo(a) ao *{grupo}*!\nPor favor, apresente-se informando seu nome e área de atuação em até {minutos} minutos.',
  },
  {
    key: 'welcomeVeteran',
    label: 'Boas-vindas para Veterano da Comunidade',
    defaultText: 'Olá {mencao}, bem-vindo(a) de volta ao grupo *{grupo}* ({comunidade})!',
  },
  {
    key: 'pvWarningBeforeKick',
    label: 'Aviso no Privado (PV) Antes de Remover',
    defaultText:
      'Olá {nome}, você entrou no grupo *{grupo}* há pouco tempo. Envie sua apresentação no chat em até {minutos} min para permanecer.',
  },
  {
    key: 'midwayReminder',
    label: 'Lembrete Intermediário no Grupo',
    defaultText:
      'Lembrete para {mencao}: conclua sua apresentação neste grupo para evitar remoção automática.',
  },
  {
    key: 'presentationApproved',
    label: 'Confirmação de Apresentação Aprovada',
    defaultText: 'Apresentação de {mencao} registrada com sucesso! Aproveite o grupo *{grupo}*.',
  },
  {
    key: 'presentationRemoved',
    label: 'Aviso de Remoção por Falta de Apresentação',
    defaultText: '{mencao} foi removido(a) por não enviar a apresentação dentro do prazo.',
  },
  {
    key: 'nightClosedMessage',
    label: 'Aviso de Fechamento (Modo Noturno)',
    defaultText: 'Grupo *{grupo}* fechado para o horário de descanso. Reabriremos conforme a agenda.',
  },
  {
    key: 'nightOpenedMessage',
    label: 'Aviso de Reabertura (Modo Noturno)',
    defaultText: 'Bom dia! O grupo *{grupo}* foi reaberto para mensagens de todos os membros.',
  },
];

export function ModulesCenterPanel({
  mode,
  onCommandsChanged,
}: {
  mode: 'modules' | 'presets';
  onCommandsChanged?: () => void;
}) {
  const { tenant, refreshSession } = useAuth();
  const [modules, setModules] = useState<SystemModuleInfo[]>([]);
  const [presets, setPresets] = useState<SystemModulePreset[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [searchMod, setSearchMod] = useState('');
  const [applyToGroups, setApplyToGroups] = useState(true);
  const [toggleCommands, setToggleCommands] = useState(true);
  const [presetScope, setPresetScope] = useState<'all' | 'community'>('all');
  const [presetCommunityId, setPresetCommunityId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteMod, setConfirmDeleteMod] = useState<SystemModuleInfo | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Auto-Response Presets state (51 presets)
  const [autoPresets, setAutoPresets] = useState<AutoResponsePresetItem[]>([]);
  const [searchAutoPreset, setSearchAutoPreset] = useState('');
  const [editingPreset, setEditingPreset] = useState<AutoResponsePresetItem | null>(null);
  const [epTriggers, setEpTriggers] = useState('');
  const [epReplies, setEpReplies] = useState('');
  const [epReplyType, setEpReplyType] = useState<'text' | 'audio' | 'image'>('text');

  // Bulk Template Manager state
  const [templatesDraft, setTemplatesDraft] = useState<Record<string, string>>({});
  const [selectedTplKey, setSelectedTplKey] = useState<keyof GroupTemplates>('welcomeNew');
  const [tplScope, setTplScope] = useState<'tenant_defaults' | 'all_groups' | 'community'>('all_groups');
  const [tplCommunityId, setTplCommunityId] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);

  const loadData = async () => {
    try {
      const [modRes, grpRes, arRes] = await Promise.all([
        apiFetch<{ modules: SystemModuleInfo[]; presets: SystemModulePreset[] }>('/api/system-modules'),
        apiFetch<{ communities: Community[] }>('/api/groups').catch(() => ({ communities: [] })),
        apiFetch<{ items: AutoResponsePresetItem[] }>('/api/system-modules/auto-response-presets').catch(() => ({
          items: [],
        })),
      ]);
      setModules(modRes.modules || []);
      setPresets(modRes.presets || []);
      setCommunities(grpRes.communities || []);
      if (grpRes.communities?.length && !presetCommunityId) {
        setPresetCommunityId(grpRes.communities[0].id);
        setTplCommunityId(grpRes.communities[0].id);
      }
      setAutoPresets(arRes.items || []);
    } catch {}
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const dt = tenant?.globalSettings?.defaultTemplates;
    const next: Record<string, string> = {};
    for (const def of TEMPLATE_FIELD_DEFS) {
      next[def.key] = (dt as any)?.[def.key] || def.defaultText;
    }
    setTemplatesDraft(next);
  }, [tenant?.id]);

  const handleToggleModule = async (mod: SystemModuleInfo, enabled: boolean) => {
    setBusyId(mod.id);
    setFeedback(null);
    try {
      const res = await apiFetch<{ updatedGroups: number }>(`/api/system-modules/${mod.id}/toggle`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled, applyToGroups, toggleCommands }),
      });
      await Promise.all([loadData(), refreshSession()]);
      onCommandsChanged?.();
      setFeedback({
        type: 'ok',
        text: `Módulo "${mod.name}" ${enabled ? 'ativado' : 'desativado'} (${res.updatedGroups} grupo(s) atualizado(s)).`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao alterar módulo.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleResetModule = async (mod: SystemModuleInfo) => {
    setBusyId(mod.id);
    setFeedback(null);
    try {
      await apiFetch(`/api/system-modules/${mod.id}/reset`, {
        method: 'POST',
        body: JSON.stringify({ applyToGroups }),
      });
      await Promise.all([loadData(), refreshSession()]);
      onCommandsChanged?.();
      setFeedback({
        type: 'ok',
        text: `Módulo "${mod.name}" restaurado para o padrão de fábrica com todos os comandos reativados.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao restaurar módulo.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteModule = async () => {
    if (!confirmDeleteMod) return;
    setBusyId(confirmDeleteMod.id);
    setFeedback(null);
    try {
      const res = await apiFetch<{ deletedCommands: number }>(`/api/system-modules/${confirmDeleteMod.id}`, {
        method: 'DELETE',
      });
      await Promise.all([loadData(), refreshSession()]);
      onCommandsChanged?.();
      setFeedback({
        type: 'ok',
        text: `Módulo "${confirmDeleteMod.name}" removido do workspace (${res.deletedCommands} comando(s) ocultados).`,
      });
      setConfirmDeleteMod(null);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao excluir módulo.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyPreset = async (preset: SystemModulePreset) => {
    setBusyId(preset.id);
    setFeedback(null);
    try {
      const res = await apiFetch<{ updatedGroups: number }>('/api/system-modules/apply-preset', {
        method: 'POST',
        body: JSON.stringify({
          presetId: preset.id,
          scope: presetScope,
          communityId: presetScope === 'community' ? presetCommunityId : undefined,
        }),
      });
      await Promise.all([loadData(), refreshSession()]);
      onCommandsChanged?.();
      setFeedback({
        type: 'ok',
        text: `Pacote "${preset.name}" aplicado em ${res.updatedGroups} grupo(s) com snapshot de backup criado.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar pacote modular.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAutoPreset = async (p: AutoResponsePresetItem, active: boolean) => {
    setAutoPresets((prev) => prev.map((x) => (x.id === p.id ? { ...x, isActive: active } : x)));
    try {
      await apiFetch(`/api/system-modules/auto-response-presets/${encodeURIComponent(p.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: active }),
      });
    } catch {
      await loadData();
    }
  };

  const handleSaveEditedPreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPreset) return;
    const triggers = epTriggers
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const replies = epReplies
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!triggers.length || !replies.length) return;
    try {
      await apiFetch(`/api/system-modules/auto-response-presets/${encodeURIComponent(editingPreset.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ triggers, replies, replyType: epReplyType }),
      });
      setEditingPreset(null);
      await loadData();
      setFeedback({ type: 'ok', text: `Preset "${editingPreset.name}" personalizado com sucesso.` });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar preset.' });
    }
  };

  const handleDeleteAutoPreset = async (p: AutoResponsePresetItem) => {
    try {
      await apiFetch(`/api/system-modules/auto-response-presets/${encodeURIComponent(p.id)}`, {
        method: 'DELETE',
      });
      await loadData();
      setFeedback({ type: 'ok', text: `Preset "${p.name}" ocultado/excluído.` });
    } catch {}
  };

  const handleApplyTemplatesBulk = async () => {
    setSavingTpl(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ updatedGroups: number }>('/api/system-modules/templates/apply-bulk', {
        method: 'POST',
        body: JSON.stringify({
          templates: templatesDraft,
          scope: tplScope,
          communityId: tplScope === 'community' ? tplCommunityId : undefined,
        }),
      });
      await refreshSession();
      setFeedback({
        type: 'ok',
        text:
          tplScope === 'tenant_defaults'
            ? 'Padrão global de templates atualizado no workspace.'
            : `Templates aplicados em ${res.updatedGroups} grupo(s) com sucesso.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao aplicar templates.' });
    } finally {
      setSavingTpl(false);
    }
  };

  const filteredModules = modules.filter((m) => {
    if (selectedCategory !== 'ALL' && m.category !== selectedCategory) return false;
    if (!searchMod.trim()) return true;
    const q = searchMod.toLowerCase();
    return m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q) || m.id.includes(q);
  });

  const filteredAutoPresets = autoPresets.filter((p) => {
    if (!searchAutoPreset.trim()) return true;
    const q = searchAutoPreset.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.triggers.some((t) => t.toLowerCase().includes(q)) ||
      p.replies.some((r) => r.toLowerCase().includes(q))
    );
  });

  const activeTplValue = templatesDraft[selectedTplKey] || '';
  const renderedPreview = activeTplValue
    .replace(/\{mencao\}/gi, '@MariaSilva')
    .replace(/\{nome\}/gi, 'Maria Silva')
    .replace(/\{grupo\}/gi, 'Comunidade VIP Tech')
    .replace(/\{comunidade\}/gi, 'Rede Central')
    .replace(/\{minutos\}/gi, '120')
    .replace(/\{motivo\}/gi, 'Apresentação pendente')
    .replace(/\{regras\}/gi, '1. Respeito mútuo | 2. Sem spam')
    .replace(/\{hora\}/gi, new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));

  return (
    <div className="space-y-6">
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

      {mode === 'modules' && (
        <>
          {/* Pacotes Prontos Modulares (1 clique) */}
          <AnimatedCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                  <AnimatedIconsax name="magic" size={16} className="text-[var(--accent)]" />
                  <span>Pacotes Prontos Modulares (Perfil do Workspace / Grupos)</span>
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Ative ou desative conjuntos inteiros de módulos e comandos em 1 clique. Um snapshot automático é salvo para rollback.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={presetScope}
                  onChange={(e) => setPresetScope(e.target.value as any)}
                  className="nwa-input nwa-select max-w-[190px]"
                >
                  <option value="all">Aplicar em: Todos Grupos</option>
                  {communities.length > 0 && <option value="community">Aplicar em: Comunidade</option>}
                </select>
                {presetScope === 'community' && communities.length > 0 && (
                  <select
                    value={presetCommunityId}
                    onChange={(e) => setPresetCommunityId(e.target.value)}
                    className="nwa-input nwa-select max-w-[200px]"
                  >
                    {communities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {presets.map((preset) => (
                <div
                  key={preset.id}
                  className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-[var(--foreground)]">{preset.name}</div>
                    <div className="text-[11px] font-medium text-[var(--accent)]">{preset.subtitle}</div>
                    <p className="text-[11px] text-[var(--muted)] leading-relaxed">{preset.description}</p>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--separator)]">
                    <span className="text-[10px] text-[var(--muted)]">
                      +{preset.enabledModuleIds.length} ON / {preset.disabledModuleIds.length} OFF
                    </span>
                    <RippleButton
                      variant="secondary"
                      className="px-2.5 py-1.5"
                      disabled={busyId === preset.id}
                      onClick={() => handleApplyPreset(preset)}
                    >
                      <AnimatedIconsax name="flash" size={14} />
                      <span>{busyId === preset.id ? 'Aplicando...' : 'Aplicar Pacote'}</span>
                    </RippleButton>
                  </div>
                </div>
              ))}
            </div>
          </AnimatedCard>

          {/* Barra de Controle e Catálogo dos 19 Módulos */}
          <AnimatedCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(MODULE_CATEGORY_LABELS).map(([k, meta]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelectedCategory(k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                      selectedCategory === k
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                        : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <AnimatedIconsax name={meta.icon} size={13} />
                    <span>{meta.label}</span>
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={searchMod}
                onChange={(e) => setSearchMod(e.target.value)}
                placeholder="Buscar módulo..."
                className="nwa-input max-w-[240px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-5 p-3 rounded-xl bg-[var(--surface-secondary)]/50 border border-[var(--border)] text-xs">
              <AnimatedSwitch
                checked={applyToGroups}
                onCheckedChange={setApplyToGroups}
                label="Sincronizar ativação/desativação em todos os grupos"
              />
              <AnimatedSwitch
                checked={toggleCommands}
                onCheckedChange={setToggleCommands}
                label="Ativar/Desativar comandos vinculados automaticamente"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredModules.map((mod) => {
                const isBusy = busyId === mod.id;
                return (
                  <div
                    key={mod.id}
                    className={`p-4 rounded-xl border transition space-y-3 ${
                      mod.isGlobalEnabled
                        ? 'bg-[var(--surface-secondary)]/50 border-[var(--border)]'
                        : 'bg-[var(--surface)]/40 border-dashed border-[var(--border)] opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--foreground)]">{mod.name}</div>
                        <span className="inline-block mt-1 px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[10px] font-mono text-[var(--muted)]">
                          {mod.id}
                        </span>
                      </div>
                      <AnimatedSwitch
                        checked={mod.isGlobalEnabled}
                        onCheckedChange={(v) => {
                          if (!isBusy) handleToggleModule(mod, v);
                        }}
                      />
                    </div>

                    <p className="text-[11px] text-[var(--muted)] leading-relaxed">{mod.description}</p>

                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--muted)] pt-1 border-t border-[var(--separator)]">
                      <span className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                        Grupos: <strong className="text-[var(--foreground)]">{mod.enabledGroupsCount}/{mod.totalGroupsCount}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                        Comandos: <strong className="text-[var(--foreground)]">{mod.activeCommandsCount}/{mod.commandsCount}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)]">
                        Usos: <strong className="text-[var(--accent)]">{mod.totalExecCount}</strong>
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
                      <RippleButton
                        variant="secondary"
                        className="px-2.5 py-1"
                        disabled={isBusy}
                        onClick={() => handleResetModule(mod)}
                      >
                        <AnimatedIconsax name="refresh" size={13} />
                        <span>Restaurar Padrão</span>
                      </RippleButton>
                      <IconButton
                        icon="trash"
                        tone="rose"
                        title="Excluir comandos deste módulo"
                        onClick={() => {
                          if (!isBusy) setConfirmDeleteMod(mod);
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </AnimatedCard>
        </>
      )}

      {mode === 'presets' && (
        <div className="space-y-6">
          {/* Gerenciador Modular de Templates Globais */}
          <AnimatedCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                  <AnimatedIconsax name="document" size={16} className="text-[var(--accent)]" />
                  <span>Gerenciador Modular de Templates & Mensagens</span>
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Edite as mensagens de boas-vindas, avisos no PV, noturno e remoção com prévia ao vivo e aplique em lote.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  value={tplScope}
                  onChange={(e) => setTplScope(e.target.value as any)}
                  className="nwa-input nwa-select max-w-[210px]"
                >
                  <option value="all_groups">Aplicar no Workspace + Todos Grupos</option>
                  {communities.length > 0 && <option value="community">Aplicar no Workspace + Comunidade</option>}
                  <option value="tenant_defaults">Salvar apenas Padrão Workspace</option>
                </select>
                {tplScope === 'community' && communities.length > 0 && (
                  <select
                    value={tplCommunityId}
                    onChange={(e) => setTplCommunityId(e.target.value)}
                    className="nwa-input nwa-select max-w-[180px]"
                  >
                    {communities.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
                <RippleButton disabled={savingTpl} onClick={handleApplyTemplatesBulk}>
                  <AnimatedIconsax name="tickCircle" size={15} />
                  <span>{savingTpl ? 'Aplicando...' : 'Aplicar Templates'}</span>
                </RippleButton>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
              <div className="lg:col-span-4 space-y-1.5">
                {TEMPLATE_FIELD_DEFS.map((def) => (
                  <button
                    key={def.key}
                    type="button"
                    onClick={() => setSelectedTplKey(def.key)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition cursor-pointer ${
                      selectedTplKey === def.key
                        ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--foreground)] font-bold'
                        : 'bg-[var(--surface-secondary)]/50 border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {def.label}
                  </button>
                ))}
              </div>

              <div className="lg:col-span-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {TEMPLATE_VARIABLES.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() =>
                          setTemplatesDraft((prev) => ({
                            ...prev,
                            [selectedTplKey]: `${prev[selectedTplKey] || ''}${prev[selectedTplKey] ? ' ' : ''}${v}`,
                          }))
                        }
                        className="px-2 py-0.5 rounded bg-[var(--surface-secondary)] border border-[var(--border)] font-mono text-[10px] text-[var(--accent)] hover:opacity-80 cursor-pointer"
                      >
                        +{v}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const def = TEMPLATE_FIELD_DEFS.find((d) => d.key === selectedTplKey);
                      if (def) {
                        setTemplatesDraft((prev) => ({ ...prev, [selectedTplKey]: def.defaultText }));
                      }
                    }}
                    className="text-[11px] text-[var(--muted)] hover:text-[var(--foreground)] flex items-center gap-1 cursor-pointer"
                  >
                    <AnimatedIconsax name="refresh" size={12} />
                    <span>Restaurar este template</span>
                  </button>
                </div>

                <textarea
                  rows={5}
                  value={activeTplValue}
                  onChange={(e) => setTemplatesDraft((prev) => ({ ...prev, [selectedTplKey]: e.target.value }))}
                  className="nwa-input"
                />

                <div className="p-3.5 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] space-y-1">
                  <div className="text-[10px] uppercase tracking-wider text-[var(--muted)] font-bold flex items-center gap-1.5">
                    <AnimatedIconsax name="eye" size={12} />
                    <span>Prévia Renderizada no WhatsApp</span>
                  </div>
                  <div className="text-xs text-[var(--foreground)] whitespace-pre-wrap leading-relaxed">
                    {renderedPreview || '(vazio)'}
                  </div>
                </div>
              </div>
            </div>
          </AnimatedCard>

          {/* 51 Presets Integrados de Auto-Resposta */}
          <AnimatedCard className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                  <AnimatedIconsax name="message2" size={16} className="text-[var(--accent)]" />
                  <span>Presets Nativos de Auto-Resposta ({autoPresets.length})</span>
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Ative, desative, personalize gatilhos/respostas ou exclua qualquer um dos 51 presets globais.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={searchAutoPreset}
                  onChange={(e) => setSearchAutoPreset(e.target.value)}
                  placeholder="Buscar gatilho ou resposta..."
                  className="nwa-input max-w-[230px]"
                />
                <RippleButton
                  variant="secondary"
                  onClick={async () => {
                    await apiFetch('/api/system-modules/auto-response-presets/reset', { method: 'POST' });
                    await loadData();
                    setFeedback({ type: 'ok', text: 'Todos os 51 presets de auto-resposta restaurados para o padrão.' });
                  }}
                >
                  <AnimatedIconsax name="refresh" size={14} />
                  <span>Restaurar Todos</span>
                </RippleButton>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1 text-xs">
              {filteredAutoPresets.map((p) => (
                <div
                  key={p.id}
                  className={`p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                    p.isActive
                      ? 'bg-[var(--surface-secondary)]/50 border-[var(--border)]'
                      : 'bg-[var(--surface)]/40 border-dashed border-[var(--border)] opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
                        <span className="truncate">{p.name}</span>
                        {p.isEdited && (
                          <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 text-[9px] font-semibold">
                            Editado
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--accent)] truncate mt-0.5">
                        Gatilhos: {p.triggers.join(', ')}
                      </div>
                      <div className="text-[11px] text-[var(--muted)] line-clamp-2 mt-1">
                        {p.replyType === 'audio' ? `[Áudio] ${p.replies[0]}` : p.replies[0]}
                      </div>
                    </div>
                    <AnimatedSwitch checked={p.isActive} onCheckedChange={(v) => handleToggleAutoPreset(p, v)} />
                  </div>

                  <div className="flex justify-end gap-1.5 pt-1 border-t border-[var(--separator)]">
                    <RippleButton
                      variant="secondary"
                      className="px-2 py-1"
                      onClick={() => {
                        setEditingPreset(p);
                        setEpTriggers(p.triggers.join(', '));
                        setEpReplies(p.replies.join('\n'));
                        setEpReplyType((p.replyType as any) || 'text');
                      }}
                    >
                      <AnimatedIconsax name="setting" size={12} />
                      <span>Editar</span>
                    </RippleButton>
                    <IconButton
                      icon="trash"
                      tone="rose"
                      title="Ocultar / Excluir preset"
                      onClick={() => handleDeleteAutoPreset(p)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </AnimatedCard>
        </div>
      )}

      {/* Diálogo Confirmar Exclusão de Módulo */}
      <AnimatedDialog
        open={Boolean(confirmDeleteMod)}
        onClose={() => setConfirmDeleteMod(null)}
        title={`Excluir módulo "${confirmDeleteMod?.name || ''}"`}
        subtitle="Todos os comandos vinculados serão removidos via tombstone e o módulo será desativado nos grupos."
        icon="warning"
        size="sm"
        footer={
          <>
            <RippleButton type="button" variant="secondary" onClick={() => setConfirmDeleteMod(null)}>
              <span>Cancelar</span>
            </RippleButton>
            <RippleButton type="button" variant="danger" disabled={Boolean(busyId)} onClick={handleDeleteModule}>
              <AnimatedIconsax name="trash" size={14} />
              <span>Excluir Módulo</span>
            </RippleButton>
          </>
        }
      >
        <p className="text-xs text-[var(--foreground)] leading-relaxed">
          Você poderá reativar este módulo e restaurar todos os seus comandos a qualquer momento clicando em
          <strong> "Restaurar Padrão"</strong> na Central Modular.
        </p>
      </AnimatedDialog>

      {/* Diálogo Editar Preset de Auto-Resposta */}
      <AnimatedDialog
        open={Boolean(editingPreset)}
        onClose={() => setEditingPreset(null)}
        title={`Personalizar Preset: ${editingPreset?.name || ''}`}
        subtitle="Ajuste palavras-gatilho, tipo e variações de resposta sorteada."
        icon="message2"
        size="md"
        footer={
          <>
            <RippleButton type="button" variant="secondary" onClick={() => setEditingPreset(null)}>
              <span>Cancelar</span>
            </RippleButton>
            <RippleButton
              type="button"
              onClick={() => (document.getElementById('edit-ar-preset-form') as HTMLFormElement | null)?.requestSubmit()}
            >
              <AnimatedIconsax name="tickCircle" size={14} />
              <span>Salvar Alterações</span>
            </RippleButton>
          </>
        }
      >
        <form id="edit-ar-preset-form" onSubmit={handleSaveEditedPreset} className="space-y-3 text-xs">
          <div>
            <label className="block text-[var(--muted)] mb-1">Gatilhos separados por vírgula</label>
            <input
              type="text"
              value={epTriggers}
              onChange={(e) => setEpTriggers(e.target.value)}
              className="nwa-input font-mono"
            />
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Tipo de Resposta</label>
            <select
              value={epReplyType}
              onChange={(e) => setEpReplyType(e.target.value as any)}
              className="nwa-input nwa-select"
            >
              <option value="text">Texto / Mensagem</option>
              <option value="audio">Áudio URL (PTT)</option>
              <option value="image">Imagem URL</option>
            </select>
          </div>
          <div>
            <label className="block text-[var(--muted)] mb-1">Respostas (uma opção aleatória por linha)</label>
            <textarea
              rows={5}
              value={epReplies}
              onChange={(e) => setEpReplies(e.target.value)}
              className="nwa-input"
            />
          </div>
        </form>
      </AnimatedDialog>
    </div>
  );
}
