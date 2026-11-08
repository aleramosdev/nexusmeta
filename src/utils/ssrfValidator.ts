import { URL } from 'node:url';

// Lista de faixas de IP privadas e reservadas para prevencao estrita de SSRF
const PRIVATE_IP_RANGES = [
  /^127\./, // Loopback
  /^10\./, // Classe A privada
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./, // Classe B privada
  /^192\.168\./, // Classe C privada
  /^169\.254\./, // Link-local e AWS/GCP Metadata
  /^0\./, // Rede atual
  /^::1$/, // IPv6 loopback
  /^fc00:/i, // IPv6 Unique Local
  /^fe80:/i, // IPv6 Link-Local
];

const BLOCKED_HOSTNAMES = [
  'localhost',
  'metadata.google.internal',
  '169.254.169.254',
  'instance-data',
];

export interface SSRFValidationResult {
  isValid: boolean;
  reason?: string;
  sanitizedUrl?: string;
}

export function validateSafeUrl(rawUrl: string, allowHttp = true): SSRFValidationResult {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { isValid: false, reason: 'URL vazia ou formato invalido.' };
  }

  try {
    const parsed = new URL(rawUrl.trim());

    // Apenas protocolos HTTP e HTTPS sao permitidos
    if (parsed.protocol !== 'https:' && (!allowHttp || parsed.protocol !== 'http:')) {
      return {
        isValid: false,
        reason: `Protocolo "${parsed.protocol}" nao permitido. Apenas HTTP/HTTPS sao autorizados.`,
      };
    }

    const hostname = parsed.hostname.toLowerCase();

    // Bloqueia hostnames proibidos
    if (BLOCKED_HOSTNAMES.includes(hostname)) {
      return {
        isValid: false,
        reason: `Acesso ao host interno "${hostname}" bloqueado por protecao contra SSRF.`,
      };
    }

    // Bloqueia faixas de IP privadas
    for (const range of PRIVATE_IP_RANGES) {
      if (range.test(hostname)) {
        return {
          isValid: false,
          reason: `Acesso a endereco IP privado "${hostname}" bloqueado por protecao contra SSRF.`,
        };
      }
    }

    // Bloqueia credenciais na URL (ex: http://user:pass@host)
    if (parsed.username || parsed.password) {
      return {
        isValid: false,
        reason: 'Credenciais embutidas na URL nao sao permitidas.',
      };
    }

    return {
      isValid: true,
      sanitizedUrl: parsed.toString(),
    };
  } catch (err: any) {
    return {
      isValid: false,
      reason: `Formato de URL invalido: ${err.message}`,
    };
  }
}
