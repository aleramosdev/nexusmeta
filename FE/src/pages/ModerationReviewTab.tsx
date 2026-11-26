import { useCallback, useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { AnimatedTabs } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';
import {
  ModerationPenaltiesPanel,
  ModerationShieldMatrixPanel,
  type ModerationEventRow,
  type TenantMuteRow,
  type TenantStrikeRow,
} from '@/components/ModerationControlsPanels';
import {
  ModerationListsPanel,
  ModerationPresentationsPanel,
} from '@/components/ModerationListsAndPresentationsPanels';
import { SecurityAndReportsPanel } from '@/components/groups/SecurityAndReportsPanel';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';
import type { AppTab, Community, DeepNavigationTarget, WhatsAppGroup } from '@/types';

type ModerationSubTab = 'reviews' | 'reports_owners' | 'presentations' | 'lists' | 'penalties' | 'hashes';

interface ReviewStats {
  totalHashes: number;
  approvedHashes: number;
  blockedHashes: number;
  pendingReviews: number;
  totalCacheHits: number;
  tokensSaved: number;
  universalBlacklistCount: number;
  universalWhitelistCount: number;
  universalDddCount?: number;
  universalDdiCount?: number;
}

interface ReviewTicket {
  id: string;
  ticketCode: string;
  groupName: string;
  senderName: string;
  senderPhone: string;
  mediaType: string;
  sha256Hash: string;
  perceptualHash: string | null;
  contentExcerpt: string | null;
  mediaPreviewB64: string | null;
  botReason: string;
  aiConfidence: number;
  status: string;
  decidedBy: string | null;
  decidedVia: string | null;
  decisionNotes: string | null;
  createdAt: string;
}

interface UniversalHashItem {
  id: string;
  sha256_hash: string;
  perceptual_hash: string | null;
  dhash_u64?: string | null;
  media_type: string;
  verdict: 'APPROVED' | 'BLOCKED' | 'PENDING_REVIEW';
  risk_category: string;
  confidence: number;
  ai_summary: string;
  sample_preview: string;
  hit_count: number;
  tokens_saved_estimate: number;
  reviewed_by: string | null;
  created_at: string;
}

export function ModerationReviewTab({
  onNavigate,
  initialTarget,
  onConsumeTarget,
}: {
  onNavigate?: (tab: AppTab, target?: DeepNavigationTarget) => void;
  initialTarget?: DeepNavigationTarget | null;
  onConsumeTarget?: () => void;
} = {}) {
  const { reviewsTick, setPendingReviewCount } = useAuth();
  const [subTab, setSubTab] = useState<ModerationSubTab>('reviews');
  const [statusFilter, setStatusFilter] = useState<
    'PENDING' | 'ALL' | 'APPROVED' | 'BLOCKED_MEDIA' | 'BLOCKED_AND_KICKED'
  >('PENDING');
  const [presInitialFilter, setPresInitialFilter] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!initialTarget) return;
    if (initialTarget.subTab === 'presentations') {
      setSubTab('presentations');
      if (initialTarget.filter) setPresInitialFilter(initialTarget.filter);
    } else if (initialTarget.subTab === 'lists') {
      setSubTab('lists');
    } else if (initialTarget.subTab === 'hashes') {
      setSubTab('hashes');
    } else if (initialTarget.subTab === 'penalties' || initialTarget.subTab === 'shields') {
      setSubTab('penalties');
    } else if (initialTarget.subTab === 'reports' || initialTarget.subTab === 'reports_owners' || initialTarget.subTab === 'security') {
      setSubTab('reports_owners');
    } else if (initialTarget.subTab === 'reviews') {
      setSubTab('reviews');
      if (
        initialTarget.filter === 'PENDING' ||
        initialTarget.filter === 'ALL' ||
        initialTarget.filter === 'APPROVED' ||
        initialTarget.filter === 'BLOCKED_MEDIA' ||
        initialTarget.filter === 'BLOCKED_AND_KICKED'
      ) {
        setStatusFilter(initialTarget.filter);
      }
    }
    onConsumeTarget?.();
  }, [initialTarget, onConsumeTarget]);

  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [reviews, setReviews] = useState<ReviewTicket[]>([]);
  const [hashes, setHashes] = useState<UniversalHashItem[]>([]);
  const [mutes, setMutes] = useState<TenantMuteRow[]>([]);
  const [strikes, setStrikes] = useState<TenantStrikeRow[]>([]);
  const [events, setEvents] = useState<ModerationEventRow[]>([]);
  const [groups, setGroups] = useState<WhatsAppGroup[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [pendingPresCount, setPendingPresCount] = useState(0);
  const [localRulesCount, setLocalRulesCount] = useState(0);

  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmHashDeleteId, setConfirmHashDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [statsRes, revRes, hashRes, muteRes, strikeRes, evtRes, grpRes, commRes, presRes, blRes] =
        await Promise.all([
          apiFetch<{ stats: ReviewStats }>('/api/moderation/stats'),
          apiFetch<{ reviews: ReviewTicket[] }>(`/api/moderation/reviews?status=${statusFilter}`),
          apiFetch<{ hashes: UniversalHashItem[] }>('/api/moderation/hashes'),
          apiFetch<{ mutes: TenantMuteRow[] }>('/api/moderation/mutes').catch(() => ({ mutes: [] })),
          apiFetch<{ strikes: TenantStrikeRow[] }>('/api/moderation/strikes').catch(() => ({ strikes: [] })),
          apiFetch<{ events: ModerationEventRow[] }>('/api/moderation/events').catch(() => ({ events: [] })),
          apiFetch<{ groups: WhatsAppGroup[] }>('/api/groups').catch(() => ({ groups: [] })),
          apiFetch<{ communities: Community[] }>('/api/groups/communities').catch(() => ({ communities: [] })),
          apiFetch<{ members: any[] }>('/api/presentations?status=PENDING').catch(() => ({ members: [] })),
          apiFetch<{ entries: any[] }>('/api/blacklist').catch(() => ({ entries: [] })),
        ]);
      setStats(statsRes.stats);
      setPendingReviewCount(Number(statsRes.stats?.pendingReviews || 0));
      setReviews(revRes.reviews || []);
      setHashes(hashRes.hashes || []);
      setMutes(muteRes.mutes || []);
      setStrikes(strikeRes.strikes || []);
      setEvents(evtRes.events || []);
      setGroups(grpRes.groups || []);
      setCommunities(commRes.communities || []);
      setPendingPresCount((presRes.members || []).length);
      setLocalRulesCount((blRes.entries || []).length);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar Controle de Moderação.' });
    }
  }, [statusFilter, setPendingReviewCount]);

  useEffect(() => {
    void loadData();
  }, [loadData, reviewsTick]);

  const decideTicket = async (
    ticketId: string,
    decision: 'APPROVED' | 'BLOCKED_MEDIA' | 'BLOCKED_AND_KICKED' | 'DISMISSED'
  ) => {
    try {
      setBusyId(ticketId);
      setFeedback(null);
      await apiFetch(`/api/moderation/reviews/${ticketId}/decide`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          notes: notesMap[ticketId] || undefined,
        }),
      });
      setFeedback({
        type: 'ok',
        text: `Decisão "${decision}" gravada no Banco Universal! Próximas mídias similares (SHA-256 + dHash) custarão 0 tokens.`,
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao decidir ticket.' });
    } finally {
      setBusyId(null);
    }
  };

  const updateHashVerdict = async (hashId: string, verdict: 'APPROVED' | 'BLOCKED') => {
    try {
      setBusyId(hashId);
      await apiFetch(`/api/moderation/hashes/${hashId}`, {
        method: 'PATCH',
        body: JSON.stringify({ verdict }),
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao atualizar hash.' });
    } finally {
      setBusyId(null);
    }
  };

  const deleteHash = async (hashId: string) => {
    try {
      await apiFetch(`/api/moderation/hashes/${hashId}`, { method: 'DELETE' });
      setConfirmHashDeleteId(null);
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao excluir hash.' });
    }
  };

  const totalProtectionRules =
    localRulesCount + (stats?.universalBlacklistCount || 0) + (stats?.universalWhitelistCount || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--foreground)] flex items-center gap-2.5">
            <AnimatedIconsax name="shieldSecurity" size={22} variant="Bulk" className="text-[var(--accent)]" />
            <span>Controle Unificado de Moderação</span>
          </h1>
          <p className="text-xs text-[var(--muted)] mt-1">
            Triagem humana de mídias, aprovações/rejeições de apresentações, Listas Universal &amp; Local (Blacklist, VIP, DDD, DDI), Mutes/Strikes e Banco Perceptual 0 Tokens.
          </p>
        </div>

        <AnimatedTabs
          value={subTab}
          onChange={setSubTab}
          tabs={[
            { id: 'reviews', label: `Triagem Mídias (${stats?.pendingReviews || 0})`, icon: 'clock' },
            { id: 'reports_owners', label: 'Denúncias & Donos', icon: 'warning' },
            { id: 'presentations', label: `Apresentações (${pendingPresCount})`, icon: 'userTick' },
            { id: 'lists', label: `Listas, DDD & DDI (${totalProtectionRules})`, icon: 'shieldCross' },
            { id: 'penalties', label: `Mutes & Blindagem (${mutes.length + strikes.length})`, icon: 'volumeSlash' },
            { id: 'hashes', label: `Hashes & dHash (${stats?.totalHashes || 0})`, icon: 'key' },
          ]}
        />
      </div>

      <SectionGuideBanner
        title="Central 5-em-1 de Moderação, Apresentações, Listas DDD/DDI & Pipeline Zero-Tokens"
        summary="Todas as decisões humanas alimentam automaticamente a proteção em 0ms (SHA-256, dHash perceptual 64-bit Hamming <= 5, jsQR, Whisper STT, Listas DDD/DDI/VIP e apresentações), evitando desperdício de tokens."
        faqCategory="moderacao-midias"
        icon="shieldSecurity"
        onNavigate={onNavigate}
        steps={[
          {
            title: '1. Triagem Mídias & Áudios (REV-XXXX)',
            detail:
              'Imagens, figurinhas ou áudios ambíguos chegam aqui sem queimar IA paga. Ao aprovar ou bloquear, o dHash perceptual bloqueia futuras variações automaticamente em 0ms.',
          },
          {
            title: '2. Log & Ações em Apresentações',
            detail:
              'Aceite, rejeite pela Opção A (mantém no grupo pedindo reenvio) ou remova em 2 cliques, coloque em Espera (ON_HOLD) ou encaminhe direto para os admins.',
          },
          {
            title: '3. Whitelist VIP, Blacklist, DDD Brasil & DDI País',
            detail:
              'Whitelist sempre tem Prioridade 1 absoluta. DDIs estrangeiros e DDDs brasileiros problemáticos podem ser barrados instantaneamente no escopo Local ou Universal.',
          },
        ]}
        options={[
          {
            term: 'Atalhos Clicáveis nos KPIs',
            explanation: 'Clique em qualquer um dos 4 cartões abaixo para pular direto para Triagem, Apresentações, Listas DDD/DDI ou Banco dHash.',
          },
          {
            term: 'Comandos Rápidos no WhatsApp',
            explanation: '!aprovar REV-XXXX, !bloquear REV-XXXX, !ban, !mute, !blacklist, !whitelist.',
          },
        ]}
        zeroTokenTips={[
          'Pipeline em 5 camadas filtra RAM LRU + SHA-256 -> dHash Hamming <= 5 -> QR Offline jsQR -> Whisper gratuito antes de reduzir qualquer imagem inédita para 512px Q68.',
        ]}
        mistakesToAvoid={[
          'Esquecer de cadastrar um parceiro estrangeiro ou de DDD bloqueado na Exceção VIP (Whitelist) caso seu grupo bloqueie internacionais.',
        ]}
      />

      {/* 4 KPIs Clicáveis */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setSubTab('reviews')}
          className={`text-left rounded-2xl bg-[var(--surface)] border p-4 transition cursor-pointer hover:border-[var(--accent)]/50 ${
            subTab === 'reviews' ? 'border-[var(--accent)]' : 'border-[var(--border)]'
          }`}
        >
          <div className="text-[11px] font-medium text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="clock" size={14} className="text-amber-400" />
            <span>Triagem Mídias Pendentes</span>
          </div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{stats?.pendingReviews ?? 0}</div>
          <div className="text-[10px] text-[var(--muted)] mt-0.5">Abrir fila REV</div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('presentations')}
          className={`text-left rounded-2xl bg-[var(--surface)] border p-4 transition cursor-pointer hover:border-[var(--accent)]/50 ${
            subTab === 'presentations' ? 'border-[var(--accent)]' : 'border-[var(--border)]'
          }`}
        >
          <div className="text-[11px] font-medium text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="userTick" size={14} className="text-emerald-400" />
            <span>Apresentações Pendentes</span>
          </div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">{pendingPresCount}</div>
          <div className="text-[10px] text-[var(--muted)] mt-0.5">Aceitar, rejeitar ou colocar em espera</div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('lists')}
          className={`text-left rounded-2xl bg-[var(--surface)] border p-4 transition cursor-pointer hover:border-[var(--accent)]/50 ${
            subTab === 'lists' ? 'border-[var(--accent)]' : 'border-[var(--border)]'
          }`}
        >
          <div className="text-[11px] font-medium text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="shieldCross" size={14} className="text-rose-400" />
            <span>Regras Black / VIP / DDD / DDI</span>
          </div>
          <div className="text-2xl font-bold text-rose-400 mt-1">{totalProtectionRules}</div>
          <div className="text-[10px] text-[var(--muted)] mt-0.5">
            {localRulesCount} locais • {stats?.universalDddCount || 0} DDD univ • {stats?.universalDdiCount || 0} DDI univ
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('hashes')}
          className={`text-left rounded-2xl bg-[var(--surface)] border p-4 transition cursor-pointer hover:border-[var(--accent)]/50 ${
            subTab === 'hashes' ? 'border-[var(--accent)]' : 'border-[var(--border)]'
          }`}
        >
          <div className="text-[11px] font-medium text-[var(--muted)] flex items-center gap-1.5">
            <AnimatedIconsax name="flash" size={14} className="text-sky-400" />
            <span>Tokens Economizados ({stats?.totalCacheHits ?? 0} hits)</span>
          </div>
          <div className="text-2xl font-bold text-sky-400 mt-1">
            {(stats?.tokensSaved ?? 0).toLocaleString('pt-BR')}
          </div>
          <div className="text-[10px] text-[var(--muted)] mt-0.5">{stats?.totalHashes ?? 0} hashes catalogados</div>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* SUB-ABA 1: TRIAGEM DE MÍDIAS */}
      {subTab === 'reviews' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['PENDING', 'ALL', 'APPROVED', 'BLOCKED_MEDIA', 'BLOCKED_AND_KICKED'] as const).map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'primary' : 'secondary'}
                onPress={() => setStatusFilter(st)}
              >
                {st === 'PENDING'
                  ? 'Pendentes'
                  : st === 'ALL'
                  ? 'Todos'
                  : st === 'APPROVED'
                  ? 'Aprovados'
                  : st === 'BLOCKED_MEDIA'
                  ? 'Mídia Bloqueada'
                  : 'Bloqueados + Expulsos'}
              </Button>
            ))}
          </div>

          {reviews.length === 0 ? (
            <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-10 text-center text-xs text-[var(--muted)]">
              Nenhum item na fila de triagem para este filtro. Figurinhas, imagens, QR codes ou áudios suspeitos que exigirem validação humana aparecerão aqui!
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {reviews.map((t) => (
                <div
                  key={t.id}
                  className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Chip size="sm" color="accent" variant="soft" className="font-mono font-bold">
                        {t.ticketCode}
                      </Chip>
                      <Chip size="sm" color="default" variant="soft">
                        {t.mediaType}
                      </Chip>
                    </div>
                    <Chip
                      size="sm"
                      color={t.status === 'PENDING' ? 'warning' : t.status === 'APPROVED' ? 'success' : 'danger'}
                      variant="soft"
                    >
                      {t.status}
                    </Chip>
                  </div>

                  <div className="text-xs text-[var(--foreground)] space-y-1">
                    <div>
                      <span className="text-[var(--muted)]">Grupo:</span> <strong>{t.groupName}</strong>
                    </div>
                    <div>
                      <span className="text-[var(--muted)]">Autor:</span>{' '}
                      <strong>{t.senderName}</strong> ({t.senderPhone || 'N/A'})
                    </div>
                    <div>
                      <span className="text-[var(--muted)]">Motivo da triagem:</span> {t.botReason} (Confiança:{' '}
                      {t.aiConfidence}%)
                    </div>
                  </div>

                  {t.mediaPreviewB64 && (
                    <div className="p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex justify-center">
                      <img
                        src={t.mediaPreviewB64}
                        alt={t.ticketCode}
                        className="max-h-40 rounded-lg object-contain"
                      />
                    </div>
                  )}

                  {t.contentExcerpt && (
                    <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] whitespace-pre-wrap break-words">
                      {t.contentExcerpt}
                    </div>
                  )}

                  <div className="text-[10px] font-mono text-[var(--muted)] truncate">
                    SHA-256: {t.sha256Hash}
                    {t.perceptualHash ? ` | dHash: ${t.perceptualHash}` : ''}
                  </div>

                  {t.status === 'PENDING' ? (
                    <div className="space-y-2.5 pt-2 border-t border-[var(--border)]">
                      <input
                        value={notesMap[t.id] || ''}
                        onChange={(e) => setNotesMap({ ...notesMap, [t.id]: e.target.value })}
                        placeholder="Observação opcional da auditoria humana..."
                        className="w-full px-3 py-1.5 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          onPress={() => decideTicket(t.id, 'APPROVED')}
                          isDisabled={busyId === t.id}
                        >
                          Aprovar (Liberar Universal)
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onPress={() => decideTicket(t.id, 'BLOCKED_MEDIA')}
                          isDisabled={busyId === t.id}
                        >
                          Bloquear Mídia + Apagar
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onPress={() => decideTicket(t.id, 'BLOCKED_AND_KICKED')}
                          isDisabled={busyId === t.id}
                        >
                          Bloquear + Expulsar + Blacklist
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[var(--muted)] pt-2 border-t border-[var(--border)]">
                      Decidido por <strong>{t.decidedBy}</strong> via {t.decidedVia}
                      {t.decisionNotes ? ` — ${t.decisionNotes}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-ABA 2: LOG & AÇÕES DE APRESENTAÇÕES */}
      {subTab === 'presentations' && (
        <ModerationPresentationsPanel
          communities={communities}
          groups={groups}
          initialFilter={presInitialFilter}
          onFeedback={setFeedback}
          onStatsRefresh={loadData}
        />
      )}

      {/* SUB-ABA 3: LISTAS UNIVERSAL & LOCAL (BLACKLIST / WHITELIST / DDD / DDI) */}
      {subTab === 'lists' && (
        <ModerationListsPanel
          communities={communities}
          groups={groups}
          onFeedback={setFeedback}
          onStatsRefresh={loadData}
        />
      )}

      {/* SUB-ABA 4: MUTES, STRIKES & MATRIZ DE BLINDAGEM */}
      {subTab === 'penalties' && (
        <div className="space-y-6">
          <ModerationPenaltiesPanel
            groups={groups}
            mutes={mutes}
            strikes={strikes}
            busyId={busyId}
            onBusy={setBusyId}
            onFeedback={setFeedback}
            onReload={loadData}
          />
          <ModerationShieldMatrixPanel
            groups={groups}
            events={events}
            onReload={loadData}
            onFeedback={setFeedback}
            onNavigate={onNavigate}
          />
        </div>
      )}

      {/* SUB-ABA 5: BANCO DE HASHES (SHA-256 & PERCEPTUAL DHASH) */}
      {subTab === 'reports_owners' && (
        <SecurityAndReportsPanel onFeedback={(fb) => setFeedback(fb)} />
      )}

      {subTab === 'hashes' && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
          <div className="text-sm font-bold text-[var(--foreground)]">
            Registro Criptográfico &amp; Perceptual dHash (universal_media_hashes)
          </div>
          <div className="space-y-2 max-h-[540px] overflow-y-auto">
            {hashes.map((h) => (
              <div
                key={h.id}
                className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <Chip
                      size="sm"
                      color={h.verdict === 'APPROVED' ? 'success' : h.verdict === 'BLOCKED' ? 'danger' : 'warning'}
                      variant="soft"
                    >
                      {h.verdict}
                    </Chip>
                    <Chip size="sm" color="default" variant="soft">
                      {h.media_type}
                    </Chip>
                    {(h.perceptual_hash || h.dhash_u64) && (
                      <Chip size="sm" color="accent" variant="soft">
                        dHash 64-bit Ativo
                      </Chip>
                    )}
                    <span className="text-[11px] font-semibold text-emerald-400">
                      {h.hit_count} reuso(s) • {Number(h.tokens_saved_estimate || 0)} tokens economizados
                    </span>
                  </div>
                  <div className="text-xs text-[var(--foreground)] truncate">{h.ai_summary || h.sample_preview}</div>
                  <div className="text-[10px] font-mono text-[var(--muted)] truncate">
                    SHA256: {h.sha256_hash}
                    {h.perceptual_hash ? ` | dHashHex: ${h.perceptual_hash}` : ''}
                    {h.dhash_u64 ? ` | u64: ${h.dhash_u64}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 items-center">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => updateHashVerdict(h.id, h.verdict === 'APPROVED' ? 'BLOCKED' : 'APPROVED')}
                    isDisabled={busyId === h.id}
                  >
                    Alternar para {h.verdict === 'APPROVED' ? 'BLOCKED' : 'APPROVED'}
                  </Button>
                  {confirmHashDeleteId !== h.id ? (
                    <Button size="sm" variant="danger" onPress={() => setConfirmHashDeleteId(h.id)}>
                      Excluir
                    </Button>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <Button size="sm" variant="danger" onPress={() => deleteHash(h.id)}>
                        Confirmar
                      </Button>
                      <button
                        type="button"
                        onClick={() => setConfirmHashDeleteId(null)}
                        className="text-xs text-[var(--muted)] cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
            {hashes.length === 0 && (
              <div className="text-xs text-[var(--muted)] py-8 text-center">
                Ainda não há hashes catalogados no Banco Universal.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
