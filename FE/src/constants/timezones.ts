export interface TimezoneOption {
  value: string;
  label: string;
  region?: 'brasil' | 'internacional';
}

export const NIGHT_TIMEZONE_OPTIONS: TimezoneOption[] = [
  { value: 'America/Sao_Paulo', label: 'Brasília / São Paulo / Sul / Sudeste (UTC-3)', region: 'brasil' },
  { value: 'America/Fortaleza', label: 'Fortaleza / Nordeste (UTC-3)', region: 'brasil' },
  { value: 'America/Bahia', label: 'Salvador / Bahia (UTC-3)', region: 'brasil' },
  { value: 'America/Recife', label: 'Recife / Pernambuco (UTC-3)', region: 'brasil' },
  { value: 'America/Belem', label: 'Belém / Pará / Amapá (UTC-3)', region: 'brasil' },
  { value: 'America/Maceio', label: 'Maceió / Alagoas / Sergipe (UTC-3)', region: 'brasil' },
  { value: 'America/Manaus', label: 'Manaus / Amazonas / Roraima (UTC-4)', region: 'brasil' },
  { value: 'America/Cuiaba', label: 'Cuiabá / Mato Grosso (UTC-4)', region: 'brasil' },
  { value: 'America/Campo_Grande', label: 'Campo Grande / Mato Grosso do Sul (UTC-4)', region: 'brasil' },
  { value: 'America/Porto_Velho', label: 'Porto Velho / Rondônia (UTC-4)', region: 'brasil' },
  { value: 'America/Boa_Vista', label: 'Boa Vista / Roraima (UTC-4)', region: 'brasil' },
  { value: 'America/Rio_Branco', label: 'Rio Branco / Acre (UTC-5)', region: 'brasil' },
  { value: 'America/Noronha', label: 'Fernando de Noronha (UTC-2)', region: 'brasil' },
  { value: 'Europe/Lisbon', label: 'Lisboa / Portugal', region: 'internacional' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires / Argentina (UTC-3)', region: 'internacional' },
  { value: 'America/New_York', label: 'Nova York / US Eastern', region: 'internacional' },
  { value: 'Europe/London', label: 'Londres / Reino Unido', region: 'internacional' },
  { value: 'Europe/Madrid', label: 'Madri / Europa Central', region: 'internacional' },
  { value: 'Asia/Tokyo', label: 'Tóquio / Japão (UTC+9)', region: 'internacional' },
  { value: 'UTC', label: 'UTC Global (GMT+0)', region: 'internacional' },
];

export function formatLiveClockInTimezone(tz = 'America/Sao_Paulo'): string {
  try {
    return new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: tz || 'America/Sao_Paulo',
    });
  } catch {
    return new Date().toLocaleTimeString('pt-BR');
  }
}
