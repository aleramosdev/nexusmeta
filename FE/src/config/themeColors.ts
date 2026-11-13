export type AccentColorId =
  | 'emerald'
  | 'blue'
  | 'indigo'
  | 'violet'
  | 'fuchsia'
  | 'rose'
  | 'red'
  | 'orange'
  | 'amber'
  | 'cyan'
  | 'lime';

export interface AccentPaletteOption {
  id: AccentColorId;
  name: string;
  swatchHex: string;
  isDefault?: boolean;
}

export const ACCENT_PALETTES: AccentPaletteOption[] = [
  { id: 'emerald', name: 'Esmeralda (Padrão)', swatchHex: '#10b981', isDefault: true },
  { id: 'blue', name: 'Azul Safira', swatchHex: '#3b82f6' },
  { id: 'indigo', name: 'Índigo Real', swatchHex: '#6366f1' },
  { id: 'violet', name: 'Roxo Ametista', swatchHex: '#8b5cf6' },
  { id: 'fuchsia', name: 'Fúcsia Neon', swatchHex: '#d946ef' },
  { id: 'rose', name: 'Rosa Rubi', swatchHex: '#f43f5e' },
  { id: 'red', name: 'Vermelho Carmesim', swatchHex: '#ef4444' },
  { id: 'orange', name: 'Laranja Solar', swatchHex: '#f97316' },
  { id: 'amber', name: 'Dourado Âmbar', swatchHex: '#f59e0b' },
  { id: 'cyan', name: 'Ciano Elétrico', swatchHex: '#06b6d4' },
  { id: 'lime', name: 'Lima Vibrante', swatchHex: '#84cc16' },
];

export const VALID_ACCENT_IDS = new Set<string>(ACCENT_PALETTES.map((p) => p.id));
