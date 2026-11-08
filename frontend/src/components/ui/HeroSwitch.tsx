import React from 'react';

export interface HeroSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  label?: string;
  description?: string;
  className?: string;
}

export const HeroSwitch: React.FC<HeroSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  size = 'md',
  label,
  description,
  className = '',
}) => {
  const switchSizes = {
    sm: { track: 'w-9 h-5', thumb: 'w-3.5 h-3.5', translate: 'translate-x-4' },
    md: { track: 'w-11 h-6', thumb: 'w-4.5 h-4.5', translate: 'translate-x-5' },
  }[size];

  return (
    <label
      className={`inline-flex items-center gap-3 select-none ${
        disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <div className="relative inline-flex items-center">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => !disabled && onChange(e.target.checked)}
          className="sr-only peer"
        />
        <div
          className={`${switchSizes.track} rounded-full transition-colors duration-250 ease-in-out ${
            checked
              ? 'bg-[var(--accent)] shadow-inner'
              : 'bg-black/15 dark:bg-white/15'
          } peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--accent)]/50 peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-[#14161d]`}
        >
          <div
            className={`absolute top-0.5 left-0.5 ${switchSizes.thumb} rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.25)] transition-transform duration-250 ease-in-out ${
              checked ? switchSizes.translate : 'translate-x-0'
            }`}
          />
        </div>
      </div>

      {(label || description) && (
        <div className="flex flex-col text-left">
          {label && (
            <span className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 leading-tight">
              {label}
            </span>
          )}
          {description && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal mt-0.5">
              {description}
            </span>
          )}
        </div>
      )}
    </label>
  );
};
