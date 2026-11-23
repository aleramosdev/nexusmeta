import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/services/api';
import { RippleButton } from '@/components/animate-ui/buttons/AnimatedButtons';
import { AnimatedCard, PageHeader } from '@/components/animate-ui/components/AnimatedPrimitives';
import { AnimatedIconsax } from '@/components/icons/AnimatedIconsax';
import { SectionGuideBanner } from '@/components/SectionGuideBanner';

type CrmStage = 'NEW' | 'IN_PROGRESS' | 'NEGOTIATING' | 'VIP_CONVERTED' | 'ARCHIVED';

interface CrmContactItem {
  id: string;
  contactJid: string;
  phone: string | null;
  name: string;
  stage: CrmStage;
  tags: string[];
  notes: string;
  aiPausedUntil: string | null;
  aiPausedNow: boolean;
  lifetimeValue: number;
  interactionsCount: number;
  lastInteractionAt: string | null;
}

interface QuickReplyItem {
  id: string;
  shortcut: string;
  title: string;
  messageText: string;
  category: string;
}

interface Contact360Data {
  contact: CrmContactItem;
  groups: Array<{ groupName: string; messagesCount: number; trustScore: number }>;
  vipSubscriptions: Array<{ planName: string; status: string; expiresAt: string | null }>;
  recentInbox: Array<{ id: string; direction: string; messageText: string; createdAt: string }>;
}

const STAGES: Array<{ id: CrmStage; label: string; color: string }> = [
  { id: 'NEW', label: '01 · Novos Leads', color: 'border-sky-500/40 bg-sky-500/8' },
  { id: 'IN_PROGRESS', label: '02 · Em Atendimento', color: 'border-indigo-500/40 bg-indigo-500/8' },
  { id: 'NEGOTIATING', label: '03 · Negociando', color: 'border-amber-500/40 bg-amber-500/8' },
  { id: 'VIP_CONVERTED', label: '04 · VIP / Convertido', color: 'border-emerald-500/40 bg-emerald-500/8' },
  { id: 'ARCHIVED', label: '05 · Arquivados', color: 'border-zinc-500/35 bg-zinc-500/8' },
];

