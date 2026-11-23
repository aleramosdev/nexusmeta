import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, downloadAuthenticatedFile } from '@/services/api';
import { IconButton, RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard } from '@/components/animate-ui/components/AnimatedPrimitives';
import { GradientText } from '@/components/animate-ui/text/AnimatedText';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import type { BlacklistEntry, Community, WhatsAppGroup } from '@/types';

interface UniversalListItem {
  id: string;
  list_type: 'BLACKLIST' | 'WHITELIST';
  match_type: 'PHONE' | 'DDI' | 'DOMAIN' | 'REGEX' | 'KEYWORD';
  pattern_value: string;
  reason: string | null;
  severity: 'low' | 'medium' | 'high';
  added_by_user: string | null;
  hit_count: number;
  created_at: string;
}

export function BlacklistTab() {
  const {} = useAuth();
  const [entries, setEntries] = useState<BlacklistEntry[]>([]);
  const [universalEntries, setUniversalEntries] = useState<UniversalListItem[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);

  const [entryType, setEntryType] = useState<'PHONE' | 'DDI_BLOCK' | 'DDD_BLOCK' | 'WHITELIST_EXCEPTION'>('PHONE');
  const [scope, setScope] = useState<'GLOBAL' | 'COMMUNITY' | 'GROUP'>('GLOBAL');
  const [targetScopeId, setTargetScopeId] = useState('');
  const [phoneOrDdi, setPhoneOrDdi] = useState('');
  const [reason, setReason] = useState('');

  // Universal Rule form
  const [univListType, setUnivListType] = useState<'BLACKLIST' | 'WHITELIST'>('BLACKLIST');
  const [univMatchType, setUnivMatchType] = useState<'PHONE' | 'DDI' | 'DOMAIN' | 'REGEX' | 'KEYWORD'>('PHONE');
  const [univPattern, setUnivPattern] = useState('');
  const [univSeverity, setUnivSeverity] = useState<'low' | 'medium' | 'high'>('high');
  const [univReason, setUnivReason] = useState('');
  const [editingEntry, setEditingEntry] = useState<BlacklistEntry | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const cardBg = 'bg-[var(--surface)] border-[var(--border)]';

  const loadData = async () => {
    try {
      const [bRes, uRes, cRes, gRes] = await Promise.all([
        apiFetch<{ entries: BlacklistEntry[] }>('/api/blacklist'),
        apiFetch<{ entries: UniversalListItem[] }>('/api/moderation/universal-list'),
        apiFetch<{ communities: Community[] }>('/api/groups/communities'),
        apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups'),
      ]);
      setEntries(bRes.entries || []);
      setUniversalEntries(uRes.entries || []);
      setCommunities(cRes.communities || []);
      setGroups(gRes.groups || []);
    } catch {}
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOkMsg(null);
    try {
      if (editingEntry) {
        await apiFetch(`/api/blacklist/${editingEntry.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            entryType,
            scope,
            targetScopeId: scope === 'GLOBAL' ? null : targetScopeId || null,
            phoneOrDdi,
            reason,
          }),
        });
        setEditingEntry(null);
        setOkMsg('Regra local atualizada com sucesso!');
      } else {
        await apiFetch('/api/blacklist', {
          method: 'POST',
          body: JSON.stringify({
            entryType,
            scope,
            targetScopeId: scope === 'GLOBAL' ? null : targetScopeId || null,
            phoneOrDdi,
            reason,
          }),
        });
        setOkMsg('Regra local adicionada!');
      }
      setPhoneOrDdi('');
      setReason('');
      await loadData();
    } catch (err: any) {
      setError(err?.message);
    }
  };

  const handleAddUniversal = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setOkMsg(null);
    try {
      await apiFetch('/api/moderation/universal-list', {
        method: 'POST',
        body: JSON.stringify({
          listType: univListType,
          matchType: univMatchType,
          patternValue: univPattern,
          severity: univSeverity,
          reason: univReason,
        }),
      });
      setUnivPattern('');
      setUnivReason('');
      setOkMsg(`Regra Universal (${univListType}) gravada em botwhatsapp_universal — válida para todos os workspaces!`);
      await loadData();
    } catch (err: any) {
      setError(err?.message);
    }
  };

  const columns: Array<{
    type: 'PHONE' | 'DDI_BLOCK' | 'WHITELIST_EXCEPTION';
    title: string;
    icon: IconsaxName;
    color: string;
    badge: string;
  }> = [
    {
      type: 'PHONE',
      title: 'Lista Negra (Números)',
      icon: 'shieldCross',
      color: '#fb7185',
      badge: 'bg-rose-500/15 text-rose-300',
    },
    {
      type: 'DDI_BLOCK',
      title: 'DDIs Internacionais Bloqueados',
      icon: 'global',
      color: '#fbbf24',
      badge: 'bg-amber-500/15 text-amber-300',
    },
    {
      type: 'WHITELIST_EXCEPTION',
      title: 'Whitelist (Exceções)',
      icon: 'shieldTick',
      color: '#34d399',
      badge: 'bg-emerald-500/15 text-emerald-300',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <GradientText text="Base Universal + Regras Locais (Lista Negra, DDI & Branca)" />
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Gerencie a Base Universal compartilhada entre toda a rede NexusWA (`botwhatsapp_universal`: telefones, DDIs, domínios, regex e palavras) e exceções/bloqueios locais do seu workspace.
          </p>
        </div>
        <RippleButton
          variant="secondary"
          onClick={() => downloadAuthenticatedFile('/api/blacklist/export.csv', 'nexuswa_blacklist_whitelist.csv')}
        >
          <AnimatedIconsax name="document" size={16} />
          <span>Exportar Regras CSV</span>
        </RippleButton>
      </div>

      <GuideBanner
        title="Diferença entre Base Universal e Regras Locais (Como usar cada uma)"
        summary="Aqui você protege seus grupos contra golpistas, números estrangeiros de spam, links proibidos e também pode liberar pessoas de confiança."
        steps={[
          {
            title: '1. Base Universal (Proteção em Rede)',
            detail:
              'Tudo o que é adicionado na Base Universal vale imediatamente no banco separado (botwhatsapp_universal) para barrar golpes conhecidos por telefone, DDI, domínio de site ou palavras-chave.',
          },
          {
            title: '2. Regras Locais do seu Workspace',
            detail:
              'Use o formulário local para bloquear um número específico ou um código de país (ex: +234, +91) apenas em um grupo, comunidade ou em todo o seu painel.',
          },
          {
            title: '3. Whitelist (Lista Branca)',
            detail:
              'Sempre que precisar liberar um parceiro, administrador ou cliente VIP para não ser barrado por filtros automáticos, cadastre-o como Whitelist!',
          },
        ]}
        options={[
          {
            term: 'BLACKLIST (Lista Negra)',
            explanation: 'Números, domínios ou termos bloqueados automaticamente: pedidos de entrada são recusados e mensagens são removidas.',
          },
          {
            term: 'WHITELIST (Lista Branca)',
            explanation: 'Lista VIP de confiança que tem prioridade máxima e nunca sofre punição automática pelos filtros.',
          },
          {
            term: 'DDI (Código do País)',
            explanation: 'Bloqueia números estrangeiros inteiros (Brasil é 55; para barrar spam da Índia use 91, Nigéria 234, etc.).',
          },
        ]}
        tip="Cadastre números apenas com dígitos (sem +, espaço ou traços), exemplo: 5511999998888."
      />

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
          {error}
        </div>
      )}
      {okMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
          {okMsg}
        </div>
      )}

      {/* Bloco 1: Base Universal */}
      <AnimatedCard className={`p-6 ${cardBg} space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <AnimatedIconsax name="shieldSecurity" size={18} color="#38bdf8" />
            <span>Base Universal Compartilhada (Válida para Todos os Usuários)</span>
          </div>
          <span className="text-[11px] font-semibold text-sky-400">
            {universalEntries.length} regras universais ativas
          </span>
        </div>

        <form onSubmit={handleAddUniversal} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <select
            value={univListType}
            onChange={(e) => setUnivListType(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
          >
            <option value="BLACKLIST">BLACKLIST UNIVERSAL</option>
            <option value="WHITELIST">WHITELIST UNIVERSAL</option>
          </select>
          <select
            value={univMatchType}
            onChange={(e) => setUnivMatchType(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
          >
            <option value="PHONE">Telefone Exato</option>
            <option value="DDI">Prefixo DDI</option>
            <option value="DOMAIN">Domínio / Link</option>
            <option value="KEYWORD">Palavra-Chave</option>
            <option value="REGEX">Regex Avançado</option>
          </select>
          <input
            type="text"
            required
            value={univPattern}
            onChange={(e) => setUnivPattern(e.target.value)}
            placeholder="Ex: bit.ly, 91, 5511999..."
            className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
          />
          <select
            value={univSeverity}
            onChange={(e) => setUnivSeverity(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
          >
            <option value="high">Severidade Alta</option>
            <option value="medium">Severidade Média</option>
            <option value="low">Severidade Baixa</option>
          </select>
          <input
            type="text"
            value={univReason}
            onChange={(e) => setUnivReason(e.target.value)}
            placeholder="Motivo universal..."
            className="px-3 py-2 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
          />
          <RippleButton type="submit">
            <span>Salvar Universal</span>
          </RippleButton>
        </form>

        {universalEntries.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pt-1">
            {universalEntries.map((u) => (
              <div
                key={u.id}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                        u.list_type === 'BLACKLIST'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {u.list_type}
                    </span>
                    <span className="text-[10px] text-sky-400 font-semibold">{u.match_type}</span>
                  </div>
                  <div className="font-mono font-bold mt-1 truncate">{u.pattern_value}</div>
                  {u.reason && <div className="text-[11px] text-[var(--muted)] truncate">{u.reason}</div>}
                </div>
                <IconButton
                  icon="trash"
                  tone="rose"
                  onClick={async () => {
                    await apiFetch(`/api/moderation/universal-list/${u.id}`, { method: 'DELETE' });
                    await loadData();
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </AnimatedCard>

      <AnimatedCard className={`p-6 ${cardBg}`}>
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[var(--muted)] mb-1">Tipo de Regra</label>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as any)}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="PHONE">Bloquear Número</option>
                <option value="DDI_BLOCK">Bloquear Código DDI</option>
                <option value="WHITELIST_EXCEPTION">Whitelist (Permitir Número)</option>
              </select>
            </div>
            <div>
              <label className="block text-[var(--muted)] mb-1">Escopo</label>
              <select
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value as any);
                  setTargetScopeId('');
                }}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              >
                <option value="GLOBAL">Global (Todos Grupos)</option>
                <option value="COMMUNITY">Comunidade</option>
                <option value="GROUP">Grupo Individual</option>
              </select>
            </div>
            {scope !== 'GLOBAL' && (
              <div>
                <label className="block text-[var(--muted)] mb-1">Destino</label>
                <select
                  value={targetScopeId}
                  onChange={(e) => setTargetScopeId(e.target.value)}
                  required
                  className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
                >
                  <option value="">Selecionar...</option>
                  {scope === 'COMMUNITY'
                    ? communities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))
                    : groups.map((g) => (
                        <option key={g.id} value={g.groupJid}>
                          {g.name}
                        </option>
                      ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-[var(--muted)] mb-1">
                {entryType === 'DDI_BLOCK' ? 'Código DDI (ex: 1, 44, 351)' : 'Número Completo (55...)'}
              </label>
              <input
                type="text"
                required
                value={phoneOrDdi}
                onChange={(e) => setPhoneOrDdi(e.target.value)}
                placeholder={entryType === 'DDI_BLOCK' ? 'Ex: 91' : 'Ex: 15551234567'}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-[var(--foreground)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Motivo ou observação"
              className="flex-1 min-w-[220px] px-3.5 py-2.5 rounded-xl bg-[var(--field-background)] border border-[var(--border)] text-xs text-[var(--foreground)]"
            />
            <RippleButton type="submit">
              <AnimatedIconsax name="add" size={16} />
              <span>{editingEntry ? 'Salvar Alteração Local' : 'Adicionar Regra Local'}</span>
            </RippleButton>
            {editingEntry && (
              <button
                type="button"
                onClick={() => {
                  setEditingEntry(null);
                  setPhoneOrDdi('');
                  setReason('');
                }}
                className="px-3 py-2 rounded-xl border border-[var(--border)] text-xs text-[var(--muted)] cursor-pointer"
              >
                Cancelar Edição
              </button>
            )}
          </div>
        </form>
      </AnimatedCard>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {columns.map((col) => {
          const items = entries.filter((e) => e.entryType === col.type);
          return (
            <AnimatedCard key={col.type} tilt className={`p-5 ${cardBg} space-y-3`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <AnimatedIconsax name={col.icon} size={18} color={col.color} />
                  <span>{col.title}</span>
                </div>
                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${col.badge}`}>{items.length}</span>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[var(--surface-secondary)]/70 border border-[var(--border)] flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono font-bold">
                        {col.type === 'DDI_BLOCK' ? `+${item.phoneOrDdi}` : item.phoneOrDdi}
                      </div>
                      <div className="text-[10px] text-cyan-400 uppercase mt-0.5">{item.scope}</div>
                      {item.reason && <div className="text-[var(--muted)] mt-1">{item.reason}</div>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        icon="setting"
                        tone="cyan"
                        onClick={() => {
                          setEditingEntry(item);
                          setEntryType(item.entryType);
                          setScope(item.scope);
                          setTargetScopeId(item.targetScopeId || '');
                          setPhoneOrDdi(item.phoneOrDdi);
                          setReason(item.reason || '');
                        }}
                      />
                      <IconButton
                        icon="trash"
                        tone="rose"
                        onClick={async () => {
                          await apiFetch(`/api/blacklist/${item.id}`, { method: 'DELETE' });
                          await loadData();
                        }}
                      />
                    </div>
                  </div>
                ))}
                {items.length === 0 && <div className="text-xs text-[var(--muted)] text-center py-6">Nenhum registro.</div>}
              </div>
            </AnimatedCard>
          );
        })}
      </div>
    </div>
  );
}
