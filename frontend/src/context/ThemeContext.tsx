import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ColorAccent = 'emerald' | 'cyan' | 'indigo' | 'violet' | 'amber' | 'rose';

export interface ColorAccentOption {
  id: ColorAccent;
  name: string;
  hex: string;
  className: string;
}

export const COLOR_ACCENTS: ColorAccentOption[] = [
  { id: 'emerald', name: 'Esmeralda Anti-Ban', hex: '#10b981', className: 'bg-emerald-500 text-white' },
  { id: 'cyan', name: 'Ciano Seguranca', hex: '#06b6d4', className: 'bg-cyan-500 text-white' },
  { id: 'indigo', name: 'Indigo Corporativo', hex: '#6366f1', className: 'bg-indigo-500 text-white' },
  { id: 'violet', name: 'Violeta Inteligencia', hex: '#8b5cf6', className: 'bg-violet-500 text-white' },
  { id: 'amber', name: 'Ambar Ouro', hex: '#f59e0b', className: 'bg-amber-500 text-white' },
  { id: 'rose', name: 'Rosa Rubi', hex: '#f43f5e', className: 'bg-rose-500 text-white' },
];

interface ThemeContextType {
  theme: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  setTheme: (theme: ThemeMode) => void;
  colorAccent: ColorAccent;
  setColorAccent: (accent: ColorAccent) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  theme: 'system',
  resolvedTheme: 'dark',
  setTheme: () => {},
  colorAccent: 'emerald',
  setColorAccent: () => {},
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    return (localStorage.getItem('wa_theme_mode') as ThemeMode) || 'dark';
  });

  const [colorAccent, setColorAccentState] = useState<ColorAccent>(() => {
    return (localStorage.getItem('wa_color_accent') as ColorAccent) || 'emerald';
  });

  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    mediaQuery.addEventListener('change', handler);
    return () => mediaQuery.removeEventListener('change', handler);
  }, []);

  const resolvedTheme = theme === 'system' ? (systemIsDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
      root.setAttribute('data-theme', 'dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.setAttribute('data-theme', 'light');
      root.style.colorScheme = 'light';
    }
    root.setAttribute('data-accent', colorAccent);
  }, [resolvedTheme, colorAccent]);

  const setTheme = (newTheme: ThemeMode) => {
    setThemeState(newTheme);
    localStorage.setItem('wa_theme_mode', newTheme);
  };

  const setColorAccent = (newAccent: ColorAccent) => {
    setColorAccentState(newAccent);
    localStorage.setItem('wa_color_accent', newAccent);
  };

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, colorAccent, setColorAccent }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
