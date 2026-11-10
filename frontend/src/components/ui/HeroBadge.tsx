import React from 'react';

export interface HeroChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  children?: React.ReactNode;
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'primary' | 'neutral' | 'purple';
  size?: 'sm' | 'md';
  icon?: React.ComponentType<{ className?: string }>;
  className?: string;
}

export const HeroChip: React.FC<HeroChipProps> = ({
  children,
  variant = 'neutral',
  size = 'md',
  icon: Icon,
  className = '',
  ...props
}) => {
  const variantStyles = {
    primary:
      'bg-[var(--accent)]/15 text-[var(--accent)] border-[var(--accent)]/30 font-semibold',
    purple:
      'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30 font-semibold',
    success:
      'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/25 font-semibold',
    warning:
      'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25 font-semibold',
    danger:
      'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/25 font-semibold',
    info:
      'bg-cyan-500/12 text-cyan-800 dark:text-cyan-300 border-cyan-500/25 font-semibold',
    neutral:
      'bg-black/[0.04] dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 border-black/[0.06] dark:border-white/[0.08] font-medium',
  }[variant];

  const sizeStyles = {
    sm: 'px-2 py-0.5 text-[10px] rounded-full',
    md: 'px-2.5 py-1 text-xs rounded-full',
  }[size];

  const iconSizeClass = size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5';

  return (
    <span
      className={`inline-flex items-center gap-1.5 border leading-none transition-colors select-none ${variantStyles} ${sizeStyles} ${className}`}
      {...props}
    >
      {Icon && <Icon className={`${iconSizeClass} shrink-0`} />}
      {children}
    </span>
  );
};

export interface HeroBadgeProps extends HeroChipProps {}

export const HeroBadge: React.FC<HeroBadgeProps> = ({
  children,
  variant = 'primary',
  size = 'sm',
  className = '',
  ...props
}) => {
  return (
    <HeroChip variant={variant} size={size} className={className} {...props}>
      {children}
    </HeroChip>
  );
};
