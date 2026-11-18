import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedSheet, AnimatedSwitch } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import type { PostList, PostListItem, PostTone } from '@/types';

interface PromoCatalogCommunity {
  id: string;
  name: string;
  description: string;
  groupsCount: number;
  totalParticipants: number;
  inviteUrl: string | null;
  linkedGroups: Array<{
    id: string;
    groupJid: string;
    name: string;
    inviteUrl: string | null;
    participantsCount: number;
  }>;
}

interface PromoCatalogAdminGroup {
  id: string;
  groupJid: string;
  name: string;
  description: string;
  communityId: string | null;
  communityName: string | null;
  botRole: string;
  participantsCount: number;
  inviteUrl: string | null;
}

interface DestinationComplianceItem {
  groupJid: string;
  groupName: string;
  botIsAdmin: boolean;
  botRole: string;
  antiLinkMode: string;
  compatibility: 'safe' | 'caution_admin_only' | 'blocked_by_rules';
  allowsInviteLinks: boolean;
  warnings: string[];
}

interface Props {
  open: boolean;
  activeList: PostList | null;
  onClose: () => void;
  onGenerated: (res: { items: PostListItem[]; list?: PostList; createdCount: number }) => void;
  onFeedback: (fb: { type: 'ok' | 'err'; text: string }) => void;
}

