import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { NotificationBadge } from '@/components/transitions/TransitionsKit';
import type { AppTab, AuditLogEntry, DeepNavigationTarget } from '@/types';

const STORAGE_TOASTS_KEY = 'nexuswa_rt_toasts_enabled';
const STORAGE_SOUND_KEY = 'nexuswa_rt_sound_enabled';

type FilterBucket = 'all' | 'moderation' | 'security' | 'groups' | 'ai';

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === null) return fallback;
    return val === 'true';
  } catch {
    return fallback;
  }
}

function playSubtleChime(severity: AuditLogEntry['severity']): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = severity === 'error' || severity === 'warn' ? 660 : 880;
    gain.gain.setValueAtTime(0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.19);
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 300);
  } catch {}
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'agora';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'agora';
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function getNotificationMeta(entry: AuditLogEntry): {
  badge: string;
  icon: IconsaxName;
  accentText: string;
  accentBg: string;
  accentBorder: string;
  bucket: Exclude<FilterBucket, 'all'>;
  targetTab: AppTab;
} {
  const action = String(entry.actionTaken || '').toLowerCase();
  const cat = String(entry.category || '').toLowerCase();

  if (action.includes('delete') || action.includes('apag') || action.includes('muted_message')) {
    return {
      badge: 'MENSAGEM APAGADA',
      icon: 'trash',
      accentText: 'text-amber-400',
      accentBg: 'bg-amber-500/12',
      accentBorder: 'border-amber-500/35',
      bucket: 'moderation',
      targetTab: 'logs',
    };
  }
  if (action.includes('kick') || action.includes('ban') || action.includes('blacklist')) {
    return {
      badge: 'REMOÇÃO / BAN',
      icon: 'shieldCross',
      accentText: 'text-rose-400',
      accentBg: 'bg-rose-500/12',
      accentBorder: 'border-rose-500/35',
      bucket: 'moderation',
      targetTab: 'logs',
    };
  }
  if (action.includes('x9')) {
    return {
      badge: 'MODO X9',
      icon: 'eye',
      accentText: 'text-violet-400',
      accentBg: 'bg-violet-500/12',
      accentBorder: 'border-violet-500/35',
      bucket: 'security',
      targetTab: 'logs',
    };
  }
  if (cat === 'moderation' || cat === 'presentation') {
    return {
      badge: cat === 'presentation' ? 'APRESENTAÇÃO' : 'MODERAÇÃO',
      icon: 'shieldSecurity',
      accentText: entry.severity === 'warn' || entry.severity === 'error' ? 'text-rose-400' : 'text-emerald-400',
      accentBg: entry.severity === 'warn' || entry.severity === 'error' ? 'bg-rose-500/12' : 'bg-emerald-500/12',
      accentBorder: entry.severity === 'warn' || entry.severity === 'error' ? 'border-rose-500/35' : 'border-emerald-500/35',
      bucket: 'moderation',
      targetTab: cat === 'presentation' ? 'reviews' : 'logs',
    };
  }
  if (cat === 'security') {
    return {
      badge: 'SEGURANÇA',
      icon: 'warning',
      accentText: 'text-rose-400',
      accentBg: 'bg-rose-500/12',
      accentBorder: 'border-rose-500/35',
      bucket: 'security',
      targetTab: 'logs',
    };
  }
  if (cat === 'ai_decision') {
    return {
      badge: 'INTELIGÊNCIA IA',
      icon: 'cpuCharge',
      accentText: 'text-cyan-400',
      accentBg: 'bg-cyan-500/12',
      accentBorder: 'border-cyan-500/35',
      bucket: 'ai',
      targetTab: 'ai',
    };
  }
  if (cat === 'group_ops' || cat === 'group_schedule' || cat === 'command') {
    return {
      badge: cat === 'command' ? 'COMANDO' : 'OPERAÇÃO GRUPO',
      icon: cat === 'group_schedule' ? 'clock' : 'people',
      accentText: 'text-sky-400',
      accentBg: 'bg-sky-500/12',
      accentBorder: 'border-sky-500/35',
      bucket: 'groups',
      targetTab: 'groups',
    };
  }

  return {
    badge: entry.severity === 'error' ? 'ERRO' : entry.severity === 'warn' ? 'ALERTA' : 'ATIVIDADE',
    icon: entry.severity === 'error' ? 'danger' : 'flash',
    accentText: entry.severity === 'error' ? 'text-rose-400' : 'text-emerald-400',
    accentBg: entry.severity === 'error' ? 'bg-rose-500/12' : 'bg-emerald-500/12',
    accentBorder: entry.severity === 'error' ? 'border-rose-500/35' : 'border-emerald-500/35',
    bucket: 'groups',
    targetTab: 'logs',
  };
}

