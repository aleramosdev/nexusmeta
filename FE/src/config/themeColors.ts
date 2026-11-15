export type AccentColorId =
  | 'emerald'
  | 'teal'
  | 'cyan'
  | 'sky'
  | 'blue'
  | 'slate'
  | 'lime'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'red';

export interface AccentPaletteOption {
  id: AccentColorId;
  name: string;
  swatchHex: string;
  isDefault?: boolean;
}

export const ACCENT_PALETTES: AccentPaletteOption[] = [
  { id: 'emerald', name: 'Esmeralda (Padrão)', swatchHex: '#10b981', isDefault: true },
  { id: 'teal', name: 'Turquesa Oceano', swatchHex: '#14b8a6' },
  { id: 'cyan', name: 'Ciano Elétrico', swatchHex: '#06b6d4' },
  { id: 'sky', name: 'Azul Celeste', swatchHex: '#0ea5e9' },
  { id: 'blue', name: 'Azul Safira', swatchHex: '#3b82f6' },
  { id: 'slate', name: 'Grafite Técnico', swatchHex: '#64748b' },
  { id: 'lime', name: 'Lima Vibrante', swatchHex: '#84cc16' },
  { id: 'amber', name: 'Dourado Âmbar', swatchHex: '#f59e0b' },
  { id: 'orange', name: 'Laranja Solar', swatchHex: '#f97316' },
  { id: 'rose', name: 'Rosa Rubi', swatchHex: '#f43f5e' },
  { id: 'red', name: 'Vermelho Carmesim', swatchHex: '#ef4444' },
];

export const VALID_ACCENT_IDS = new Set<string>(ACCENT_PALETTES.map((p) => p.id));
