import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@heroui/react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { ACCENT_PALETTES, type AccentColorId } from '@/config/themeColors';
import type { ThemeToggleOrigin } from '@/context/AuthContext';
import { AnimatedIconsax, type IconsaxName } from '@/components/icons/AnimatedIconsax';
import { HoverAvatarGroup, IconSwap, TextStatesSwap } from '@/components/transitions/TransitionsKit';

interface RippleButtonProps {
  variant?: 'primary' | 'secondary' | 'violet' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  children: React.ReactNode;
  onClick?: (e?: any) => void;
  onPress?: (e?: any) => void;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  form?: string;
  title?: string;
}

const OUTER_LAYOUT_RE =
  /^(?:(?:sm|md|lg|xl|2xl):)?(?:w-|min-w-|max-w-|flex-1$|flex-auto$|flex-none$|flex-initial$|grow|shrink|basis-|col-span-|row-span-|self-|justify-self-|order-|m-|mx-|my-|mt-|mb-|ml-|mr-|hidden$)/;

function splitButtonLayoutClasses(className?: string): {
  wrapperClasses: string;
  innerClasses: string;
  stretchInner: boolean;
} {
  if (!className) return { wrapperClasses: '', innerClasses: '', stretchInner: false };
  const outer: string[] = [];
  const inner: string[] = [];
  let stretchInner = false;
  for (const token of className.split(/\s+/).filter(Boolean)) {
    if (OUTER_LAYOUT_RE.test(token)) {
      outer.push(token);
      if (/(?:^|:)(?:w-full|flex-1|flex-auto|grow|col-span-)/.test(token)) {
        stretchInner = true;
      }
    } else {
      inner.push(token);
    }
  }
  return {
    wrapperClasses: outer.join(' '),
    innerClasses: inner.join(' '),
    stretchInner,
  };
}

export function RippleButton({
  variant = 'primary',
  size = 'sm',
  className,
  children,
  onClick,
  onPress,
  disabled,
  type = 'button',
  form,
  title,
}: RippleButtonProps) {
  const heroVariant =
    variant === 'primary'
      ? 'primary'
      : variant === 'danger'
      ? 'danger-soft'
      : variant === 'ghost'
      ? 'ghost'
      : variant === 'violet'
      ? 'primary'
      : 'secondary';

  const { wrapperClasses, innerClasses, stretchInner } = splitButtonLayoutClasses(className);

  return (
    <motion.span
      whileHover={disabled ? undefined : { y: -1, scale: 1.012 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 460, damping: 28 }}
      className={cn('inline-flex', wrapperClasses)}
    >
      <Button
        type={type}
        form={form}
        size={size}
        variant={heroVariant}
        isDisabled={disabled}
        onPress={(e) => {
          onClick?.(e);
          onPress?.(e);
        }}
        aria-label={title}
        className={cn(
          'font-semibold rounded-[10px] transition-colors',
          stretchInner && 'w-full',
          variant === 'secondary' &&
            'bg-[var(--surface-secondary)] hover:bg-[var(--surface-tertiary)] text-[var(--foreground)] border border-[var(--border)]',
          variant === 'violet' &&
            'bg-[var(--foreground)] text-[var(--background)] hover:opacity-90',
          innerClasses
        )}
      >
        {children}
      </Button>
    </motion.span>
  );
}

export function LiquidButton({
  className,
  children,
  onClick,
  onPress,
  disabled,
  type = 'button',
}: {
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
  onPress?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
}) {
  const { wrapperClasses, innerClasses, stretchInner } = splitButtonLayoutClasses(className);

  return (
    <motion.span
      whileHover={disabled ? undefined : { y: -1, scale: 1.012 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 460, damping: 28 }}
      className={cn('inline-flex', wrapperClasses)}
    >
      <Button
        type={type}
        size="sm"
        variant="outline"
        isDisabled={disabled}
        onPress={() => {
          onClick?.();
          onPress?.();
        }}
        className={cn(
          'font-semibold rounded-[10px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-secondary)] text-[var(--foreground)] transition-colors',
          stretchInner && 'w-full',
          innerClasses
        )}
      >
        {children}
      </Button>
    </motion.span>
  );
}

export function FlipButton({
  front,
  back,
  onClick,
  className,
}: {
  front: React.ReactNode;
  back: React.ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const [hovered, setHovered] = useState(false);

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      onPress={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={cn(
        'rounded-[10px] border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--foreground)] text-xs font-medium',
        className
      )}
    >
      {hovered ? <span className="text-[var(--accent)] flex items-center gap-1.5">{back}</span> : front}
    </Button>
  );
}

export function CopyButton({
  content,
  text,
  label,
  className,
}: {
  content?: string;
  text?: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    const value = content ?? text ?? '';
    navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      onPress={handleCopy}
      className={cn(
        'm-btn rounded-[10px] border border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--foreground)] text-xs font-medium',
        copied && 'text-[var(--accent)] border-[var(--accent)]/40',
        className
      )}
    >
      <IconSwap
        active={copied ? 'b' : 'a'}
        iconA={<AnimatedIconsax name="copy" size={15} />}
        iconB={<AnimatedIconsax name="copySuccess" size={15} className="text-[var(--accent)]" />}
      />
      <TextStatesSwap text={copied ? 'Copiado' : label || 'Copiar'} />
    </Button>
  );
}

export function IconButton({
  icon,
  title,
  onClick,
  tone = 'default',
  className,
}: {
  icon: IconsaxName;
  title?: string;
  onClick?: () => void;
  tone?: 'default' | 'emerald' | 'cyan' | 'amber' | 'rose';
  className?: string;
}) {
  const toneClass: Record<string, string> = {
    default: 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-secondary)]',
    emerald: 'text-emerald-500 hover:bg-emerald-500/10',
    cyan: 'text-sky-500 hover:bg-sky-500/10',
    amber: 'text-amber-500 hover:bg-amber-500/10',
    rose: 'text-rose-500 hover:bg-rose-500/10',
  };

  return (
    <Button
      type="button"
      isIconOnly
      size="sm"
      variant="ghost"
      aria-label={title || icon}
      onPress={onClick}
      className={cn('rounded-[10px] transition-colors', toneClass[tone], className)}
    >
      <AnimatedIconsax name={icon} size={16} preset="pop" />
    </Button>
  );
}