export function CrmTab() {
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<CrmContactItem[]>([]);
  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [profile360, setProfile360] = useState<Contact360Data | null>(null);
  const [loading360, setLoading360] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Novo contato
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newTags, setNewTags] = useState('');

  // Enviar mensagem / notas
  const [msgText, setMsgText] = useState('');
  const [pauseAiMins, setPauseAiMins] = useState('30');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [editLtv, setEditLtv] = useState('0');

  // Nova resposta rápida
  const [qrShortcut, setQrShortcut] = useState('');
  const [qrTitle, setQrTitle] = useState('');
  const [qrBody, setQrBody] = useState('');

  const notify = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const loadCrm = useCallback(async () => {
    setLoading(true);
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [cRes, qrRes] = await Promise.all([
        apiFetch<{ contacts: CrmContactItem[] }>(`/api/crm/contacts${q}`),
        apiFetch<{ quickReplies: QuickReplyItem[] }>('/api/crm/quick-replies'),
      ]);
      setContacts(Array.isArray(cRes.contacts) ? cRes.contacts : []);
      setQuickReplies(Array.isArray(qrRes.quickReplies) ? qrRes.quickReplies : []);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao carregar CRM 360°.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  const loadContact360 = useCallback(async (id: string) => {
    setSelectedId(id);
    setLoading360(true);
    try {
      const res = await apiFetch<Contact360Data & { success: boolean }>(`/api/crm/contacts/${id}`);
      setProfile360(res);
      setEditNotes(res.contact.notes || '');
      setEditLtv(String(res.contact.lifetimeValue || 0));
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao carregar ficha 360° do contato.');
    } finally {
      setLoading360(false);
    }
  }, []);

  useEffect(() => {
    void loadCrm();
  }, [loadCrm]);

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newPhone.trim()) return;
    try {
      const res = await apiFetch<{ contact: CrmContactItem }>('/api/crm/contacts', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          phone: newPhone.trim(),
          tags: newTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      setNewName('');
      setNewPhone('');
      setNewTags('');
      notify('ok', `Lead "${res.contact.name}" cadastrado no CRM!`);
      await loadCrm();
      void loadContact360(res.contact.id);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao cadastrar lead.');
    }
  };

  const handleMoveStage = async (contactId: string, stage: CrmStage) => {
    try {
      await apiFetch(`/api/crm/contacts/${contactId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stage }),
      });
      await loadCrm();
      if (selectedId === contactId) {
        void loadContact360(contactId);
      }
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao mover estágio.');
    }
  };

  const handleSaveNotes = async () => {
    if (!profile360) return;
    try {
      await apiFetch(`/api/crm/contacts/${profile360.contact.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          notes: editNotes,
          lifetimeValue: Number(editLtv) || 0,
        }),
      });
      notify('ok', 'Anotações e LTV atualizados!');
      await loadCrm();
      void loadContact360(profile360.contact.id);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao salvar anotações.');
    }
  };

  const handleHandoff = async (minutes: number) => {
    if (!profile360) return;
    try {
      await apiFetch(`/api/crm/contacts/${profile360.contact.id}/handoff`, {
        method: 'POST',
        body: JSON.stringify({ pauseMinutes: minutes }),
      });
      notify(
        'ok',
        minutes > 0
          ? `Handoff ativado! IA pausada por ${minutes} minutos para atendimento humano.`
          : 'IA reativada automaticamente para este contato!'
      );
      await loadCrm();
      void loadContact360(profile360.contact.id);
    } catch (err: any) {
      notify('err', err?.message || 'Erro no Handoff.');
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile360 || !msgText.trim()) return;
    setSendingMsg(true);
    try {
      await apiFetch(`/api/crm/contacts/${profile360.contact.id}/send`, {
        method: 'POST',
        body: JSON.stringify({
          text: msgText.trim(),
          pauseAiMinutes: Number(pauseAiMins) || 0,
        }),
      });
      setMsgText('');
      notify('ok', 'Mensagem enviada pelo WhatsApp e registrada na ficha 360°!');
      await loadContact360(profile360.contact.id);
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao enviar mensagem.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCreateQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrShortcut.trim() || !qrTitle.trim() || !qrBody.trim()) return;
    try {
      await apiFetch('/api/crm/quick-replies', {
        method: 'POST',
        body: JSON.stringify({
          shortcut: qrShortcut.trim().replace(/^\/+/, ''),
          title: qrTitle.trim(),
          messageText: qrBody.trim(),
        }),
      });
      setQrShortcut('');
      setQrTitle('');
      setQrBody('');
      notify('ok', 'Resposta rápida (/macro) salva!');
      await loadCrm();
    } catch (err: any) {
      notify('err', err?.message || 'Erro ao salvar resposta rápida.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="08 · CRM 360° de Leads & Atendimento Humano ↔ IA"
        description="Funil Kanban visual com ficha completa do contato (grupos, Trust Score, Clube VIP, histórico), respostas rápidas /macros e Handoff para pausar a IA enquanto um humano atende."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, telefone ou tag..."
              className="nwa-input w-56 text-xs"
            />
            <RippleButton variant="secondary" onClick={loadCrm}>
              <AnimatedIconsax name="refresh" size={15} spinning={loading} />
              <span>Atualizar</span>
            </RippleButton>
          </div>
        }
      />

      <SectionGuideBanner
        title="Como operar o CRM 360° com Handoff IA ↔ Humano?"
        summary="Toda pessoa que mandar mensagem no privado do bot entra automaticamente em Novos Leads. Clique em qualquer cartão para ver em quais grupos ela participa, enviar mensagem com /macros e pausar a IA durante seu atendimento."
        faqCategory="crm"
        icon="people"
      />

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

      {/* Cadastro rápido de lead */}
      <AnimatedCard className="p-4">
        <form onSubmit={handleCreateContact} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nome do Lead / Cliente *"
            className="nwa-input"
          />
          <input
            type="text"
            required
            value={newPhone}
            onChange={(e) => setNewPhone(e.target.value)}
            placeholder="WhatsApp com DDD (ex: 11999998888) *"
            className="nwa-input font-mono"
          />
          <input
            type="text"
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            placeholder="Tags (ex: vip, quente, suporte)"
            className="nwa-input"
          />
          <RippleButton type="submit" variant="primary" className="justify-center">
            <AnimatedIconsax name="add" size={14} />
            <span>Adicionar Lead</span>
          </RippleButton>
        </form>
      </AnimatedCard>

      {/* Kanban 5 colunas */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {STAGES.map((st) => {
          const items = contacts.filter((c) => c.stage === st.id);
          return (
            <div key={st.id} className={`rounded-2xl border p-3 space-y-2.5 min-h-[260px] ${st.color}`}>
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--border)]">
                <span className="text-xs font-bold text-[var(--foreground)]">{st.label}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--surface)] border border-[var(--border)]">
                  {items.length}
                </span>
              </div>
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
                {items.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void loadContact360(c.id)}
                    className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer space-y-1.5 ${
                      selectedId === c.id
                        ? 'bg-[var(--surface)] border-[var(--accent)] shadow-sm'
                        : 'bg-[var(--surface)]/85 border-[var(--border)] hover:border-[var(--accent)]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[var(--foreground)] truncate">{c.name}</span>
                      {c.aiPausedNow && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold shrink-0">
                          HUMANO
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--muted)]">+{c.phone || c.contactJid.split('@')[0]}</div>
                    <div className="flex flex-wrap gap-1">
                      {c.tags.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="px-1.5 py-0.5 rounded bg-[var(--surface-secondary)] text-[10px] text-[var(--muted)]"
                        >
                          #{t}
                        </span>
                      ))}
                      {c.lifetimeValue > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[10px] font-bold">
                          R$ {c.lifetimeValue.toFixed(0)}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
                {items.length === 0 && (
                  <div className="py-6 text-center text-[11px] text-[var(--muted)] italic">Sem leads nesta etapa</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Ficha 360° + Respostas Rápidas */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <AnimatedCard className="xl:col-span-8 p-5 space-y-4">
          {!profile360 ? (
            <div className="py-12 text-center text-xs text-[var(--muted)]">
              Clique em qualquer lead do Kanban acima para abrir a Ficha 360°, histórico de atendimento, Handoff Humano↔IA e envio direto no WhatsApp.
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
                <div>
                  <h3 className="text-base font-bold text-[var(--foreground)]">{profile360.contact.name}</h3>
                  <div className="text-[11px] font-mono text-[var(--muted)]">
                    +{profile360.contact.phone} • {profile360.contact.interactionsCount} interação(ões)
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={profile360.contact.stage}
                    onChange={(e) => handleMoveStage(profile360.contact.id, e.target.value as CrmStage)}
                    className="nwa-input nwa-select w-44 text-xs"
                  >
                    {STAGES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  {profile360.contact.aiPausedNow ? (
                    <RippleButton size="sm" variant="primary" onClick={() => handleHandoff(0)}>
                      <span>Devolver p/ IA</span>
                    </RippleButton>
                  ) : (
                    <RippleButton size="sm" variant="secondary" onClick={() => handleHandoff(30)}>
                      <span>Pausar IA (30 min)</span>
                    </RippleButton>
                  )}
                </div>
              </div>

              {loading360 && <div className="text-[var(--muted)]">Atualizando ficha 360°...</div>}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-1.5">
                  <div className="font-bold text-[var(--foreground)]">Grupos &amp; Trust Score ({profile360.groups.length})</div>
                  {profile360.groups.length === 0 ? (
                    <div className="text-[11px] text-[var(--muted)]">Nenhuma atividade registrada em grupos.</div>
                  ) : (
                    profile360.groups.map((g, i) => (
                      <div key={i} className="flex items-center justify-between text-[11px]">
                        <span className="truncate">{g.groupName}</span>
                        <span className="font-mono text-emerald-400">
                          Trust {g.trustScore} • {g.messagesCount} msgs
                        </span>
                      </div>
                    ))
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-1.5">
                  <div className="font-bold text-[var(--foreground)]">Clube VIP &amp; Receita ({profile360.vipSubscriptions.length})</div>
                  {profile360.vipSubscriptions.length === 0 ? (
                    <div className="text-[11px] text-[var(--muted)]">Não possui assinatura VIP ativa ainda.</div>
                  ) : (
                    profile360.vipSubscriptions.map((v, i) => (
                      <div key={i} className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold">{v.planName}</span>
                        <span className="text-emerald-400">{v.status}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Notas e LTV */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Anotações comerciais / observações internas..."
                  className="nwa-input sm:col-span-3"
                />
                <div className="space-y-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editLtv}
                    onChange={(e) => setEditLtv(e.target.value)}
                    placeholder="LTV R$"
                    className="nwa-input"
                  />
                  <RippleButton type="button" variant="secondary" onClick={handleSaveNotes} className="w-full justify-center">
                    <span>Salvar Ficha</span>
                  </RippleButton>
                </div>
              </div>

              {/* Enviar WhatsApp com Respostas Rápidas */}
              <form onSubmit={handleSendMessage} className="space-y-2 pt-2 border-t border-[var(--border)]">
                {quickReplies.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickReplies.map((qr) => (
                      <button
                        key={qr.id}
                        type="button"
                        onClick={() => setMsgText(qr.messageText)}
                        className="px-2 py-1 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border)] hover:border-[var(--accent)] text-[11px] font-mono cursor-pointer"
                      >
                        /{qr.shortcut}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder="Escreva a resposta direta no WhatsApp deste lead..."
                    className="nwa-input flex-1 min-w-[220px]"
                  />
                  <select
                    value={pauseAiMins}
                    onChange={(e) => setPauseAiMins(e.target.value)}
                    className="nwa-input nwa-select w-40"
                  >
                    <option value="30">Pausar IA 30m</option>
                    <option value="60">Pausar IA 1h</option>
                    <option value="240">Pausar IA 4h</option>
                    <option value="0">Manter IA ativa</option>
                  </select>
                  <RippleButton type="submit" variant="primary" disabled={sendingMsg || !msgText.trim()}>
                    <AnimatedIconsax name="send" size={14} />
                    <span>{sendingMsg ? '...' : 'Enviar WA'}</span>
                  </RippleButton>
                </div>
              </form>
            </div>
          )}
        </AnimatedCard>

        {/* Biblioteca de Respostas Rápidas (/macros) */}
        <AnimatedCard className="xl:col-span-4 p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-[var(--foreground)]">Respostas Rápidas (/macros)</h3>
          <form onSubmit={handleCreateQuickReply} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={qrShortcut}
                onChange={(e) => setQrShortcut(e.target.value)}
                placeholder="Atalho (ex: pix)"
                className="nwa-input font-mono"
              />
              <input
                type="text"
                required
                value={qrTitle}
                onChange={(e) => setQrTitle(e.target.value)}
                placeholder="Título"
                className="nwa-input"
              />
            </div>
            <textarea
              rows={2}
              required
              value={qrBody}
              onChange={(e) => setQrBody(e.target.value)}
              placeholder="Texto completo da resposta rápida..."
              className="nwa-input"
            />
            <RippleButton type="submit" variant="secondary" className="w-full justify-center">
              <span>Salvar /macro</span>
            </RippleButton>
          </form>

          <div className="space-y-1.5 max-h-60 overflow-y-auto pt-2 border-t border-[var(--border)]">
            {quickReplies.map((qr) => (
              <div
                key={qr.id}
                className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[var(--foreground)]">
                    <span className="font-mono text-[var(--accent)]">/{qr.shortcut}</span> · {qr.title}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] line-clamp-2">{qr.messageText}</div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/crm/quick-replies/${qr.id}`, { method: 'DELETE' });
                    await loadCrm();
                  }}
                  className="text-rose-400 hover:text-rose-300 cursor-pointer shrink-0"
                >
                  <AnimatedIconsax name="trash" size={14} />
                </button>
              </div>
            ))}
          </div>
        </AnimatedCard>
      </div>
    </div>
  );
}