export function GroupPromoGeneratorModal({
  open,
  activeList,
  onClose,
  onGenerated,
  onFeedback,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [sourceTab, setSourceTab] = useState<'groups' | 'communities'>('groups');

  const [communities, setCommunities] = useState<PromoCatalogCommunity[]>([]);
  const [adminGroups, setAdminGroups] = useState<PromoCatalogAdminGroup[]>([]);
  const [destCompliance, setDestCompliance] = useState<DestinationComplianceItem[]>([]);

  const [selectedCommunityIds, setSelectedCommunityIds] = useState<string[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [selectedDestJids, setSelectedDestJids] = useState<string[]>([]);

  const [formatMode, setFormatMode] = useState<'ai_copy' | 'structured_template' | 'link_only'>('ai_copy');
  const [granularity, setGranularity] = useState<'one_per_item' | 'grouped_by_community'>('one_per_item');
  const [tone, setTone] = useState<PostTone>('animador');
  const [customHook, setCustomHook] = useState('');
  const [includeMemberCount, setIncludeMemberCount] = useState(true);
  const [includeDescriptionExcerpt, setIncludeDescriptionExcerpt] = useState(true);
  const [searchSource, setSearchSource] = useState('');
  const [searchDest, setSearchDest] = useState('');
  const [fetchingCommunityLinks, setFetchingCommunityLinks] = useState(false);

  const loadCatalog = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        communities: PromoCatalogCommunity[];
        adminGroups: PromoCatalogAdminGroup[];
        destinationCompliance: DestinationComplianceItem[];
      }>('/api/posts/promo-catalog');
      setCommunities(res.communities || []);
      setAdminGroups(res.adminGroups || []);
      setDestCompliance(res.destinationCompliance || []);

      if (activeList?.targetGroupJids?.length) {
        const safeSet = new Set(
          (res.destinationCompliance || [])
            .filter((d) => d.allowsInviteLinks)
            .map((d) => d.groupJid)
        );
        setSelectedDestJids(activeList.targetGroupJids.filter((j) => safeSet.has(j)));
      }
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao carregar catálogo de divulgação.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    loadCatalog();
  }, [open, activeList?.id]);

  const adminGroupsWithLink = useMemo(
    () => adminGroups.filter((g) => Boolean(g.inviteUrl)),
    [adminGroups]
  );

  const filteredAdminGroups = useMemo(() => {
    const q = searchSource.trim().toLowerCase();
    if (!q) return adminGroups;
    return adminGroups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        (g.communityName || '').toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q)
    );
  }, [adminGroups, searchSource]);

  const filteredCommunities = useMemo(() => {
    const q = searchSource.trim().toLowerCase();
    if (!q) return communities;
    return communities.filter(
      (c) => c.name.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)
    );
  }, [communities, searchSource]);

  const filteredDest = useMemo(() => {
    const q = searchDest.trim().toLowerCase();
    if (!q) return destCompliance;
    return destCompliance.filter((d) => d.groupName.toLowerCase().includes(q));
  }, [destCompliance, searchDest]);

  const toggleGroup = (id: string) => {
    setSelectedGroupIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleCommunity = (id: string) => {
    setSelectedCommunityIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleDest = (jid: string, allowed: boolean) => {
    if (!allowed) return;
    setSelectedDestJids((prev) => (prev.includes(jid) ? prev.filter((x) => x !== jid) : [...prev, jid]));
  };

  const handleGenerate = async () => {
    if (!activeList) return;
    if (selectedCommunityIds.length === 0 && selectedGroupIds.length === 0) {
      onFeedback({
        type: 'err',
        text: 'Selecione ao menos 1 Comunidade ou Grupo (Admin/Dono) com link ativo para divulgar.',
      });
      return;
    }

    setGenerating(true);
    try {
      const res = await apiFetch<{
        createdCount: number;
        items: PostListItem[];
        list?: PostList;
      }>(`/api/posts/lists/${activeList.id}/generate-group-promos`, {
        method: 'POST',
        body: JSON.stringify({
          communityIds: selectedCommunityIds,
          groupIds: selectedGroupIds,
          formatMode,
          granularity,
          tone,
          customHook: customHook.trim() || undefined,
          includeMemberCount,
          includeDescriptionExcerpt,
          destinationGroupJids: selectedDestJids.length > 0 ? selectedDestJids : undefined,
        }),
      });
      onGenerated(res);
      onFeedback({
        type: 'ok',
        text: `${res.createdCount} item(ns) de divulgação adicionados à lista "${activeList.name}" com proteção anti-spam Meta!`,
      });
      onClose();
    } catch (err: any) {
      onFeedback({ type: 'err', text: err?.message || 'Erro ao gerar divulgações.' });
    } finally {
      setGenerating(false);
    }
  };

  return (
    <AnimatedSheet
      open={open && Boolean(activeList)}
      onClose={onClose}
      title="Divulgação Inteligente de Comunidades & Grupos (Admin/Dono)"
      subtitle="Selecione os links das suas comunidades e grupos administrados, escolha se a IA cria os textos ou apenas o link, e valide as regras dos grupos de destino sem risco de spam."
      icon="share"
      size="2xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="text-[11px] text-[var(--muted)]">
            Selecionados: <strong>{selectedCommunityIds.length}</strong> comunidade(s) •{' '}
            <strong>{selectedGroupIds.length}</strong> grupo(s) Admin/Dono
          </div>
          <div className="flex items-center gap-2">
            <RippleButton type="button" variant="secondary" onClick={onClose} disabled={generating}>
              Cancelar
            </RippleButton>
            <RippleButton type="button" onClick={handleGenerate} disabled={generating || loading}>
              <AnimatedIconsax name="magic" size={15} />
              <span>
                {generating
                  ? 'Gerando Divulgações...'
                  : `Preencher Lista (${selectedCommunityIds.length + selectedGroupIds.length})`}
              </span>
            </RippleButton>
          </div>
        </div>
      }
    >
      <div className="space-y-5 text-xs">
        {/* 1. O QUE VOCÊ QUER DIVULGAR (COMUNIDADES & GRUPOS ADMIN/DONO SEPARADOS) */}
        <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[var(--foreground)]">
                1. Escolha quais Comunidades ou Grupos (Admin/Dono) você quer divulgar
              </div>
              <div className="text-[11px] text-[var(--muted)]">
                Separamos apenas as comunidades e grupos onde você é Administrador ou Dono ({adminGroupsWithLink.length} com link oficial pronto).
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSourceTab('groups')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                  sourceTab === 'groups'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                Grupos Admin/Dono ({adminGroups.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceTab('communities')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                  sourceTab === 'communities'
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] text-[var(--muted)] border-[var(--border)]'
                }`}
              >
                Comunidades ({communities.length})
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={searchSource}
              onChange={(e) => setSearchSource(e.target.value)}
              placeholder="Buscar pelo nome, comunidade ou tema..."
              className="nwa-input flex-1 min-w-[200px]"
            />
            {sourceTab === 'groups' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedGroupIds(
                      filteredAdminGroups.filter((g) => Boolean(g.inviteUrl)).map((g) => g.id)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[11px] font-semibold cursor-pointer"
                >
                  Marcar todos com link
                </button>
                {selectedGroupIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedGroupIds([])}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[11px] text-[var(--muted)] cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={fetchingCommunityLinks}
                  onClick={async () => {
                    setFetchingCommunityLinks(true);
                    try {
                      const res = await apiFetch<{
                        totalCommunities: number;
                        totalFound: number;
                        newlyFetched: number;
                        rateLimited: boolean;
                      }>('/api/posts/community-links/fetch', { method: 'POST' });
                      await loadCatalog();
                      onFeedback({
                        type: res.rateLimited ? 'err' : 'ok',
                        text: res.rateLimited
                          ? `Obtidos ${res.totalFound}/${res.totalCommunities} links (pausado por limite temporário).`
                          : `${res.totalFound} de ${res.totalCommunities} comunidade(s) com link pronto (${res.newlyFetched} novo(s)).`,
                      });
                    } catch (err: any) {
                      onFeedback({ type: 'err', text: err?.message || 'Erro ao buscar links das comunidades.' });
                    } finally {
                      setFetchingCommunityLinks(false);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {fetchingCommunityLinks ? 'Buscando Links...' : 'Pegar Todos os Links'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedCommunityIds(
                      filteredCommunities.filter((c) => Boolean(c.inviteUrl)).map((c) => c.id)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[11px] font-semibold cursor-pointer"
                >
                  Marcar todas com link
                </button>
                {selectedCommunityIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCommunityIds([])}
                    className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[11px] text-[var(--muted)] cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            )}
          </div>

          {loading ? (
            <div className="p-6 text-center text-[var(--muted)]">Carregando grupos e comunidades administrados...</div>
          ) : sourceTab === 'groups' ? (
            <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
              {filteredAdminGroups.map((g) => {
                const checked = selectedGroupIds.includes(g.id);
                const hasLink = Boolean(g.inviteUrl);
                return (
                  <label
                    key={g.id}
                    className={`p-2.5 rounded-xl border flex items-start gap-2.5 transition ${
                      !hasLink
                        ? 'opacity-55 bg-[var(--surface)] border-[var(--border)] cursor-not-allowed'
                        : checked
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)]/60 cursor-pointer'
                          : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!hasLink}
                      onChange={() => hasLink && toggleGroup(g.id)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-[var(--foreground)] truncate">{g.name}</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 shrink-0">
                          {g.botRole === 'OWNER' ? 'Dono' : 'Admin'} • {g.participantsCount}
                        </span>
                      </div>
                      {g.communityName && (
                        <div className="text-[10px] text-[var(--accent)] truncate">Comunidade: {g.communityName}</div>
                      )}
                      <div className="text-[10px] font-mono text-[var(--muted)] truncate mt-0.5">
                        {g.inviteUrl || 'Sem link salvo (use Sincronizar ou Resetar Link)'}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
              {filteredCommunities.map((c) => {
                const checked = selectedCommunityIds.includes(c.id);
                const linksCount = c.linkedGroups.filter((lg) => lg.inviteUrl).length;
                const hasLink = linksCount > 0;
                return (
                  <label
                    key={c.id}
                    className={`p-2.5 rounded-xl border flex items-start gap-2.5 transition ${
                      !hasLink
                        ? 'opacity-55 bg-[var(--surface)] border-[var(--border)] cursor-not-allowed'
                        : checked
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)]/60 cursor-pointer'
                          : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--accent)]/40 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!hasLink}
                      onChange={() => hasLink && toggleCommunity(c.id)}
                      className="mt-0.5 accent-[var(--accent)]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-bold text-[var(--foreground)] truncate">{c.name}</span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-teal-500/15 text-teal-400 shrink-0">
                          {linksCount} link(s) • {c.totalParticipants} membros
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--muted)] truncate mt-0.5">
                        {c.description || `${c.groupsCount} subgrupo(s) vinculado(s)`}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. COMO A IA OU O SISTEMA VAI MONTAR AS DIVULGAÇÕES */}
        <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
          <div className="font-bold text-[var(--foreground)]">
            2. Personalização da Divulgação (IA, Template Rico ou Somente Link)
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                [
                  'ai_copy',
                  'Texto Criado pela IA + Link',
                  'A IA lê o tema/descrição de cada grupo e cria convites persuasivos com Spintax anti-spam.',
                ],
                [
                  'structured_template',
                  'Template Rico (0 Tokens)',
                  'Monta texto organizado com saudação variada, resumo da descrição, membros e link oficial.',
                ],
                [
                  'link_only',
                  'Somente o Link Puro',
                  'Adiciona apenas o link oficial de convite sem texto adicional.',
                ],
              ] as const
            ).map(([id, title, desc]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFormatMode(id)}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  formatMode === id
                    ? 'bg-[var(--accent)]/15 border-[var(--accent)] text-[var(--foreground)]'
                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                <div className="font-bold text-xs text-[var(--foreground)]">{title}</div>
                <div className="text-[11px] mt-1 leading-relaxed">{desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Modo de Fila (Anti-Spam Meta)</label>
              <select
                value={granularity}
                onChange={(e) => setGranularity(e.target.value as any)}
                className="nwa-input nwa-select"
              >
                <option value="one_per_item">1 Grupo por Postagem (Rotaciona 1 por vez)</option>
                <option value="grouped_by_community">Agrupar Links da Mesma Comunidade</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">Tom da Divulgação</label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as PostTone)}
                disabled={formatMode === 'link_only'}
                className="nwa-input nwa-select"
              >
                <option value="animador">Animador &amp; Acolhedor</option>
                <option value="informativo">Informativo &amp; Claro</option>
                <option value="vendas">Foco em Conversão / VIP</option>
                <option value="educativo">Educativo &amp; Comunidade</option>
                <option value="executivo">Sério &amp; Profissional</option>
                <option value="descontraido">Descontraído &amp; Amigável</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[var(--muted)] mb-1">
                Frase / Benefício Extra (Opcional)
              </label>
              <input
                type="text"
                value={customHook}
                onChange={(e) => setCustomHook(e.target.value)}
                disabled={formatMode === 'link_only'}
                placeholder="Ex: Sorteios semanais e networking diário!"
                className="nwa-input"
              />
            </div>
          </div>

          {formatMode !== 'link_only' && (
            <div className="flex flex-wrap gap-4 pt-1">
              <AnimatedSwitch
                checked={includeMemberCount}
                onCheckedChange={setIncludeMemberCount}
                label="Destacar quantidade de participantes ativos"
              />
              <AnimatedSwitch
                checked={includeDescriptionExcerpt}
                onCheckedChange={setIncludeDescriptionExcerpt}
                label="Incluir resumo da descrição/tema do grupo"
              />
            </div>
          )}
        </div>

        {/* 3. ONDE POSTAR: SELEÇÃO DE GRUPOS DE DESTINO + VERIFICADOR DE REGRAS E META */}
        <div className="p-4 rounded-xl bg-[var(--surface-secondary)]/60 border border-[var(--border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
                <AnimatedIconsax name="shieldTick" size={16} className="text-emerald-400" />
                <span>3. Onde Postar? (Filtro de Regras do Grupo &amp; Diretrizes Anti-Spam da Meta)</span>
              </div>
              <div className="text-[11px] text-[var(--muted)]">
                O sistema analisa o Anti-Link e as regras de cada grupo antes de permitir a postagem, bloqueando grupos onde você não é admin e há restrição a links.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setSelectedDestJids(
                  destCompliance.filter((d) => d.compatibility === 'safe').map((d) => d.groupJid)
                )
              }
              className="px-2.5 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[11px] font-semibold cursor-pointer"
            >
              Selecionar apenas grupos 100% compatíveis
            </button>
          </div>

          <input
            type="text"
            value={searchDest}
            onChange={(e) => setSearchDest(e.target.value)}
            placeholder="Filtrar grupos de destino onde a lista vai postar..."
            className="nwa-input"
          />

          <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2 pr-1">
            {filteredDest.map((d) => {
              const checked = selectedDestJids.includes(d.groupJid);
              const badge =
                d.compatibility === 'safe'
                  ? { label: 'Compatível', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' }
                  : d.compatibility === 'caution_admin_only'
                    ? { label: 'Permitido (Sou Admin)', cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' }
                    : { label: 'Bloqueado pelas Regras', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' };

              return (
                <label
                  key={d.groupJid}
                  className={`p-2.5 rounded-xl border flex items-start gap-2.5 transition ${
                    !d.allowsInviteLinks
                      ? 'opacity-50 bg-rose-500/5 border-rose-500/25 cursor-not-allowed'
                      : checked
                        ? 'bg-[var(--accent)]/15 border-[var(--accent)]/60 cursor-pointer'
                        : 'bg-[var(--surface)] border-[var(--border)] cursor-pointer'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!d.allowsInviteLinks}
                    onChange={() => toggleDest(d.groupJid, d.allowsInviteLinks)}
                    className="mt-0.5 accent-[var(--accent)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-bold text-[var(--foreground)] truncate">{d.groupName}</span>
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                    {d.warnings.length > 0 && (
                      <div className="text-[10px] text-amber-300/90 mt-0.5">{d.warnings[0]}</div>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      </div>
    </AnimatedSheet>
  );
}
