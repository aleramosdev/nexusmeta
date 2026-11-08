import React from 'react';

export interface HeroButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  loading?: boolean;
  isDisabled?: boolean;
  icon?: React.ElementType;
  className?: string;
}

export const HeroButton: React.FC<HeroButtonProps> = ({
  children,
  variant = 'secondary',
  size = 'md',
  isLoading = false,
  loading = false,
  isDisabled = false,
  disabled,
  icon: Icon,
  className = '',
  type = 'button',
  ...props
}) => {
  const isButtonDisabled = Boolean(disabled || isDisabled || isLoading || loading);

  const variantStyles = {
    primary:
      'bg-[var(--accent)] hover:brightness-105 active:scale-[0.98] text-[var(--accent-foreground)] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.08)] border-transparent',
    secondary:
      'bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] active:scale-[0.98] text-slate-800 dark:text-slate-100 font-medium border-black/[0.06] dark:border-white/[0.08]',
    outline:
      'bg-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.98] text-slate-700 dark:text-slate-200 font-medium border-black/[0.12] dark:border-white/[0.14]',
    ghost:
      'bg-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-[0.98] text-slate-600 dark:text-slate-300 font-medium border-transparent shadow-none',
    danger:
      'bg-[#ff3b30] hover:bg-[#e03126] active:scale-[0.98] text-white font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.12)] border-transparent',
  }[variant];

  const sizeStyles = {
    sm: 'h-7 px-2.5 text-xs rounded-lg gap-1.5',
    md: 'h-9 px-3.5 text-xs sm:text-sm rounded-xl gap-2',
    lg: 'h-11 px-5 text-sm sm:text-base rounded-xl gap-2.5',
  }[size];

  return (
    <button
      type={type}
      disabled={isButtonDisabled}
      className={`inline-flex items-center justify-center transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 border select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/50 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#14161d] ${variantStyles} ${sizeStyles} ${className}`}
      {...props}
    >
      {isLoading || loading ? (
        <span className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
          <span>Carregando...</span>
        </span>
      ) : (
        <>
          {Icon && <Icon className="h-4 w-4 shrink-0" />}
          {children}
        </>
      )}
    </button>
  );
};

export const HeroButtonGroup: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <div className={`inline-flex items-center gap-1.5 p-1 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] ${className}`} {...props}>
      {children}
    </div>
  );
};
