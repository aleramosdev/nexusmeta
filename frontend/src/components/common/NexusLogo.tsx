import React from 'react';

interface NexusLogoProps {
  size?: number;
  showText?: boolean;
  className?: string;
  variant?: 'full' | 'compact' | 'icon-only';
}

export const NexusLogo: React.FC<NexusLogoProps> = ({
  size = 36,
  showText = true,
  className = '',
  variant = 'full',
}) => {
  return (
    <div className={`flex items-center gap-3 select-none ${className}`}>
      {/* Icon Hex-Nexus com Gradiente & Glow */}
      <div
        className="relative flex items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/20 via-[var(--accent)]/15 to-emerald-500/20 border border-[var(--accent)]/30 shadow-sm shrink-0 overflow-hidden"
        style={{ width: size, height: size }}
      >
        <svg
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-4/5 h-4/5 drop-shadow-[0_2px_8px_rgba(99,102,241,0.4)]"
        >
          {/* Defs para gradientes */}
          <defs>
            <linearGradient id="nexusGradient" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6366f1" />
              <stop offset="50%" stopColor="#8b5cf6" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
            <linearGradient id="nexusPulse" x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#6366f1" />
            </linearGradient>
          </defs>

          {/* Hexágono externo arredondado */}
          <path
            d="M24 4L40 13.24V31.76L24 41L8 31.76V13.24L24 4Z"
            stroke="url(#nexusGradient)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Nó central de inteligência artificial (Nexus) */}
          <circle cx="24" cy="22.5" r="5" fill="url(#nexusPulse)" />

          {/* Vínculos sinápticos Meta + WhatsApp + IA */}
          <path
            d="M17 18.5C17 18.5 20.5 15 24 15C27.5 15 31 18.5 31 18.5"
            stroke="url(#nexusGradient)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M16 26.5L24 22.5L32 26.5"
            stroke="url(#nexusGradient)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M24 27.5V35"
            stroke="url(#nexusGradient)"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Ponto satélite Meta v27 */}
          <circle cx="24" cy="35" r="2" fill="#10b981" />
        </svg>
      </div>

      {showText && variant !== 'icon-only' && (
        <div className="flex flex-col leading-tight min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="text-sm sm:text-base font-extrabold tracking-tight bg-gradient-to-r from-slate-900 via-indigo-900 to-slate-800 dark:from-white dark:via-indigo-200 dark:to-slate-100 bg-clip-text text-transparent truncate">
              NexusMeta
            </span>
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] sm:text-[10px] font-bold tracking-wide uppercase bg-gradient-to-r from-indigo-500 to-emerald-500 text-white shadow-xs shrink-0">
              AI v27
            </span>
          </div>
          {variant === 'full' && (
            <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tracking-tight line-clamp-1 hidden lg:block">
              Meta Graph v27.0 &bull; Grupos WhatsApp &bull; Conversão IA
            </p>
          )}
        </div>
      )}
    </div>
  );
};
