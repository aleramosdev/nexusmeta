import net from 'node:net';

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /^localhost\.localdomain$/i,
  /\.localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i,
  /^instance-data$/i,
];

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('::ffff:')) {
    const mappedV4 = lower.slice(7);
    if (net.isIPv4(mappedV4)) return isPrivateIpv4(mappedV4);
  }
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
  return false;
}

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    if (parsed.username || parsed.password) return false;

    const hostname = parsed.hostname.replace(/^\[|\]$/g, '').trim();
    if (!hostname) return false;

    if (PRIVATE_HOSTNAME_PATTERNS.some((re) => re.test(hostname))) {
      return false;
    }

    const ipType = net.isIP(hostname);
    if (ipType === 4) return !isPrivateIpv4(hostname);
    if (ipType === 6) return !isPrivateIpv6(hostname);

    return true;
  } catch {
    return false;
  }
}

export function sanitizeRedirectOrigin(
  rawOrigin: unknown,
  fallbackOrigin: string,
  allowedOrigins: string[] = []
): string {
  let fallbackClean = fallbackOrigin;
  let fallbackUrl: URL | null = null;
  try {
    fallbackUrl = new URL(fallbackOrigin);
    fallbackClean = fallbackUrl.origin;
  } catch {
    return fallbackOrigin;
  }

  const candidate = typeof rawOrigin === 'string' ? rawOrigin.trim() : '';
  if (!candidate) return fallbackClean;

  try {
    const parsed = new URL(candidate);
    if (!['http:', 'https:'].includes(parsed.protocol)) return fallbackClean;

    if (parsed.origin === fallbackUrl.origin) return parsed.origin;
    if (allowedOrigins.includes(parsed.origin)) return parsed.origin;

    // Permite dev local apenas quando o fallback configurado tambem e local
    const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1';
    if (isLocalHost(fallbackUrl.hostname) && isLocalHost(parsed.hostname)) {
      return parsed.origin;
    }

    return fallbackClean;
  } catch {
    return fallbackClean;
  }
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeRegexPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 180) return false;
  // Bloqueia quantificadores aninhados classicos que causam ReDoS
  if (/(\([^)]*[+*][^)]*\))[+*{]/.test(pattern)) return false;
  if (/([+*?])\s*\1/.test(pattern)) return false;
  try {
    new RegExp(pattern, 'i');
    return true;
  } catch {
    return false;
  }
}
