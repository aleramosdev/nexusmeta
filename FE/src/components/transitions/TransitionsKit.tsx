import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

function readCssMs(varName: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  if (!raw) return fallback;
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return raw.endsWith('s') && !raw.endsWith('ms') ? parsed * 1000 : parsed;
}

function readCssValue(varName: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(varName).trim() || fallback;
}

/**
 * 02. Number Pop-In — cada dígito entra de --digit-distance com blur + stagger nos 2 últimos dígitos.
 */
export function NumberPopIn({
  value,
  className,
}: {
  value: string | number;
  className?: string;
}) {
  const str = String(value);
  const groupRef = useRef<HTMLSpanElement | null>(null);
  const [animating, setAnimating] = useState(true);

  useLayoutEffect(() => {
    const el = groupRef.current;
    if (!el) return;
    setAnimating(false);
    void el.offsetHeight; // garante reflow entre trocas de número
    const raf = requestAnimationFrame(() => setAnimating(true));
    return () => cancelAnimationFrame(raf);
  }, [str]);

  const chars = str.split('');

  return (
    <span ref={groupRef} className={cn('t-digit-group', animating && 'is-animating', className)}>
      {chars.map((ch, idx) => {
        const stagger = idx === chars.length - 2 ? '1' : idx === chars.length - 1 ? '2' : undefined;
        return (
          <span key={`${idx}-${ch}`} className="t-digit" data-stagger={stagger}>
            {ch}
          </span>
        );
      })}
    </span>
  );
}

/**
 * 03. Notification Badge — desliza e pulsa de forma independente sem mover o gatilho.
 */
export function NotificationBadge({
  open,
  children,
  floating = false,
  className,
}: {
  open: boolean;
  children: React.ReactNode;
  floating?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('t-badge', floating && 't-badge-floating', className)} data-open={open ? 'true' : 'false'}>
      <span className="t-badge-dot">{children}</span>
    </span>
  );
}

/**
 * 04. Text States Swap — saída para cima com blur e entrada por baixo com reflow.
 */
export function TextStatesSwap({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const elRef = useRef<HTMLSpanElement | null>(null);
  const [displayed, setDisplayed] = useState(text);

  useEffect(() => {
    if (text === displayed) return;
    const el = elRef.current;
    if (!el) {
      setDisplayed(text);
      return;
    }

    const dur = readCssMs('--text-swap-dur', 200);
    el.classList.add('is-exit');

    const t = window.setTimeout(() => {
      setDisplayed(text);
      el.classList.remove('is-exit');
      el.classList.add('is-enter-start');
      void el.offsetHeight;
      el.classList.remove('is-enter-start');
    }, dur);

    return () => window.clearTimeout(t);
  }, [text, displayed]);

  return (
    <span ref={elRef} className={cn('t-text-swap', className)}>
      {displayed}
    </span>
  );
}

/**
 * 09. Icon Swap — cross-fade com blur e scale entre 2 ícones empilhados no mesmo slot.
 */
export function IconSwap({
  active = 'a',
  iconA,
  iconB,
  className,
}: {
  active: 'a' | 'b';
  iconA: React.ReactNode;
  iconB: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('t-icon-swap', className)} data-state={active}>
      <span className="t-icon" data-icon="a">
        {iconA}
      </span>
      <span className="t-icon" data-icon="b">
        {iconB}
      </span>
    </span>
  );
}

/**
 * 10. Success Check — traça o SVG via path.getTotalLength() com fade, rotação e Y-bob.
 */
export function SuccessCheck({
  active = true,
  size = 18,
  className,
}: {
  active?: boolean;
  size?: number;
  className?: string;
}) {
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const pathRef = useRef<SVGPathElement | null>(null);

  useLayoutEffect(() => {
    const path = pathRef.current;
    const wrap = wrapRef.current;
    if (!path || !wrap) return;
    try {
      const len = Math.ceil(path.getTotalLength() + 1);
      wrap.style.setProperty('--check-path-len', String(len));
    } catch {}
  }, []);

  return (
    <span
      ref={wrapRef}
      className={cn('t-success-check', className)}
      data-state={active ? 'in' : 'out'}
      aria-hidden="true"
    >
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <path
          ref={pathRef}
          d="M5 12.5L9.5 17L19 7.5"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

/**
 * 11. Avatar / Chip Group Hover — levanta item focado e vizinhos com atenuação + retorno elástico.
 */
export function HoverAvatarGroup({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);

  const applyShifts = (activeIdx: number | null, phase: 'in' | 'out') => {
    const root = rootRef.current;
    if (!root) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const items = Array.from(root.querySelectorAll<HTMLElement>('.t-avatar'));
    const lift = readCssMs('--avatar-lift', -4);
    const falloff = parseFloat(readCssValue('--avatar-falloff', '0.45')) || 0.45;
    const scale = parseFloat(readCssValue('--avatar-scale', '1.05')) || 1.05;
    const tf =
      phase === 'out'
        ? readCssValue('--avatar-ease-out', 'cubic-bezier(0.34, 3.85, 0.64, 1)')
        : readCssValue('--avatar-ease-in', 'cubic-bezier(0.22, 1, 0.36, 1)');

    items.forEach((el, i) => {
      el.style.transitionTimingFunction = tf;
      if (activeIdx === null) {
        el.style.setProperty('--shift', '0px');
        el.style.setProperty('--scale-active', '1');
        return;
      }
      const dist = Math.abs(i - activeIdx);
      el.style.setProperty('--shift', `${(lift * Math.pow(falloff, dist)).toFixed(3)}px`);
      el.style.setProperty('--scale-active', i === activeIdx ? String(scale) : '1');
    });
  };

  return (
    <div
      ref={rootRef}
      className={cn('t-avatar-group', className)}
      onMouseLeave={() => applyShifts(null, 'out')}
      onMouseOver={(e) => {
        const root = rootRef.current;
        if (!root) return;
        const target = (e.target as HTMLElement | null)?.closest('.t-avatar') as HTMLElement | null;
        if (!target || !root.contains(target)) return;
        const items = Array.from(root.querySelectorAll<HTMLElement>('.t-avatar'));
        const idx = items.indexOf(target);
        if (idx >= 0) applyShifts(idx, 'in');
      }}
    >
      {children}
    </div>
  );
}

/**
 * 12. Error State Shake — sacudida multi-segmento com reflow em erros de validação.
 */
export function ErrorShakeBox({
  shakeKey,
  hasError,
  children,
  className,
}: {
  shakeKey: number;
  hasError: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hasError || shakeKey === 0) return;
    const el = boxRef.current;
    if (!el) return;
    el.classList.remove('is-shaking');
    void el.offsetWidth;
    el.classList.add('is-shaking');
  }, [shakeKey, hasError]);

  return (
    <div className={cn('t-input-wrap', hasError && 'is-error')}>
      <div ref={boxRef} className={cn('t-input', hasError && 'is-error', className)}>
        {children}
      </div>
    </div>
  );
}
