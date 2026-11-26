import { useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { NotificationBadge } from '@/components/transitions/TransitionsKit';
import type { PanelInboxMessage } from '@/types';

type InboxFilter = 'ALL' | 'UNREAD' | 'DM' | 'GROUP_REPLY';

export function PanelInboxPanel({ compact = false, embedded = false }: { compact?: boolean; embedded?: boolean }) {
  const [messages, setMessages] = useState<PanelInboxMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<InboxFilter>('ALL');
  const [loading, setLoading] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadInbox = async () => {
    setLoading(true);
    try {
      const qs = filter === 'UNREAD' ? '?unreadOnly=true&limit=60' : '?limit=60';
      const res = await apiFetch<{ unreadCount: number; messages: PanelInboxMessage[] }>(
        `/api/groups/inbox${qs}`
      );
      setMessages(res.messages || []);
      setUnreadCount(Number(res.unreadCount || 0));
    } catch {
      // Silencioso no widget inicial caso sessão esteja expirando
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInbox();
  }, [filter]);

  const markAllRead = async () => {
    try {
      const res = await apiFetch<{ unreadCount: number }>('/api/groups/inbox/read', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setUnreadCount(Number(res.unreadCount || 0));
      setMessages((prev) => prev.map((m) => ({ ...m, readByPanel: true })));
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erro ao marcar mensagens como lidas.' });
    }
  };

  const handleReply = async (msgId: string) => {
    const text = (replyDrafts[msgId] || '').trim();
    if (!text) return;
    setSendingId(msgId);
    setFeedback(null);
    try {
      await apiFetch(`/api/groups/inbox/${msgId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      setReplyDrafts((prev) => ({ ...prev, [msgId]: '' }));
      setFeedback({ type: 'ok', text: 'Resposta enviada pelo WhatsApp com sucesso.' });
      await loadInbox();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Falha ao enviar resposta.' });
    } finally {
      setSendingId(null);
    }
  };

  const visibleMessages = messages.filter((m) => {
    if (filter === 'UNREAD') return !m.readByPanel && m.direction === 'IN';
    if (filter === 'DM') return m.isDm;
    if (filter === 'GROUP_REPLY') return !m.isDm;
    return true;
  });

  const shown = compact ? visibleMessages.slice(0, 6) : visibleMessages.slice(0, 25);

  return (
    <div
      className={
        embedded
          ? 'space-y-3'
          : 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4'
      }
    >
      {!embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent)]/12 border border-[var(--accent)]/30 flex items-center justify-center text-[var(--accent)]">
              <AnimatedIconsax name="messages" size={18} />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--foreground)] flex items-center gap-2">
                <span>Caixa de Entrada do Bot (PV & Respostas)</span>
                {unreadCount > 0 && (
                  <NotificationBadge open={unreadCount > 0}>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)]">
                      {unreadCount} nova(s)
                    </span>
                  </NotificationBadge>
                )}
              </div>
              <p className="text-xs text-[var(--muted)]">
                Mensagens recebidas no privado (DM) ou respostas citando o bot nos grupos para responder direto pelo painel.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border)] bg-[var(--surface-secondary)] hover:border-[var(--accent)]/40 text-[var(--foreground)] cursor-pointer"
              >
                Marcar tudo como lido
              </button>
            )}
            <button
              type="button"
              onClick={loadInbox}
              disabled={loading}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[var(--border)] bg-[var(--surface-secondary)] hover:border-[var(--accent)]/40 text-[var(--foreground)] cursor-pointer"
            >
              {loading ? 'Atualizando...' : 'Atualizar'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[var(--muted)]">
            PV &amp; Respostas ({unreadCount} não lida{unreadCount === 1 ? '' : 's'})
          </span>
          <div className="flex items-center gap-1.5">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[var(--border)] bg-[var(--surface-secondary)] hover:border-[var(--accent)]/40 text-[var(--foreground)] cursor-pointer"
              >
                Marcar lidas
              </button>
            )}
            <button
              type="button"
              onClick={loadInbox}
              disabled={loading}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-[var(--border)] bg-[var(--surface-secondary)] hover:border-[var(--accent)]/40 text-[var(--foreground)] cursor-pointer"
            >
              {loading ? '...' : 'Atualizar'}
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            { id: 'ALL', label: 'Todas' },
            { id: 'UNREAD', label: `Não lidas (${unreadCount})` },
            { id: 'DM', label: 'Privado (PV)' },
            { id: 'GROUP_REPLY', label: 'Respostas em Grupos' },
          ] as Array<{ id: InboxFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition cursor-pointer ${
              filter === tab.id
                ? 'bg-[var(--accent)]/15 border-[var(--accent)]/50 text-[var(--accent)]'
                : 'bg-[var(--surface-secondary)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`px-3 py-2 rounded-xl text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--muted)]">
          Nenhuma mensagem capturada neste filtro ainda. Quando alguém chamar no PV ou responder o bot em um grupo, aparecerá aqui em tempo real.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          {shown.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl border p-3.5 space-y-2 ${
                !m.readByPanel && m.direction === 'IN'
                  ? 'border-[var(--accent)]/40 bg-[var(--accent)]/[0.04]'
                  : 'border-[var(--border)] bg-[var(--surface-secondary)]/50'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold ${
                      m.direction === 'OUT'
                        ? 'bg-sky-500/15 text-sky-400'
                        : m.isDm
                        ? 'bg-amber-500/15 text-amber-400'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {m.direction === 'OUT' ? 'Enviada pelo Painel' : m.isDm ? 'PV / Privado' : 'Resposta no Grupo'}
                  </span>
                  <span className="font-semibold text-[var(--foreground)] truncate">
                    {m.senderName || m.senderJid.split('@')[0]}
                  </span>
                  {m.groupName && (
                    <span className="text-[var(--muted)] truncate">em {m.groupName}</span>
                  )}
                </div>
                <span className="text-[var(--muted)] font-mono">
                  {m.createdAt ? new Date(m.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''}
                </span>
              </div>

              {m.quotedBotText && (
                <div className="text-xs px-2.5 py-1.5 rounded-lg border-l-2 border-[var(--accent)] bg-[var(--surface)] text-[var(--muted)] line-clamp-2">
                  Bot disse: {m.quotedBotText}
                </div>
              )}

              <p className="text-xs text-[var(--foreground)] whitespace-pre-wrap break-words">
                {m.messageText}
              </p>

              {m.direction === 'IN' && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={replyDrafts[m.id] || ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleReply(m.id);
                      }
                    }}
                    placeholder="Escreva sua resposta para enviar direto pelo WhatsApp..."
                    className="nwa-input flex-1 text-xs"
                  />
                  <RippleButton
                    size="sm"
                    disabled={sendingId === m.id || !(replyDrafts[m.id] || '').trim()}
                    onClick={() => handleReply(m.id)}
                  >
                    {sendingId === m.id ? 'Enviando...' : 'Responder'}
                  </RippleButton>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
