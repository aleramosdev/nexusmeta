import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';

export function GradientText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span className={cn('text-[var(--foreground)] font-bold tracking-tight', className)}>
      {text}
    </span>
  );
}

export function ShimmeringText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return <span className={cn('text-[var(--foreground)] font-semibold', className)}>{text}</span>;
}

export function TypingText({
  text,
  className,
}: {
  text: string;
  speed?: number;
  className?: string;
}) {
  return <span className={cn('text-[var(--muted)]', className)}>{text}</span>;
}

export function CountingNumber({
  number,
  prefix = '',
  suffix = '',
  decimals = 0,
  className,
}: {
  number: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const from = val;
    const to = Number.isFinite(number) ? number : 0;
    const duration = 420;
    let raf = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(from + (to - from) * eased);
      if (progress < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [number]);

  const formatted =
    decimals > 0 ? val.toFixed(decimals).replace('.', ',') : Math.round(val).toString();

  return (
    <span className={cn('tabular-nums tracking-tight', className)}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function SlidingNumber({
  number,
  className,
}: {
  number: number | string;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex overflow-hidden tabular-nums', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={String(number)}
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -8, opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          {number}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
