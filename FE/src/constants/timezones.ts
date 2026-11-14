export interface TimezoneOption {
  value: string;
  label: string;
}

export const NIGHT_TIMEZONE_OPTIONS: TimezoneOption[] = [
  { value: 'America/Sao_Paulo', label: 'Brasília / São Paulo / Sul / Sudeste (UTC-3)' },
  { value: 'America/Fortaleza', label: 'Fortaleza / Nordeste (UTC-3)' },
  { value: 'America/Belem', label: 'Belém / Pará / Amapá (UTC-3)' },
  { value: 'America/Manaus', label: 'Manaus / Amazonas / Roraima (UTC-4)' },
  { value: 'America/Cuiaba', label: 'Cuiabá / Mato Grosso / MS (UTC-4)' },
  { value: 'America/Porto_Velho', label: 'Porto Velho / Rondônia (UTC-4)' },
  { value: 'America/Rio_Branco', label: 'Rio Branco / Acre (UTC-5)' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (UTC-2)' },
  { value: 'Europe/Lisbon', label: 'Lisboa / Portugal' },
  { value: 'America/New_York', label: 'Nova York / US Eastern' },
  { value: 'Europe/London', label: 'Londres / Reino Unido' },
  { value: 'UTC', label: 'UTC Global (GMT+0)' },
];
