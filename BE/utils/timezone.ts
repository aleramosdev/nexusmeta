export interface TimezoneOption {
  value: string;
  label: string;
  region: 'brasil' | 'internacional';
}

export const BRAZIL_AND_GLOBAL_TIMEZONES: TimezoneOption[] = [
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

export const DEFAULT_BRAZIL_TIMEZONE = 'America/Sao_Paulo';

export function isValidTimezone(tz: string | null | undefined): boolean {
  const clean = String(tz || '').trim();
  if (!clean) return false;
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: clean });
    return true;
  } catch {
    return false;
  }
}

export function resolveEffectiveTimezone(
  groupTimezone?: string | null,
  tenantDefaultTimezone?: string | null
): string {
  if (groupTimezone && isValidTimezone(groupTimezone)) return String(groupTimezone).trim();
  if (tenantDefaultTimezone && isValidTimezone(tenantDefaultTimezone)) return String(tenantDefaultTimezone).trim();
  return DEFAULT_BRAZIL_TIMEZONE;
}

export function formatNowInTimezone(
  tz?: string | null,
  date = new Date()
): {
  timezone: string;
  timeHHMM: string;
  timeFull: string;
  dateBR: string;
  weekdayName: string;
  monthName: string;
  hour: number;
  greetingPeriod: 'Bom dia' | 'Boa tarde' | 'Boa noite';
} {
  const effectiveTz = isValidTimezone(tz) ? String(tz).trim() : DEFAULT_BRAZIL_TIMEZONE;
  try {
    const timeHHMM = date.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: effectiveTz,
    });
    const timeFull = date.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
      timeZone: effectiveTz,
    });
    const dateBR = date.toLocaleDateString('pt-BR', { timeZone: effectiveTz });
    const weekdayName = date.toLocaleDateString('pt-BR', { weekday: 'long', timeZone: effectiveTz });
    const monthName = date.toLocaleDateString('pt-BR', { month: 'long', timeZone: effectiveTz });
    const hour = parseInt(timeHHMM.split(':')[0] || '12', 10) || 0;
    const greetingPeriod = hour >= 5 && hour < 12 ? 'Bom dia' : hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite';
    return {
      timezone: effectiveTz,
      timeHHMM: timeHHMM.startsWith('24:') ? `00:${timeHHMM.slice(3)}` : timeHHMM,
      timeFull,
      dateBR,
      weekdayName,
      monthName,
      hour: hour === 24 ? 0 : hour,
      greetingPeriod,
    };
  } catch {
    return {
      timezone: DEFAULT_BRAZIL_TIMEZONE,
      timeHHMM: '12:00',
      timeFull: '12:00:00',
      dateBR: date.toLocaleDateString('pt-BR'),
      weekdayName: 'hoje',
      monthName: 'mês atual',
      hour: 12,
      greetingPeriod: 'Bom dia',
    };
  }
}
