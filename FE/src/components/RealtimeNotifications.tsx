import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/context/AuthContext';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { NotificationBadge } from '@/components/transitions/TransitionsKit';
import { SPRING_SNAPPY } from '@/components/motion/MotionPrimitives';
import type { AppTab, AuditLogEntry, DeepNavigationTarget } from '@/types';

const STORAGE_TOASTS_KEY = 'nexuswa_rt_toasts_enabled';
const STORAGE_SOUND_KEY = 'nexuswa_rt_sound_enabled';
const STORAGE_PUSH_KEY = 'nexuswa_rt_push_enabled';

type FilterBucket = 'all' | 'moderation' | 'security' | 'library' | 'groups' | 'ai';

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
  barColor: string;
  bucket: Exclude<FilterBucket, 'all'>;
  targetTab: AppTab;
} {
  const action = String(entry.actionTaken || '').toLowerCase();
  const cat = String(entry.category || '').toLowerCase();

  if (action.includes('pdf') || action.includes('study') || action.includes('estudo')) {
    return {
      badge: action.includes('pdf') ? 'PDF ENVIADO' : 'ESTUDO & DEBATE',
      icon: 'book',
      accentText: 'text-emerald-400',
      accentBg: 'bg-emerald-500/12',
      accentBorder: 'border-emerald-500/35',
      barColor: 'bg-emerald-400',
      bucket: 'library',
      targetTab: 'library_studies',
    };
  }
  if (action.includes('delete') || action.includes('apag') || action.includes('muted_message')) {
    return {
      badge: 'MENSAGEM APAGADA',
      icon: 'trash',
      accentText: 'text-amber-400',
      accentBg: 'bg-amber-500/12',
      accentBorder: 'border-amber-500/35',
      barColor: 'bg-amber-400',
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
      barColor: 'bg-rose-400',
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
      barColor: 'bg-violet-400',
      bucket: 'security',
      targetTab: 'logs',
    };
  }
  if (cat === 'moderation' || cat === 'presentation') {
    const isWarn = entry.severity === 'warn' || entry.severity === 'error';
    return {
      badge: cat === 'presentation' ? 'APRESENTAÇÃO' : 'MODERAÇÃO',
      icon: 'shieldSecurity',
      accentText: isWarn ? 'text-rose-400' : 'text-emerald-400',
      accentBg: isWarn ? 'bg-rose-500/12' : 'bg-emerald-500/12',
      accentBorder: isWarn ? 'border-rose-500/35' : 'border-emerald-500/35',
      barColor: isWarn ? 'bg-rose-400' : 'bg-emerald-400',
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
      barColor: 'bg-rose-400',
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
      barColor: 'bg-cyan-400',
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
      barColor: 'bg-sky-400',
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
    barColor: entry.severity === 'error' ? 'bg-rose-400' : 'bg-emerald-400',
    bucket: 'groups',
    targetTab: 'logs',
  };
}

export function NotificationBellButton({
  onSelectTab,
}: {
  onSelectTab: (tab: AppTab, target?: DeepNavigationTarget) => void;
}) {
  const { realtimeLogs, unreadNotificationCount, markAllNotificationsRead, clearRealtimeLogs, sseStatus } = useAuth();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<FilterBucket>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastsEnabled, setToastsEnabled] = useState(() => readBoolPref(STORAGE_TOASTS_KEY, true));
  const [soundEnabled, setSoundEnabled] = useState(() => readBoolPref(STORAGE_SOUND_KEY, false));
  const [pushEnabled, setPushEnabled] = useState(() => readBoolPref(STORAGE_PUSH_KEY, false));
  const [panelPos, setPanelPos] = useState<{ top: number; left: number; width: number }>({
    top: 64,
    left: 16,
    width: 416,
  });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const computePanelPosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const margin = 12;
    const panelW = Math.min(420, vw - margin * 2);
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) {
      setPanelPos({ top: 64, left: Math.max(margin, vw - panelW - margin), width: panelW });
      return;
    }
    const desiredLeft = rect.right - panelW;
    const clampedLeft = Math.max(margin, Math.min(desiredLeft, vw - panelW - margin));
    const top = Math.min(window.innerHeight - 160, Math.max(58, rect.bottom + 10));
    setPanelPos({ top, left: clampedLeft, width: panelW });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    computePanelPosition();
    window.addEventListener('resize', computePanelPosition);
    window.addEventListener('scroll', computePanelPosition, true);
    return () => {
      window.removeEventListener('resize', computePanelPosition);
      window.removeEventListener('scroll', computePanelPosition, true);
    };
  }, [open, computePanelPosition]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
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

  const toggleBrowserPush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (!pushEnabled) {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
      }
      const allowed = perm === 'granted';
      setPushEnabled(allowed);
      try {
        localStorage.setItem(STORAGE_PUSH_KEY, String(allowed));
        window.dispatchEvent(new CustomEvent('nexuswa:rt-prefs-changed'));
      } catch {}
      return;
    }
    setPushEnabled(false);
    try {
      localStorage.setItem(STORAGE_PUSH_KEY, 'false');
      window.dispatchEvent(new CustomEvent('nexuswa:rt-prefs-changed'));
    } catch {}
  };

  const bucketCounts = useMemo(() => {
    const counts: Record<FilterBucket, number> = {
      all: realtimeLogs.length,
      moderation: 0,
      security: 0,
      library: 0,
      groups: 0,
      ai: 0,
    };
    for (const entry of realtimeLogs.slice(0, 120)) {
      const b = getNotificationMeta(entry).bucket;
      counts[b] += 1;
    }
    return counts;
  }, [realtimeLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = realtimeLogs.slice(0, 120).filter((entry) => {
      if (filter !== 'all' && getNotificationMeta(entry).bucket !== filter) return false;
      if (!q) return true;
      const blob = `${entry.title || ''} ${entry.groupName || ''} ${entry.actorName || ''} ${entry.targetName || ''}`.toLowerCase();
      return blob.includes(q);
    });
    return list.slice(0, 45);
  }, [realtimeLogs, filter, searchQuery]);

  const handleToggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (next && unreadNotificationCount > 0) {
      markAllNotificationsRead();
    }
  };

  const sseLabel =
    sseStatus === 'connected' ? 'Ao vivo' : sseStatus === 'reconnecting' ? 'Reconectando' : 'Offline';
  const sseDot =
    sseStatus === 'connected'
      ? 'bg-emerald-400 animate-pulse'
      : sseStatus === 'reconnecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-rose-400';
  const ssePill =
    sseStatus === 'connected'
      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-400'
      : sseStatus === 'reconnecting'
        ? 'bg-amber-500/12 border-amber-500/35 text-amber-400'
        : 'bg-rose-500/12 border-rose-500/35 text-rose-400';

  return (
    <>
      <motion.button
        ref={buttonRef}
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        transition={SPRING_SNAPPY}
        onClick={handleToggleOpen}
        aria-label={
          unreadNotificationCount > 0
            ? `Notificações em tempo real (${unreadNotificationCount} novas)`
            : 'Notificações em tempo real'
        }
        aria-expanded={open}
        title="Central de Notificações ao Vivo (ações do bot, PDFs, moderação e alertas)"
        className={`relative inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-[10px] border text-xs font-semibold cursor-pointer transition-colors ${
          open || unreadNotificationCount > 0
            ? 'bg-[var(--accent)]/12 border-[var(--accent)]/40 text-[var(--accent)]'
            : 'bg-[var(--surface-secondary)] border-[var(--border)] hover:border-[var(--accent)]/40 text-[var(--foreground)]'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${sseDot}`} aria-hidden="true" />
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
      </motion.button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panelRef}
                role="dialog"
                aria-label="Central de Notificações em Tempo Real"
                initial={{ opacity: 0, y: -10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={SPRING_SNAPPY}
                style={{
                  position: 'fixed',
                  top: panelPos.top,
                  left: panelPos.left,
                  width: panelPos.width,
                }}
                className="z-[80] max-h-[min(80dvh,640px)] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_24px_64px_rgba(0,0,0,0.45)] overflow-hidden"
              >
                {/* Header */}
                <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 bg-[var(--surface-secondary)]/75">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[var(--foreground)] truncate">
                        Notificações ao Vivo
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${ssePill}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${sseDot}`} />
                        {sseLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">
                      Moderação, PDFs, IA, segurança e eventos em tempo real
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={toggleToasts}
                      title={toastsEnabled ? 'Desativar pop-ups flutuantes' : 'Ativar pop-ups flutuantes'}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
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
                      title={soundEnabled ? 'Silenciar alerta sonoro' : 'Ativar alerta sonoro'}
                      className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                        soundEnabled
                          ? 'bg-sky-500/12 border-sky-500/35 text-sky-400'
                          : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                      }`}
                    >
                      <AnimatedIconsax name={soundEnabled ? 'volumeHigh' : 'volumeSlash'} size={13} />
                    </button>
                    {typeof window !== 'undefined' && 'Notification' in window && (
                      <button
                        type="button"
                        onClick={() => void toggleBrowserPush()}
                        title={
                          pushEnabled
                            ? 'Notificações do navegador ativas (clique para desativar)'
                            : 'Ativar notificações do navegador quando a aba estiver em segundo plano'
                        }
                        className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                          pushEnabled
                            ? 'bg-violet-500/12 border-violet-500/35 text-violet-400'
                            : 'bg-[var(--surface)] border-[var(--border)] text-[var(--muted)]'
                        }`}
                      >
                        <AnimatedIconsax name="notification" size={13} variant={pushEnabled ? 'Bulk' : 'Linear'} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Search + Category Pills */}
                <div className="px-3 py-2.5 border-b border-[var(--border)] space-y-2 bg-[var(--surface)]">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]">
                      <AnimatedIconsax name="search" size={13} />
                    </span>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filtrar por grupo, ação ou membro..."
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] text-xs text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--accent)]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Limpar busca"
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                      >
                        <AnimatedIconsax name="close" size={12} />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    {(
                      [
                        { id: 'all', label: 'Todas' },
                        { id: 'moderation', label: 'Moderação' },
                        { id: 'security', label: 'Segurança' },
                        { id: 'library', label: 'PDFs' },
                        { id: 'groups', label: 'Grupos' },
                        { id: 'ai', label: 'IA' },
                      ] as Array<{ id: FilterBucket; label: string }>
                    ).map((tab) => {
                      const active = filter === tab.id;
                      const cnt = bucketCounts[tab.id];
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setFilter(tab.id)}
                          className={`relative px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1 ${
                            active
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                              : 'text-[var(--muted)] hover:bg-[var(--surface-secondary)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <span>{tab.label}</span>
                          {cnt > 0 && (
                            <span
                              className={`text-[9px] px-1 rounded-full font-bold ${
                                active ? 'bg-black/20 text-current' : 'bg-[var(--surface-secondary)] text-[var(--muted)]'
                              }`}
                            >
                              {cnt > 99 ? '99+' : cnt}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Feed */}
                <div className="flex-1 overflow-y-auto divide-y divide-[var(--border)]/60">
                  {filteredLogs.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2">
                      <div className="w-10 h-10 mx-auto rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)]">
                        <AnimatedIconsax name="notification" size={18} />
                      </div>
                      <div className="text-xs font-semibold text-[var(--foreground)]">
                        Nenhuma notificação encontrada
                      </div>
                      <p className="text-[11px] text-[var(--muted)] max-w-xs mx-auto">
                        Assim que o bot executar um comando, enviar um PDF, moderar ou registrar um alerta, ele aparecerá aqui ao vivo.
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
                                {entry.groupName && who ? ' · ' : ''}
                                {who ? who : ''}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Footer */}
                <div className="px-3.5 py-2.5 border-t border-[var(--border)] bg-[var(--surface-secondary)]/60 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        markAllNotificationsRead();
                        setOpen(false);
                      }}
                      className="text-[11px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      Marcar lidas
                    </button>
                    {realtimeLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={clearRealtimeLogs}
                        className="text-[11px] font-medium text-rose-400/80 hover:text-rose-400 cursor-pointer"
                      >
                        Limpar lista
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onSelectTab('logs');
                    }}
                    className="text-[11px] font-bold text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <span>Logs Completos</span>
                    <AnimatedIconsax name="arrowRight" size={12} />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

interface ActiveToast {
  toastId: string;
  entry: AuditLogEntry;
  ttlMs: number;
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
  const [pushEnabled, setPushEnabled] = useState(() => readBoolPref(STORAGE_PUSH_KEY, false));
  const lastSeqRef = useRef<number>(0);
  const timersRef = useRef<Map<string, number>>(new Map());

  const dismissToast = useCallback((toastId: string) => {
    const existing = timersRef.current.get(toastId);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(toastId);
    }
    setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
  }, []);

  const scheduleDismiss = useCallback(
    (toastId: string, ttlMs: number) => {
      const existing = timersRef.current.get(toastId);
      if (existing !== undefined) window.clearTimeout(existing);
      const timer = window.setTimeout(() => {
        timersRef.current.delete(toastId);
        setToasts((prev) => prev.filter((t) => t.toastId !== toastId));
      }, ttlMs);
      timersRef.current.set(toastId, timer);
    },
    []
  );

  const pauseToastTimer = useCallback((toastId: string) => {
    const existing = timersRef.current.get(toastId);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(toastId);
    }
  }, []);

  useEffect(() => {
    const syncPrefs = () => {
      setToastsEnabled(readBoolPref(STORAGE_TOASTS_KEY, true));
      setSoundEnabled(readBoolPref(STORAGE_SOUND_KEY, false));
      setPushEnabled(readBoolPref(STORAGE_PUSH_KEY, false));
    };
    window.addEventListener('nexuswa:rt-prefs-changed', syncPrefs);
    window.addEventListener('storage', syncPrefs);
    return () => {
      window.removeEventListener('nexuswa:rt-prefs-changed', syncPrefs);
      window.removeEventListener('storage', syncPrefs);
    };
  }, []);

  // Limpa todos os timers apenas ao desmontar o componente (NUNCA ao chegar novo toast!)
  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) {
        window.clearTimeout(timer);
      }
      timersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!latestNotificationEvent || latestNotificationEvent.seq <= lastSeqRef.current) return;
    lastSeqRef.current = latestNotificationEvent.seq;
    const entry = latestNotificationEvent.entry;

    if (
      pushEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted' &&
      document.hidden
    ) {
      try {
        const meta = getNotificationMeta(entry);
        new Notification(`NexusWA · ${meta.badge}`, {
          body: `${entry.title}${entry.groupName ? ` (${entry.groupName})` : ''}`,
          icon: '/nexuswa-logo.png',
        });
      } catch {}
    }

    if (!toastsEnabled) return;

    const toastId = `${entry.id}:${latestNotificationEvent.seq}`;
    const ttlMs = entry.severity === 'error' || entry.severity === 'warn' ? 8500 : 5800;

    setToasts((prev) => {
      const next = [{ toastId, entry, ttlMs }, ...prev];
      const overflow = next.slice(4);
      for (const dropped of overflow) {
        const t = timersRef.current.get(dropped.toastId);
        if (t !== undefined) {
          window.clearTimeout(t);
          timersRef.current.delete(dropped.toastId);
        }
      }
      return next.slice(0, 4);
    });

    if (soundEnabled) {
      playSubtleChime(entry.severity);
    }

    scheduleDismiss(toastId, ttlMs);
  }, [latestNotificationEvent, toastsEnabled, soundEnabled, pushEnabled, scheduleDismiss]);

  if (toasts.length === 0 || typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-live="polite"
      className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-[75] flex flex-col gap-2.5 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map(({ toastId, entry, ttlMs }) => {
          const meta = getNotificationMeta(entry);
          const who = entry.targetName || entry.actorName;
          return (
            <motion.div
              key={toastId}
              layout
              initial={{ opacity: 0, x: 36, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 28, scale: 0.94 }}
              transition={SPRING_SNAPPY}
              onMouseEnter={() => pauseToastTimer(toastId)}
              onMouseLeave={() => scheduleDismiss(toastId, 2800)}
              className={`pointer-events-auto relative overflow-hidden rounded-2xl bg-[var(--surface)]/95 backdrop-blur-xl border shadow-[0_14px_38px_rgba(0,0,0,0.35)] p-3 flex items-start gap-2.5 ${meta.accentBorder}`}
            >
              <div
                className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${meta.accentBg} ${meta.accentBorder} ${meta.accentText}`}
              >
                <AnimatedIconsax name={meta.icon} size={16} variant="Bulk" />
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissToast(toastId);
                  onSelectTab(meta.targetTab);
                }}
                className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span className={`text-[10px] font-bold uppercase tracking-wide ${meta.accentText}`}>
                    {meta.badge}
                  </span>
                  <span className="text-[10px] text-[var(--muted)]">· ao vivo</span>
                </div>
                <div className="text-xs font-semibold text-[var(--foreground)] line-clamp-2 leading-snug">
                  {entry.title}
                </div>
                {(entry.groupName || who) && (
                  <div className="text-[11px] text-[var(--muted)] truncate">
                    {entry.groupName ? `Grupo: ${entry.groupName}` : ''}
                    {entry.groupName && who ? ' · ' : ''}
                    {who ? who : ''}
                  </div>
                )}
              </button>
              <button
                type="button"
                aria-label="Fechar notificação"
                onClick={() => dismissToast(toastId)}
                className="p-1 rounded-lg text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)] cursor-pointer shrink-0"
              >
                <AnimatedIconsax name="close" size={14} />
              </button>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: ttlMs / 1000, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`absolute bottom-0 left-0 right-0 h-[2.5px] opacity-75 ${meta.barColor}`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
}
