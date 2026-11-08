import React from 'react';

export interface SegmentOption<T extends string = string> {
  id: T;
  label: string;
  count?: number | string;
  icon?: React.ElementType;
}

export interface HeroSegmentedControlProps<T extends string = string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (val: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function HeroSegmentedControl<T extends string = string>({
  options,
  value,
  onChange,
  size = 'md',
  className = '',
}: HeroSegmentedControlProps<T>) {
  const sizeStyles = {
    sm: 'p-0.5 text-xs rounded-lg gap-0.5',
    md: 'p-1 text-xs sm:text-sm rounded-xl gap-1',
  }[size];

  const itemSizeStyles = {
    sm: 'px-2.5 py-1 rounded-md text-[11px]',
    md: 'px-3 py-1.5 rounded-lg text-xs font-medium',
  }[size];

  return (
    <div
      role="tablist"
      className={`inline-flex items-center bg-black/[0.04] dark:bg-white/[0.06] border border-black/[0.06] dark:border-white/[0.08] select-none ${sizeStyles} ${className}`}
    >
      {options.map((opt) => {
        const isSelected = opt.id === value;
        const Icon = opt.icon;

        return (
          <button
            key={opt.id}
            role="tab"
            aria-selected={isSelected}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${itemSizeStyles} ${
              isSelected
                ? 'bg-white dark:bg-[#1a1d26] text-slate-900 dark:text-slate-100 font-semibold shadow-[0_1px_3px_rgba(0,0,0,0.08)] border border-black/[0.04] dark:border-white/[0.08]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
            }`}
          >
            {Icon && <Icon className="h-3.5 w-3.5 shrink-0" />}
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  isSelected
                    ? 'bg-black/[0.06] dark:bg-white/[0.1] text-slate-800 dark:text-slate-200'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