export function NotificationBellButton({
  onSelectTab,
}: {
  onSelectTab: (tab: AppTab, target?: DeepNavigationTarget) => void;
}) {
  const { realtimeLogs, unreadNotificationCount, markAllNotificationsRead } = useAuth();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterBucket>('all');
  const [toastsEnabled, setToastsEnabled] = useState(() => readBoolPref(STORAGE_TOASTS_KEY, true));
  const [soundEnabled, setSoundEnabled] = useState(() => readBoolPref(STORAGE_SOUND_KEY, false));
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const toggleToasts = () => {
    const next = !toastsEnabled;
    setToastsEnabled(next);
    try {
      localStorage.setItem(STORAGE_TOASTS_KEY, String(next));
      window.dispatchEvent(new CustomEvent('nexuswa:rt-prefs-changed'));
    } catch {}
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(STORAGE_SOUND_KEY, String(next));
      window.dispatchEvent(new CustomEvent('nexuswa:rt-prefs-changed'));
    } catch {}
    if (next) playSubtleChime('action');
  };

  const filteredLogs = useMemo(() => {
    const list = realtimeLogs.slice(0, 60);
    if (filter === 'all') return list.slice(0, 30);
    return list.filter((entry) => getNotificationMeta(entry).bucket === filter).slice(0, 30);
  }, [realtimeLogs, filter]);

  const handleToggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next && unreadNotificationCount > 0) {
      markAllNotificationsRead();
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          unreadNotificationCount > 0
            ? `Notificações em tempo real (${unreadNotificationCount} novas)`
            : 'Notificações em tempo real'
        }
        aria-expanded={open}
        title="Central de Notificações em Tempo Real (ações do bot, mensagens apagadas, moderação)"
        className={`m-btn relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-[10px] border text-xs font-semibold cursor-pointer ${
          open || unreadNotificationCount > 0
            ? 'bg-[var(--accent)]/12 border-[var(--accent)]/40 text-[var(--accent)]'
            : 'bg-[var(--surface-secondary)] border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--foreground)]'
        }`}
      >
        <AnimatedIconsax
          name="notification"
          size={16}
          variant={unreadNotificationCount > 0 || open ? 'Bulk' : 'Linear'}
          preset={unreadNotificationCount > 0 ? 'wiggle' : 'pop'}
        />
        {unreadNotificationCount > 0 && (
          <NotificationBadge open={unreadNotificationCount > 0}>
            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] leading-none">
              {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
            </span>
          </NotificationBadge>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Notificações em Tempo Real"
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="fixed sm:absolute right-3 sm:right-0 top-14 sm:top-11 z-50 w-[calc(100vw-1.5rem)] sm:w-[400px] max-h-[78vh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--surface-secondary)]/70">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <div className="truncate">
                  <div className="text-xs font-bold text-[var(--foreground)]">
                    Notificações em Tempo Real
                  </div>
                  <div className="text-[11px] text-[var(--muted)]">
                    Ações do bot, mensagens apagadas e alertas ao vivo
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleToasts}
                  title={toastsEnabled ? 'Desativar pop-ups ao vivo' : 'Ativar pop-ups ao vivo'}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border cursor-pointer ${
                    toastsEnabled
                      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  {toastsEnabled ? 'Pop-ups ON' : 'Pop-ups OFF'}
                </button>
                <button
                  type="button"
                  onClick={toggleSound}
                  title={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro discreto'}
                  className={`p-1.5 rounded-lg border cursor-pointer ${
                    soundEnabled
                      ? 'bg-sky-500/12 border-sky-500/35 text-sky-400'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                  }`}
                >
                  <AnimatedIconsax name={soundEnabled ? 'volumeHigh' : 'volumeSlash'} size={13} />
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'Todas' },
                    { id: 'moderation', label: 'Moderação' },
                    { id: 'security', label: 'Segurança' },
                    { id: 'groups', label: 'Grupos' },
                    { id: 'ai', label: 'IA' },
                  ] as Array<{ id: FilterBucket; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                      filter === tab.id
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[var(--muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Feed */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]/60">
              {filteredLogs.length === 0 ? (
                <div className="py-10 px-4 text-center space-y-1.5">
                  <div className="text-xs font-semibold text-[var(--foreground)]">
                    Nenhuma notificação nesta categoria ainda
                  </div>
                  <p className="text-[11px] text-[var(--muted)]">
                    Assim que o bot apagar uma mensagem, moderar um membro ou executar uma ação, ela aparecerá aqui instantaneamente.
                  </p>
                </div>
              ) : (
                filteredLogs.map((entry) => {
                  const meta = getNotificationMeta(entry);
                  const who = entry.targetName || entry.actorName;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onSelectTab(meta.targetTab);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-[var(--surface-secondary)]/80 transition-colors flex items-start gap-2.5 cursor-pointer"
                    >
                      <div
                        className={`mt-0.5 w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${meta.accentBg} ${meta.accentBorder} ${meta.accentText}`}
                      >
                        <AnimatedIconsax name={meta.icon} size={15} variant="Bulk" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-bold tracking-wide uppercase ${meta.accentText}`}
                          >
                            {meta.badge}
                          </span>
                          <span className="text-[10px] text-[var(--muted)] shrink-0">
                            {formatRelativeTime(entry.createdAt)}
                          </span>
                        </div>
                        <div className="text-xs font-medium text-[var(--foreground)] line-clamp-2 leading-snug">
                          {entry.title}
                        </div>
                        {(entry.groupName || who) && (
                          <div className="text-[11px] text-[var(--muted)] truncate">
                            {entry.groupName ? `Grupo: ${entry.groupName}` : ''}
                            {entry.groupName && who ? ' • ' : ''}
                            {who ? `Usuário: ${who}` : ''}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-3.5 py-2.5 border-t border-[var(--border)] bg-[var(--surface-secondary)]/50 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  markAllNotificationsRead();
                  setOpen(false);
                }}
                className="text-[11px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
              >
                Marcar todas como lidas
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSelectTab('logs');
                }}
                className="text-[11px] font-bold text-[var(--accent)] hover:underline cursor-pointer"
              >
                Abrir Logs Completos →
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface ActiveToast {
  toastId: string;
  entry: AuditLogEntry;
}

export function RealtimeToastStack({
  onSelectTab,
}: {
  onSelectTab: (tab: AppTab, target?: DeepNavigationTarget) => void;
}) {
  const { latestNotificationEvent } = useAuth();
  const [toasts, setToasts] = useState<ActiveToast[]>([]);
  const [toastsEnabled, setToastsEnabled] = useState(() => readBoolPref(STORAGE_TOASTS_KEY, true));
  const [soundEnabled, setSoundEnabled] = useState(() => readBoolPref(STORAGE_SOUND_KEY, false));
  const lastSeqRef = useRef<number>(0);

  useEffect(() => {
    const syncPrefs = () => {
      setToastsEnabled(readBoolPref(STORAGE_TOASTS_KEY, true));
      setSoundEnabled(readBoolPref(STORAGE_SOUND_KEY, false));
    };
    window.addEventListener('nexuswa:rt-prefs-changed', syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('nexuswa:rt-prefs-changed', syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  useEffect(() => {
    if (!latestNotificationEvent || latestNotificationEvent.seq <= lastSeqRef.current) return;
    lastSeqRef.current = latestNotificationEvent.seq;
    if (!toastsEnabled) return;

    const entry = latestNotificationEvent.entry;
    const toastId = `${entry.id}:${latestNotificationEvent.seq}`;
    setToasts((prev) => [{ toastId, entry }, ...prev].slice(0, 4));

    if (soundEnabled) {
      playSubtleChime(entry.severity);
    }

    const ttlMs = entry.severity === 'error' || entry.severity === 'warn' ? 8500 : 6000;
    const timer = window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
    }, ttlMs);
    return () => window.clearTimeout(timer);
  }, [latestNotificationEvent, toastsEnabled, soundEnabled]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-50 flex flex-col gap-2 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map(({ toastId, entry }) => {
          const meta = getNotificationMeta(entry);
          const who = entry.targetName || entry.actorName;
          return (
            <motion.div
              key={toastId}
              initial={{ opacity: 0, x: 28, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`pointer-events-auto rounded-2xl bg-[var(--surface)]/95 backdrop-blur-md border shadow-xl p-3 flex items-start gap-2.5 ${meta.accentBorder}`}
            >
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${meta.accentBg} ${meta.accentBorder} ${meta.accentText}`}
              >
                <AnimatedIconsax name={meta.icon} size={16} variant="Bulk" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
                  onSelectTab(meta.targetTab);
                }}
                className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] font-bold uppercase tracking-wide ${meta.accentText}`}>
                    {meta.badge}
                  </span>
                  <span className="text-[10px] text-[var(--muted)]">• ao vivo</span>
                </div>
                <div className="text-xs font-semibold text-[var(--foreground)] line-clamp-2 leading-snug">
                  {entry.title}
                </div>
                {(entry.groupName || who) && (
                  <div className="text-[11px] text-[var(--muted)] truncate">
                    {entry.groupName ? `Grupo: ${entry.groupName}` : ''}
                    {entry.groupName && who ? ' • ' : ''}
                    {who ? who : ''}
                  </div>
                )}
              </button>
              <button
                type="button"
                aria-label="Fechar notificação"
                onClick={() => setToasts((prev) => prev.filter((t) => t.toastId !== toastId))}
                className="p-1 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] cursor-pointer shrink-0"
              >
                <AnimatedIconsax name="close" size={14} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
