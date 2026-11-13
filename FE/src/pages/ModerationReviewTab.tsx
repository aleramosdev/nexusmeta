import React, { useCallback, useEffect, useState } from 'react';
import { Button, Chip } from '@heroui/react';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { GuideBanner } from '@/components/HelpGuide';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/services/api';

interface ReviewStats {
  totalHashes: number;
  approvedHashes: number;
  blockedHashes: number;
  pendingReviews: number;
  totalCacheHits: number;
  tokensSaved: number;
  universalBlacklistCount: number;
  universalWhitelistCount: number;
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

export function ModerationReviewTab() {
  const { reviewsTick, setPendingReviewCount } = useAuth();
  const [subTab, setSubTab] = useState<'reviews' | 'hashes'>('reviews');
  const [statusFilter, setStatusFilter] = useState<'PENDING' | 'ALL' | 'APPROVED' | 'BLOCKED_MEDIA' | 'BLOCKED_AND_KICKED'>('PENDING');
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [reviews, setReviews] = useState<ReviewTicket[]>([]);
  const [hashes, setHashes] = useState<UniversalHashItem[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [statsRes, revRes, hashRes] = await Promise.all([
        apiFetch<{ stats: ReviewStats }>('/api/moderation/stats'),
        apiFetch<{ reviews: ReviewTicket[] }>(`/api/moderation/reviews?status=${statusFilter}`),
        apiFetch<{ hashes: UniversalHashItem[] }>('/api/moderation/hashes'),
      ]);
      setStats(statsRes.stats);
      setPendingReviewCount(Number(statsRes.stats?.pendingReviews || 0));
      setReviews(revRes.reviews || []);
      setHashes(hashRes.hashes || []);
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao carregar dados do Banco Universal.' });
    }
  }, [statusFilter, setPendingReviewCount]);

  useEffect(() => {
    loadData();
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
        text: `Decisão "${decision}" gravada no Banco Universal! Próximas mídias com este hash custarão 0 tokens.`,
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
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao excluir hash.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--foreground)] flex items-center gap-2.5">
            <AnimatedIconsax name="shieldSecurity" size={22} variant="Bulk" className="text-[var(--accent)]" />
            <span>Revisão Manual Admins & Banco Universal de Hashes</span>
          </h1>
          <p className="text-xs text-[var(--muted)] mt-1">
            Base de conhecimento criptográfica separada (`botwhatsapp_universal`): figurinhas, imagens e links validados não gastam tokens novamente para nenhum usuário da plataforma.
          </p>
        </div>

        <div className="flex gap-2">
          <Button size="sm" variant={subTab === 'reviews' ? 'primary' : 'secondary'} onPress={() => setSubTab('reviews')}>
            Fila Manual ({stats?.pendingReviews || 0})
          </Button>
          <Button size="sm" variant={subTab === 'hashes' ? 'primary' : 'secondary'} onPress={() => setSubTab('hashes')}>
            Hashes Universais ({stats?.totalHashes || 0})
          </Button>
        </div>
      </div>

      <GuideBanner
        title="Como funciona a Revisão Manual & Banco Universal de Hashes?"
        summary="Para proteger seu dinheiro e evitar falsos bloqueios, sempre que o bot analisa uma figurinha ou imagem pela 1ª vez ele grava um código único (Hash SHA-256) no banco universal botwhatsapp_universal. Se o bot ficar em dúvida, ele não arrisca: manda o item para você decidir aqui."
        steps={[
          {
            title: '1. Olhe os Chamados Pendentes (REV-XXXX)',
            detail:
              'Na aba "Fila Manual", veja a imagem/texto que deixou o bot em dúvida, quem enviou e o motivo detectado.',
          },
          {
            title: '2. Tome sua Decisão com 1 Clique',
            detail:
              'Escolha Aprovar Mídia (fica liberada para sempre sem gastar tokens), Bloquear Mídia (barra figurinhas iguais), ou Bloquear + Expulsar + Blacklist Universal.',
          },
          {
            title: '3. Decida também pelo WhatsApp',
            detail:
              'Se preferir não abrir o painel, basta responder direto no grupo da Staff com "!aprovar REV-XXXX" ou "!bloquear REV-XXXX".',
          },
        ]}
        options={[
          {
            term: 'Economia de Tokens em 0ms',
            explanation:
              'Na segunda vez que alguém mandar a mesma figurinha em qualquer grupo (ou até em outros workspaces), o sistema reconhece pelo Hash e aplica sua decisão instantaneamente sem chamar sua IA.',
          },
          {
            term: 'Hashes Universais',
            explanation:
              'Permite auditar, alternar entre Aprovado/Bloqueado ou apagar registros gravados no cache universal.',
          },
        ]}
        tip="Quanto mais decisões você e os admins confirmam no início, mais inteligente e rápido o filtro automático fica com custo zero de tokens."
      />

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4">
          <div className="text-[11px] font-medium text-[var(--muted)]">Aguardando Admins</div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{stats?.pendingReviews ?? 0}</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4">
          <div className="text-[11px] font-medium text-[var(--muted)]">Hashes em Cache Universal</div>
          <div className="text-2xl font-bold text-[var(--foreground)] mt-1">{stats?.totalHashes ?? 0}</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4">
          <div className="text-[11px] font-medium text-[var(--muted)]">Acertos (Sem Chamar IA)</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">{stats?.totalCacheHits ?? 0}</div>
        </div>
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-4">
          <div className="text-[11px] font-medium text-[var(--muted)]">Tokens Economizados</div>
          <div className="text-2xl font-bold text-sky-400 mt-1">
            {(stats?.tokensSaved ?? 0).toLocaleString('pt-BR')}
          </div>
        </div>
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
              Nenhum item na fila manual para este filtro. Quando a IA ou heurística ficar em dúvida sobre alguma figurinha, imagem ou link, o ticket aparecerá aqui e no grupo da staff!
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
                      <span className="text-[var(--muted)]">Motivo da dúvida:</span> {t.botReason} (Confiança:{' '}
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

      {subTab === 'hashes' && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--border)] p-5 space-y-3">
          <div className="text-sm font-bold text-[var(--foreground)]">
            Registro Criptográfico Compartilhado (`universal_media_hashes`)
          </div>
          <div className="space-y-2 max-h-[540px] overflow-y-auto">
            {hashes.map((h) => (
              <div
                key={h.id}
                className="p-3.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0 max-w-xl">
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
                    <span className="text-[11px] font-semibold text-emerald-400">
                      {h.hit_count} reuso(s) • {Number(h.tokens_saved_estimate || 0)} tokens economizados
                    </span>
                  </div>
                  <div className="text-xs text-[var(--foreground)] truncate">{h.ai_summary || h.sample_preview}</div>
                  <div className="text-[10px] font-mono text-[var(--muted)] truncate">
                    SHA256: {h.sha256_hash} {h.perceptual_hash ? `| pHash: ${h.perceptual_hash}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onPress={() => updateHashVerdict(h.id, h.verdict === 'APPROVED' ? 'BLOCKED' : 'APPROVED')}
                    isDisabled={busyId === h.id}
                  >
                    Alternar para {h.verdict === 'APPROVED' ? 'BLOCKED' : 'APPROVED'}
                  </Button>
                  <Button size="sm" variant="danger" onPress={() => deleteHash(h.id)}>
                    Excluir
                  </Button>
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
