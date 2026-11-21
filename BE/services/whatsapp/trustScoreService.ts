import { reportsRepository } from '../../repositories/reportsRepository.js';
import type { GroupConfig } from '../../types/index.js';

const SHORTENER_HOSTS = [
  'bit.ly',
  'tinyurl.com',
  'cutt.ly',
  't.ly',
  'rb.gy',
  'is.gd',
  'shorturl.at',
  'rebrand.ly',
  'encurtador.com.br',
];

const SCAM_PATTERNS: Array<{ re: RegExp; reason: string; severity: 'medium' | 'high' }> = [
  {
    re: /\b(urubu\s+do\s+pix|pix\s+multiplicado|envie\s+r?\$?\s*\d+\s+e\s+receba\s+r?\$?\s*\d+|dobre\s+seu\s+pix)\b/i,
    reason: 'Padrão clássico de golpe financeiro (multiplicação de PIX)',
    severity: 'high',
  },
  {
    re: /\b(clonar\s+whatsapp|venda\s+de\s+cc|cart[aã]o\s+clonado|nota\s+falsa|c[eé]dula\s+falsa|lot[eé]rica\s+hackeada)\b/i,
    reason: 'Oferta suspeita de fraude / atividade ilícita',
    severity: 'high',
  },
  {
    re: /\b(ganhe\s+r?\$?\s*\d{3,}\s+por\s+dia\s+clicando|saque\s+imediato\s+no\s+link|airdrop\s+exclusivo\s+conecte\s+sua\s+wallet)\b/i,
    reason: 'Padrão de phishing / promessa enganosa com link',
    severity: 'high',
  },
  {
    re: /\b(seu\s+whatsapp\s+ser[aá]\s+suspenso|confirme\s+seu\s+c[oó]digo\s+de\s+6\s+d[ií]gitos|suporte\s+oficial\s+pede\s+c[oó]digo)\b/i,
    reason: 'Tentativa de engenharia social / roubo de conta',
    severity: 'high',
  },
];

const URL_REGEX = /https?:\/\/([^\s/]+)/gi;

export interface ScamAnalysisResult {
  flagged: boolean;
  reason?: string;
  severity?: 'medium' | 'high';
  trustScore: number;
}

class TrustScoreService {
  public async getTrustScore(tenantId: string, groupJid: string, memberJid: string): Promise<number> {
    return await reportsRepository.getMemberTrustScore(tenantId, groupJid, memberJid);
  }

  public getTrustBadge(score: number): { emoji: string; label: string } {
    if (score >= 85) return { emoji: '🌟', label: 'Veterano Confiável' };
    if (score >= 65) return { emoji: '🟢', label: 'Confiável' };
    if (score >= 45) return { emoji: '🟡', label: 'Neutro / Em Observação' };
    return { emoji: '🔴', label: 'Risco Elevado' };
  }

  public async recordCleanInteraction(tenantId: string, groupJid: string, memberJid: string): Promise<void> {
    // Crescimento leve e probabilístico para não sobrecarregar SQL a cada mensagem
    if (Math.random() < 0.12) {
      await reportsRepository.adjustMemberTrustScore(tenantId, groupJid, memberJid, 1);
    }
  }

  public async penalizeMember(
    tenantId: string,
    groupJid: string,
    memberJid: string,
    points: number
  ): Promise<number> {
    return await reportsRepository.adjustMemberTrustScore(tenantId, groupJid, memberJid, -Math.abs(points));
  }

  public async analyzeMessageForScam(params: {
    tenantId: string;
    groupJid: string;
    memberJid: string;
    text: string;
    config: GroupConfig;
    isAdmin: boolean;
  }): Promise<ScamAnalysisResult> {
    if (params.isAdmin || !params.config.antiScam?.enabled) {
      return { flagged: false, trustScore: 100 };
    }

    const trustScore = await this.getTrustScore(params.tenantId, params.groupJid, params.memberJid);
    const cleanText = String(params.text || '').trim();
    if (!cleanText) return { flagged: false, trustScore };

    // 1. Padrões conhecidos de golpe (0 tokens)
    for (const pat of SCAM_PATTERNS) {
      if (pat.re.test(cleanText)) {
        const nextScore = await this.penalizeMember(params.tenantId, params.groupJid, params.memberJid, 30);
        return { flagged: true, reason: pat.reason, severity: pat.severity, trustScore: nextScore };
      }
    }

    // 2. Links encurtados suspeitos ou link enviado por conta com Trust Score baixo
    const urls = Array.from(cleanText.matchAll(URL_REGEX)).map((m) => String(m[1] || '').toLowerCase());
    if (urls.length > 0) {
      if (params.config.antiScam.blockShorteners) {
        const hitShortener = urls.find((host) =>
          SHORTENER_HOSTS.some((sh) => host === sh || host.endsWith(`.${sh}`))
        );
        if (hitShortener) {
          const nextScore = await this.penalizeMember(params.tenantId, params.groupJid, params.memberJid, 20);
          return {
            flagged: true,
            reason: `Link encurtado camuflado bloqueado (${hitShortener})`,
            severity: 'medium',
            trustScore: nextScore,
          };
        }
      }

      const minScore = Number(params.config.antiScam.minTrustScoreForLinks ?? 45);
      if (trustScore < minScore) {
        return {
          flagged: true,
          reason: `Conta com Trust Score baixo (${trustScore}/${minScore}) enviando link externo`,
          severity: 'medium',
          trustScore,
        };
      }
    }

    return { flagged: false, trustScore };
  }
}

export const trustScoreService = new TrustScoreService();
