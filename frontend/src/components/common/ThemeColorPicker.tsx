import React, { useState } from 'react';
import { useTheme, COLOR_ACCENTS } from '../../context/ThemeContext';
import { Sun, Moon, Laptop, Palette, Check } from 'lucide-react';

interface ThemeColorPickerProps {
  compact?: boolean;
}

export const ThemeColorPicker: React.FC<ThemeColorPickerProps> = ({ compact = false }) => {
  const { theme, setTheme, colorAccent, setColorAccent } = useTheme();
  const [isOpen, setIsOpen] = useState(false);

  const activeAccent = COLOR_ACCENTS.find((c) => c.id === colorAccent) || COLOR_ACCENTS[0];

  return (
    <div className="flex items-center gap-1.5 sm:gap-2">
      {/* Seletor de Modo Claro / Escuro / Sistema no estilo Segmented Control macOS */}
      <div
        role="group"
        aria-label="Aparência do Sistema"
        className="flex items-center rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.06] p-0.5"
      >
        <button
          type="button"
          onClick={() => setTheme('light')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 cursor-pointer ${
            theme === 'light'
              ? 'bg-white text-amber-600 shadow-[0_1px_2px_rgba(0,0,0,0.1)] border border-black/[0.04]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
          title="Modo Claro"
          aria-label="Ativar Modo Claro"
        >
          <Sun className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setTheme('dark')}
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 cursor-pointer ${
            theme === 'dark'
              ? 'bg-[#1e222d] text-cyan-300 shadow-[0_1px_3px_rgba(0,0,0,0.3)] border border-white/[0.08]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
          title="Modo Escuro"
          aria-label="Ativar Modo Escuro"
        >
          <Moon className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setTheme('system')}
          className={`hidden sm:flex h-7 w-7 items-center justify-center rounded-lg transition-all duration-150 cursor-pointer ${
            theme === 'system'
              ? 'bg-white dark:bg-[#1e222d] text-[var(--accent)] shadow-[0_1px_2px_rgba(0,0,0,0.1)] border border-black/[0.04] dark:border-white/[0.08]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
          }`}
          title="Automático (Seguir Sistema)"
          aria-label="Seguir Tema do Sistema"
        >
          <Laptop className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Popover / Seletor de Paleta de Destaque Apple */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="flex h-7 sm:h-8 items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-black/[0.03] dark:bg-white/[0.06] hover:bg-black/[0.06] dark:hover:bg-white/[0.1] text-xs font-medium transition-all cursor-pointer"
          title="Cor de Destaque"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
        >
          <span
            className="h-2.5 w-2.5 sm:h-3 sm:w-3 rounded-full border border-black/10 dark:border-white/20 shadow-xs shrink-0"
            style={{ backgroundColor: activeAccent.hex }}
          />
          {!compact && (
            <span className="text-[11px] text-slate-700 dark:text-slate-300 hidden md:inline">
              {activeAccent.name.split(' ')[0]}
            </span>
          )}
          <Palette className="h-3 w-3 text-slate-400 shrink-0" />
        </button>

        {isOpen && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />
            <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-2xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#161820] p-3 shadow-xl backdrop-blur-2xl animate-in fade-in zoom-in-95 duration-150 text-slate-900 dark:text-slate-100">
              <div className="flex items-center justify-between pb-2 border-b border-black/[0.06] dark:border-white/[0.08]">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Palette className="h-3.5 w-3.5 text-slate-400" />
                  <span>Cor de Destaque</span>
                </span>
                <span className="text-[10px] text-slate-400 font-mono">6 cores</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-2">
                {COLOR_ACCENTS.map((accent) => {
                  const isSelected = accent.id === colorAccent;
                  return (
                    <button
                      key={accent.id}
                      type="button"
                      onClick={() => {
                        setColorAccent(accent.id);
                        setIsOpen(false);
                      }}
                      className={`flex items-center gap-2 p-2 rounded-xl text-left text-xs transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent)]/15 font-semibold text-slate-900 dark:text-white'
                          : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full shrink-0 shadow-xs flex items-center justify-center text-white text-[9px]"
                        style={{ backgroundColor: accent.hex }}
                      >
                        {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                      </span>
                      <span className="truncate text-[11px]">{accent.name.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
