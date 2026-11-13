import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import {
  AnimatedCard,
  AnimatedSheet,
  AnimatedSwitch,
} from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { TenantCommand } from '@/types';

const CATEGORY_LABELS: Record<string, string> = {
  ALL: 'Todos',
  geral: 'Geral',
  grupo: 'Grupo & Staff',
  moderacao: 'Moderação',
  seguranca: 'Blindagem & Listas',
  automacao: 'Apresentação & IA',
  personalizado: 'Personalizados',
};

export function CommandsTab() {
  const [commands, setCommands] = useState<TenantCommand[]>([]);
  const [actionKeys, setActionKeys] = useState<Array<{ key: string; label: string }>>([]);
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [search, setSearch] = useState('');
  const [bulkPrefix, setBulkPrefix] = useState('!');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TenantCommand | null>(null);
  const [fCommandKey, setFCommandKey] = useState('CUSTOM_TEXT');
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

  const [simInput, setSimInput] = useState('!comandos');
  const [simRole, setSimRole] = useState<'ALL' | 'ADMINS' | 'OWNER'>('ALL');

  const loadCommands = async () => {
    try {
      const res = await apiFetch<{
        commands: TenantCommand[];
        availableActionKeys: Array<{ key: string; label: string }>;
      }>('/api/commands');
      setCommands(res.commands || []);
      setActionKeys(res.availableActionKeys || []);
    } catch {}
  };

  useEffect(() => {
    loadCommands();
  }, []);

  const openCreateModal = () => {
    setEditing(null);
    setFCommandKey('CUSTOM_TEXT');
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
    setModalOpen(true);
  };

  const openEditModal = (cmd: TenantCommand) => {
    setEditing(cmd);
    setFCommandKey(cmd.commandKey);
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
    setModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      if (editing) {
        await apiFetch(`/api/commands/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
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
      setFeedback({ type: 'err', text: err?.message || 'Erro ao salvar comando.' });
    } finally {
      setSaving(false);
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

  const filtered = commands.filter((c) => {
    if (filterCategory !== 'ALL' && c.category !== filterCategory) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.triggerName.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      (c.aliases || []).some((a) => a.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="Comandos & Ações no WhatsApp" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Personalize o gatilho, prefixo, permissão e resposta de cada comando executado nos grupos.
          </p>
        </div>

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

          <RippleButton
            variant="secondary"
            onClick={async () => {
              if (!confirm('Restaurar gatilhos e descrições padrão dos comandos nativos?')) return;
              await apiFetch('/api/commands/reset-defaults', { method: 'POST' });
              await loadCommands();
              setFeedback({ type: 'ok', text: 'Comandos nativos restaurados para o padrão.' });
            }}
          >
            <AnimatedIconsax name="refresh" size={15} />
            <span>Restaurar Padrão</span>
          </RippleButton>

          <RippleButton onClick={openCreateModal}>
            <AnimatedIconsax name="add" size={16} />
            <span>Novo Comando</span>
          </RippleButton>
        </div>
      </div>

      <GuideBanner
        title="O que são os Comandos do WhatsApp e como personalizá-los?"
        summary="Comandos são atalhos digitados no chat (ex: !comandos para listar tudo, !regras, !historico, !aprovar REV-1234, !perguntar). Você escolhe quem pode usar, o tempo de espera anti-flood e até se a resposta apaga sozinha."
        steps={[
          {
            title: '1. Ajuste o Prefixo Global ou Individual',
            detail:
              'Por padrão todos usam "!", mas você pode mudar para "/", "." ou "#" no seletor acima ou criar gatilhos sem prefixo (Modo KEYWORD).',
          },
          {
            title: '2. Defina Quem Pode Usar (Permissão)',
            detail:
              'Escolha TODOS (membros comuns), ADMINS (só equipe de moderação) ou DONO (só você) direto nos botões de cada comando.',
          },
          {
            title: '3. Crie Respostas Personalizadas',
            detail:
              'Clique em "+ Novo Comando" para responder automaticamente perguntas frequentes como PIX, catálogo, links oficiais ou chamar a IA.',
          },
        ]}
        options={[
          {
            term: 'Modo Gatilho (PREFIX / KEYWORD / REGEX)',
            explanation:
              'PREFIX exige o símbolo (!regras). KEYWORD dispara só de citar a palavra no texto. REGEX aceita expressões avançadas.',
          },
          {
            term: 'Cooldown (segundos)',
            explanation: 'Impede que o mesmo usuário dispare o comando várias vezes seguidas enchendo o grupo.',
          },
          {
            term: 'Auto-Apagar Resposta',
            explanation: 'Se definir ex: 30 segundos, o bot apaga a própria resposta depois desse tempo para manter o grupo limpo.',
          },
          {
            term: '!aprovar / !bloquear REV-XXXX',
            explanation: 'Comandos rápidos dos admins no WhatsApp para decidir pendências enviadas pelo bot.',
          },
        ]}
        tip="Você pode ativar 'Apagar mensagem de gatilho' para que o !comando digitado pelo membro suma na hora e só apareça a resposta limpa do bot."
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

      {/* Search & Category Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterCategory(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                filterCategory === key
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                  : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--foreground)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar comando ou apelido..."
          className="nwa-input max-w-[260px]"
        />
      </div>

      <AnimatedCard className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--surface-secondary)] text-[var(--muted)] uppercase border-b border-[var(--border)]">
              <tr>
                <th className="p-3.5">Ativo</th>
                <th className="p-3.5">Comando & Apelidos</th>
                <th className="p-3.5">Ação / Descrição</th>
                <th className="p-3.5">Quem Pode Usar</th>
                <th className="p-3.5">Apagar Msg</th>
                <th className="p-3.5 text-right">Configurar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--separator)]">
              {filtered.map((cmd) => (
                <tr key={cmd.id} className="hover:bg-[var(--surface-secondary)]/40 transition-colors">
                  <td className="p-3.5">
                    <AnimatedSwitch
                      checked={cmd.isEnabled}
                      onCheckedChange={(v) => quickToggle(cmd, 'isEnabled', v)}
                    />
                  </td>
                  <td className="p-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-[var(--surface-secondary)] border border-[var(--border)] font-mono font-bold text-[var(--accent)]">
                        {cmd.prefix}
                        {cmd.triggerName}
                      </span>
                      {!cmd.isSystem && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 text-[10px] font-semibold">
                          Personalizado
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
                    {cmd.customReply && (
                      <div className="text-[11px] text-[var(--accent)] mt-0.5 truncate">
                        Resposta customizada configurada
                      </div>
                    )}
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
                      {!cmd.isSystem && (
                        <IconButton
                          icon="trash"
                          tone="rose"
                          title="Excluir Comando"
                          onClick={async () => {
                            if (!confirm(`Excluir comando ${cmd.prefix}${cmd.triggerName}?`)) return;
                            await apiFetch(`/api/commands/${cmd.id}`, { method: 'DELETE' });
                            await loadCommands();
                          }}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[var(--muted)]">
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
        subtitle="Defina palavra de ativação, apelidos alternativos, permissão e resposta personalizada."
      >
        <form onSubmit={handleSaveModal} className="space-y-4 text-xs">
          {!editing && (
            <div>
              <label className="block text-[var(--muted)] mb-1">Ação Executada pelo Bot</label>
              <select
                value={fCommandKey}
                onChange={(e) => setFCommandKey(e.target.value)}
                className="nwa-input nwa-select"
              >
                {actionKeys.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          )}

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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[var(--muted)] mb-1">Apelidos / Aliases (vírgula)</label>
              <input
                type="text"
                value={fAliases}
                onChange={(e) => setFAliases(e.target.value)}
                placeholder="ex: lock, bloquear, fechar_chat"
                className="nwa-input font-mono"
              />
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
            <label className="block text-[var(--muted)] mb-1">
              {fCommandKey === 'CUSTOM_TEXT'
                ? 'Mensagem de Resposta no Grupo * ({mencao}, {nome}, {numero}, {grupo}, {comunidade}, {args}, {hora})'
                : 'Mensagem de Confirmação Personalizada (opcional — suporta {mencao}, {nome}, {args}, {hora})'}
            </label>
            <textarea
              rows={4}
              value={fCustomReply}
              onChange={(e) => setFCustomReply(e.target.value)}
              placeholder="Ex: Olá {mencao}, bem-vindo ao grupo *{grupo}* às {hora}!"
              className="nwa-input"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <AnimatedSwitch checked={fEnabled} onCheckedChange={setFEnabled} label="Comando Ativo" />
            <AnimatedSwitch
              checked={fDeleteTrigger}
              onCheckedChange={setFDeleteTrigger}
              label="Apagar mensagem do usuário após executar"
            />
            <AnimatedSwitch
              checked={fRequiresBotAdmin}
              onCheckedChange={setFRequiresBotAdmin}
              label="Exigir Bot como Admin do Grupo"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--separator)]">
            <RippleButton type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              <span>Cancelar</span>
            </RippleButton>
            <RippleButton type="submit" disabled={saving}>
              <AnimatedIconsax name="tickCircle" size={16} />
              <span>{saving ? 'Salvando...' : 'Salvar Comando'}</span>
            </RippleButton>
          </div>
        </form>
      </AnimatedSheet>

      {/* Simulador Interativo de Comandos */}
      <AnimatedCard className="p-5 bg-[var(--surface)] border border-[var(--border)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
              <AnimatedIconsax name="flash" size={16} className="text-[var(--accent)]" />
              <span>Simulador Rápido de Comandos (Sandbox)</span>
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Digite como um participante digitaria no WhatsApp para testar qual comando dispara, a permissão e a resposta gerada.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 text-xs">
          <input
            type="text"
            value={simInput}
            onChange={(e) => setSimInput(e.target.value)}
            placeholder="Ex: !regras, !ban 5511999..., ou palavra-chave"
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

          const allowed =
            matched.permission === 'ALL' ||
            (matched.permission === 'ADMINS' && (simRole === 'ADMINS' || simRole === 'OWNER')) ||
            (matched.permission === 'OWNER' && simRole === 'OWNER');

          const previewText = (matched.customReply || `[Ação nativa do sistema: ${matched.commandKey}]`)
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
                  Comando detectado: {matched.prefix}{matched.triggerName} ({matched.commandKey})
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    allowed ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
                  }`}
                >
                  {allowed ? 'Permissão Concedida' : `Bloqueado (Requer ${matched.permission})`}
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
    </div>
  );
}
