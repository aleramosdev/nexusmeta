import React from 'react';

export interface HeroCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children?: React.ReactNode;
  className?: string;
  variant?: 'default' | 'secondary' | 'tertiary' | 'transparent';
  hoverable?: boolean;
}

export const HeroCard: React.FC<HeroCardProps> = ({
  children,
  className = '',
  variant = 'default',
  hoverable = false,
  ...props
}) => {
  const variantStyles = {
    default: 'bg-white dark:bg-[#14161d] border-black/[0.07] dark:border-white/[0.08] shadow-[0_1px_3px_rgba(0,0,0,0.04),0_6px_18px_rgba(0,0,0,0.02)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.3)]',
    secondary: 'bg-[#fbfbfd] dark:bg-[#181b24] border-black/[0.06] dark:border-white/[0.06]',
    tertiary: 'bg-[#f2f2f7] dark:bg-[#101116] border-black/[0.05] dark:border-white/[0.05]',
    transparent: 'bg-transparent border-transparent shadow-none',
  }[variant];

  const hoverStyles = hoverable
    ? 'hover:border-black/[0.14] dark:hover:border-white/[0.18] hover:shadow-[0_4px_20px_rgba(0,0,0,0.08)] dark:hover:shadow-[0_6px_24px_rgba(0,0,0,0.45)] transition-all duration-200 cursor-pointer'
    : 'transition-colors duration-200';

  return (
    <div
      className={`rounded-2xl border ${variantStyles} ${hoverStyles} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export const HeroCardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <div className={`p-4 sm:p-5 pb-3 flex flex-col gap-1 ${className}`} {...props}>
      {children}
    </div>
  );
};

export const HeroCardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <h3 className={`text-sm sm:text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100 ${className}`} {...props}>
      {children}
    </h3>
  );
};

export const HeroCardDescription: React.FC<React.HTMLAttributes<HTMLParagraphElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <p className={`text-xs text-slate-500 dark:text-slate-400 leading-normal ${className}`} {...props}>
      {children}
    </p>
  );
};

export const HeroCardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <div className={`p-4 sm:p-5 pt-0 flex flex-col gap-2.5 ${className}`} {...props}>
      {children}
    </div>
  );
};

export const HeroCardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  children,
  className = '',
  ...props
}) => {
  return (
    <div
      className={`px-4 sm:px-5 py-3 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-xs ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
