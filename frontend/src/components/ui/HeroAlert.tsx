import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

export interface HeroAlertProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  title?: string;
  variant?: 'info' | 'success' | 'warning' | 'danger';
  className?: string;
}

export const HeroAlert: React.FC<HeroAlertProps> = ({
  children,
  title,
  variant = 'info',
  className = '',
  ...props
}) => {
  const icon = {
    info: <Info className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-400 mt-0.5" />,
    success: <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" />,
    warning: <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />,
    danger: <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />,
  }[variant];

  const variantStyles = {
    info: 'bg-cyan-500/[0.08] border-cyan-500/20 text-cyan-950 dark:text-cyan-100',
    success: 'bg-emerald-500/[0.08] border-emerald-500/20 text-emerald-950 dark:text-emerald-100',
    warning: 'bg-amber-500/[0.08] border-amber-500/20 text-amber-950 dark:text-amber-100',
    danger: 'bg-rose-500/[0.08] border-rose-500/20 text-rose-950 dark:text-rose-100',
  }[variant];

  return (
    <div
      className={`rounded-xl border p-3.5 flex items-start gap-3 text-xs leading-relaxed transition-all ${variantStyles} ${className}`}
      role="alert"
      {...props}
    >
      {icon}
      <div className="flex-1 space-y-0.5">
        {title && <h5 className="font-semibold text-xs tracking-tight">{title}</h5>}
        <div className="opacity-90 text-[11px] sm:text-xs leading-normal">
          {children}
        </div>
      </div>
    </div>
  );
};