export function ThemeTogglerButton({
  darkMode,
  onToggle,
}: {
  darkMode: boolean;
  onToggle: (origin?: ThemeToggleOrigin) => void;
}) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  const handlePress = () => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      onToggle({
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      });
    } else {
      onToggle();
    }
  };

  return (
    <span ref={wrapRef} className="inline-flex">
      <Button
        type="button"
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label={darkMode ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
        onPress={handlePress}
        className="m-btn h-9 w-9 min-w-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-secondary)] text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        <IconSwap
          active={darkMode ? 'a' : 'b'}
          iconA={<AnimatedIconsax name="sun" size={16} />}
          iconB={<AnimatedIconsax name="moon" size={16} />}
        />
      </Button>
    </span>
  );
}

export function AccentColorSelector({
  accentColor,
  onSelect,
}: {
  accentColor: AccentColorId;
  onSelect: (color: AccentColorId) => void;
}) {
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const current = ACCENT_PALETTES.find((p) => p.id === accentColor) || ACCENT_PALETTES[0];

  const closeDropdown = () => {
    if (phase !== 'open') return;
    const rawDur =
      typeof window !== 'undefined'
        ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dropdown-close-dur'))
        : 150;
    const closeMs = Number.isFinite(rawDur) ? rawDur : 150;
    setPhase('closing');
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setPhase('closed');
      closeTimerRef.current = null;
    }, closeMs);
  };

  const toggleDropdown = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (phase === 'open') closeDropdown();
    else setPhase('open');
  };

  useEffect(() => {
    if (phase !== 'open') return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeDropdown();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDropdown();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [phase]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label="Trocar cor do tema"
        aria-expanded={phase === 'open'}
        onPress={toggleDropdown}
        className="m-btn h-9 px-3 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-secondary)] text-[var(--foreground)] text-xs font-medium inline-flex items-center gap-2"
      >
        <span
          className="w-3.5 h-3.5 rounded-full border border-white/40 shadow-xs shrink-0"
          style={{ backgroundColor: current.swatchHex }}
        />
        <span className="hidden md:inline max-w-[110px] truncate">{current.name.split(' ')[0]}</span>
        <AnimatedIconsax
          name="arrowDown"
          size={12}
          className={cn(
            'text-[var(--muted)] transition-transform duration-150',
            phase === 'open' && 'rotate-180'
          )}
        />
      </Button>

      <div
        data-origin="top-right"
        className={cn(
          't-dropdown absolute right-0 mt-2 w-72 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-xl p-3.5 z-50',
          phase === 'open' && 'is-open',
          phase === 'closing' && 'is-closing'
        )}
      >
        <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[var(--separator)]">
          <div className="flex items-center gap-2">
            <AnimatedIconsax name="magic" size={15} className="text-[var(--accent)]" />
            <span className="text-xs font-bold text-[var(--foreground)]">
              Cor do Tema (Sistema & Botões)
            </span>
          </div>
          <span className="text-[10px] font-semibold text-[var(--muted)]">
            {ACCENT_PALETTES.length} opções
          </span>
        </div>

        <HoverAvatarGroup className="grid grid-cols-2 gap-1.5">
          {ACCENT_PALETTES.map((palette) => {
            const active = palette.id === accentColor;
            return (
              <button
                key={palette.id}
                type="button"
                onClick={() => {
                  onSelect(palette.id);
                  closeDropdown();
                }}
                className={cn(
                  't-avatar flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer',
                  active
                    ? 'border-[var(--accent)] bg-[var(--surface-secondary)] text-[var(--foreground)] shadow-xs'
                    : 'border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-secondary)]/70 text-[var(--muted)] hover:text-[var(--foreground)]'
                )}
              >
                <span
                  className="w-4 h-4 rounded-full shrink-0 border border-black/15 dark:border-white/25 flex items-center justify-center"
                  style={{ backgroundColor: palette.swatchHex }}
                >
                  {active && (
                    <span className="w-1.5 h-1.5 rounded-full bg-white shadow-xs" />
                  )}
                </span>
                <span className="text-[11px] font-medium truncate flex-1">
                  {palette.name}
                </span>
              </button>
            );
          })}
        </HoverAvatarGroup>

        <p className="text-[10px] text-[var(--muted)] mt-2.5 pt-2 border-t border-[var(--separator)] leading-relaxed">
          Altera instantaneamente botões principais, abas ativas, badges e realces verdes em todo o painel e no login.
        </p>
      </div>
    </div>
  );
}
