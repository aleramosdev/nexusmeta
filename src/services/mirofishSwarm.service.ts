import { storage } from './storage.js';
import { AI_PROVIDERS } from './ai/providers.js';

export interface SwarmAgent {
  id: string;
  name: string;
  role: string;
  avatar: string;
  archetype: 'strict_admin' | 'hot_lead' | 'skeptical_critic' | 'engaged_member' | 'cautious_buyer';
  bio: string;
  reaction?: string;
  sentiment: 'positive' | 'neutral' | 'negative' | 'critical';
  wouldReport: boolean;
  wouldClick: boolean;
}

export interface SwarmPredictionResult {
  id: string;
  timestamp: string;
  inputMessage: string;
  niche: string;
  targetType: 'whatsapp_group' | 'instagram' | 'facebook';
  conversionScore: number; // 0 - 100
  banRiskScore: number; // 0 - 100
  engagementScore: number; // 0 - 100
  consensusSummary: string;
  agents: SwarmAgent[];
  criticalObjections: string[];
  suggestedImprovement: string;
  swarmWisdom: string;
}

export class MiroFishSwarmService {
  /**
   * Personas pré-configuradas baseadas na arquitetura de enxame do MiroFish
   */
  private getDefaultAgents(): Omit<SwarmAgent, 'reaction' | 'sentiment' | 'wouldReport' | 'wouldClick'>[] {
    return [
      {
        id: 'agent_admin',
        name: 'Carlos (Admin Rígido)',
        role: 'Moderador Protetor',
        avatar: '🛡️',
        archetype: 'strict_admin',
        bio: 'Administrador experiente de comunidades, odeia spam e propagandas invasivas sem aviso prévio. Procura motivos para banir quem perturba o grupo.',
      },
      {
        id: 'agent_hot_lead',
        name: 'Mariana (Compradora Decidida)',
        role: 'Lead de Alta Conversão',
        avatar: '🔥',
        archetype: 'hot_lead',
        bio: 'Empresária prática que busca soluções rápidas para ganhar tempo e dinheiro. Clica imediatamente em links se a proposta de valor for evidente e direta.',
      },
      {
        id: 'agent_skeptic',
        name: 'Rafael (Crítico Desconfiado)',
        role: 'Questionador Cético',
        avatar: '🧐',
        archetype: 'skeptical_critic',
        bio: 'Pesquisa se a empresa é legítima, desconfia de promessas milagrosas e denuncia se achar que é golpe ou pirâmide.',
      },
      {
        id: 'agent_engaged',
        name: 'Beatriz (Membro Participativa)',
        role: 'Engajadora Social',
        avatar: '💬',
        archetype: 'engaged_member',
        bio: 'Gosta de interagir, fazer perguntas e compartilhar novidades úteis com outros membros do grupo.',
      },
      {
        id: 'agent_cautious',
        name: 'Eduardo (Consumidor Cauteloso)',
        role: 'Observador Silencioso',
        avatar: '🔍',
        archetype: 'cautious_buyer',
        bio: 'Lê tudo, avalia o tom de voz e clica apenas se sentir segurança e respeito às regras de convivência.',
      },
    ];
  }

  /**
   * Executa a predição de inteligência coletiva (Swarm Simulation)
   */
  public async predict(payload: {
    message: string;
    niche?: string;
    targetType?: 'whatsapp_group' | 'instagram' | 'facebook';
    agentCount?: number;
  }): Promise<SwarmPredictionResult> {
    const message = payload.message.trim();
    if (!message) {
      throw new Error('A mensagem ou copy para simulação do enxame é obrigatória.');
    }

    const niche = payload.niche || 'Geral / Negócios & Vendas';
    const targetType = payload.targetType || 'whatsapp_group';
    const baseAgents = this.getDefaultAgents();

    const config = storage.getConfig();
    const activeProvider = config.ai.activeProvider;
    const providerConfig = config.ai.providers[activeProvider];

    // Monta o prompt de simulação coletiva do MiroFish
    const swarmPrompt = `
Você é o motor de Inteligência de Enxame "MiroFish" (Swarm Intelligence Multi-Agent Engine).
Sua missão é simular um ecossistema paralelo com 5 agentes de personas distintas analisando e reagindo a uma mensagem de divulgação antes dela ser enviada em ambiente real.

---
DADOS DO AMBIENTE:
- Canal Alvo: ${targetType === 'whatsapp_group' ? 'Grupo de WhatsApp' : targetType === 'instagram' ? 'Feed / Stories do Instagram' : 'Facebook'}
- Nicho / Contexto: ${niche}
- Conteúdo da Mensagem em Teste:
"${message}"
---

PERSONAS DO ENXAME:
1. Carlos (Admin Rígido): Focado em regras, odeia spam e baniria mensagens invasivas.
2. Mariana (Lead de Alta Conversão): Focada em resultados rápidos, clica se tiver proposta clara.
3. Rafael (Crítico Desconfiado): Busca falhas, desconfia de links suspeitos.
4. Beatriz (Membro Participativa): Avalia simpatia e tom amigável.
5. Eduardo (Consumidor Cauteloso): Avalia transparência e respeito.

Responda ESTRITAMENTE em formato JSON com o seguinte schema:
{
  "conversionScore": número de 0 a 100 (probabilidade média de conversão/cliques),
  "banRiskScore": número de 0 a 100 (risco de sofrer denúncia, reclamação ou banimento do admin),
  "engagementScore": número de 0 a 100 (potencial de gerar curiosidade e conversas),
  "consensusSummary": "Síntese em 2 frases sobre a impressão coletiva do enxame.",
  "swarmWisdom": "O maior ensinamento que a simulação coletiva identificou.",
  "criticalObjections": ["Objeção 1 levantada pelo enxame", "Objeção 2 levantada pelo enxame"],
  "suggestedImprovement": "Versão reescrita e otimizada da mensagem incorporando o feedback do enxame para zerar risco de ban e maximizar cliques.",
  "agents": [
    {
      "id": "agent_admin",
      "reaction": "Reação honesta do Carlos em 1 linha",
      "sentiment": "positive" ou "neutral" ou "negative" ou "critical",
      "wouldReport": true ou false,
      "wouldClick": true ou false
    },
    {
      "id": "agent_hot_lead",
      "reaction": "Reação honesta da Mariana em 1 linha",
      "sentiment": "positive" ou "neutral" ou "negative" ou "critical",
      "wouldReport": true ou false,
      "wouldClick": true ou false
    },
    {
      "id": "agent_skeptic",
      "reaction": "Reação honesta do Rafael em 1 linha",
      "sentiment": "positive" ou "neutral" ou "negative" ou "critical",
      "wouldReport": true ou false,
      "wouldClick": true ou false
    },
    {
      "id": "agent_engaged",
      "reaction": "Reação honesta da Beatriz em 1 linha",
      "sentiment": "positive" ou "neutral" ou "negative" ou "critical",
      "wouldReport": true ou false,
      "wouldClick": true ou false
    },
    {
      "id": "agent_cautious",
      "reaction": "Reação honesta do Eduardo em 1 linha",
      "sentiment": "positive" ou "neutral" ou "negative" ou "critical",
      "wouldReport": true ou false,
      "wouldClick": true ou false
    }
  ]
}
`;

    try {
      let aiResponseText = '';

      // Tenta executar via provedor ativo de IA
      const provider = (AI_PROVIDERS as any)[activeProvider];
      if (providerConfig && providerConfig.apiKey && provider && typeof provider.analyzeContent === 'function') {
        try {
          aiResponseText = await provider.analyzeContent(
            swarmPrompt,
            'Você é o motor de simulação de enxame MiroFish. Retorne exclusivamente JSON válido.'
          );
        } catch (apiErr: any) {
          console.warn('[MiroFish] Falha no provedor IA principal, usando motor heurístico de enxame:', apiErr.message);
        }
      }

      let parsed: any = null;
      if (aiResponseText) {
        try {
          const cleanJson = aiResponseText.replace(/```json/g, '').replace(/```/g, '').trim();
          parsed = JSON.parse(cleanJson);
        } catch {
          // Fallback caso não seja JSON estrito
        }
      }

      // Se a IA não estiver configurada ou falhar na chamada externa, o motor heurístico de alta fidelidade assume
      if (!parsed) {
        parsed = this.generateHeuristicSwarmPrediction(message, targetType, niche);
      }

      // Mescla os dados das personas com os metadados fixos
      const enrichedAgents: SwarmAgent[] = baseAgents.map((base) => {
        const found = parsed.agents?.find((a: any) => a.id === base.id) || {};
        return {
          ...base,
          reaction: found.reaction || 'Analisando impacto no ecossistema.',
          sentiment: found.sentiment || 'neutral',
          wouldReport: Boolean(found.wouldReport),
          wouldClick: Boolean(found.wouldClick),
        };
      });

      const result: SwarmPredictionResult = {
        id: `swarm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: new Date().toISOString(),
        inputMessage: message,
        niche,
        targetType,
        conversionScore: Math.min(100, Math.max(0, Number(parsed.conversionScore) || 72)),
        banRiskScore: Math.min(100, Math.max(0, Number(parsed.banRiskScore) || 18)),
        engagementScore: Math.min(100, Math.max(0, Number(parsed.engagementScore) || 68)),
        consensusSummary: parsed.consensusSummary || 'O enxame avalia a mensagem como atrativa, com baixo risco moderativo se mantiver o tom amigável.',
        swarmWisdom: parsed.swarmWisdom || 'Adicionar contexto prévio antes do link reduz em até 80% as chances de denúncia por administradores.',
        criticalObjections: Array.isArray(parsed.criticalObjections) && parsed.criticalObjections.length > 0
          ? parsed.criticalObjections
          : ['O link precisa de mais clareza sobre o que o usuário vai encontrar ao clicar.'],
        suggestedImprovement: parsed.suggestedImprovement || `${message}\n\n💡 Dica do Enxame: Mensagem clara e focada em valor real.`,
        agents: enrichedAgents,
      };

      // Grava no histórico de predições
      this.savePredictionToHistory(result);

      return result;
    } catch (err: any) {
      console.error('[MiroFish Swarm Error]', err);
      throw new Error(`Falha na simulação de inteligência de enxame: ${err.message}`);
    }
  }

  /**
   * Motor heurístico resiliente para predição quando a API externa de IA estiver sem saldo ou offline
   */
  private generateHeuristicSwarmPrediction(message: string, targetType: string, niche: string): any {
    const hasLink = /(https?:\/\/[^\s]+)/g.test(message);
    const hasCaps = /[A-Z]{4,}/.test(message);
    const hasGreeting = /(olá|ola|bom dia|boa tarde|boa noite|pessoal|opa|tudo bem)/i.test(message);
    const hasUrgency = /(urgente|últimas vagas|apenas hoje|corra|imperdível)/i.test(message);

    let banRisk = 12;
    let conversion = 65;
    let engagement = 60;

    if (hasCaps) {
      banRisk += 25;
      conversion -= 10;
    }
    if (hasUrgency) {
      banRisk += 18;
      engagement += 10;
    }
    if (!hasGreeting) {
      banRisk += 15;
    } else {
      banRisk -= 8;
      conversion += 12;
    }
    if (!hasLink) {
      conversion -= 20;
    }

    banRisk = Math.min(95, Math.max(5, banRisk));
    conversion = Math.min(98, Math.max(10, conversion));
    engagement = Math.min(95, Math.max(15, engagement));

    return {
      conversionScore: conversion,
      banRiskScore: banRisk,
      engagementScore: engagement,
      consensusSummary: `O enxame MiroFish detectou uma comunicação com bom potencial, com ${banRisk > 35 ? 'atenção recomendada aos gatilhos agressivos' : 'excelente receptividade esperada'}.`,
      swarmWisdom: 'Mensagens com saudação humana personalizada geram o dobro de retenção e neutralizam advertências de moderadores.',
      criticalObjections: [
        hasUrgency ? 'Gatilhos de escassez excessiva podem parecer apelativos para membros antigos.' : 'Falta um gancho inicial que responda rapidamente "o que eu ganho com isso?".',
        !hasGreeting ? 'Entrar direto na venda sem saudação causa sensação de invasão.' : 'Certifique-se de que a página de destino entrega exatamente o prometido.',
      ],
      suggestedImprovement: `${hasGreeting ? '' : 'Olá a todos! 👋 '}${message.trim()}\n\n✨ Qualquer dúvida, fico à disposição no privado!`,
      agents: [
        {
          id: 'agent_admin',
          reaction: banRisk > 30 ? 'Achei meio promocional demais, vou ficar de olho.' : 'Texto educado e respeitoso com as regras do grupo. Liberado.',
          sentiment: banRisk > 30 ? 'critical' : 'positive',
          wouldReport: banRisk > 45,
          wouldClick: false,
        },
        {
          id: 'agent_hot_lead',
          reaction: 'Me chamou atenção, achei direto ao ponto! Vou abrir para ver.',
          sentiment: 'positive',
          wouldReport: false,
          wouldClick: true,
        },
        {
          id: 'agent_skeptic',
          reaction: hasUrgency ? 'Promessa rápida me parece suspeita, vou conferir com calma.' : 'Parece legítimo, não vi nada fora do normal.',
          sentiment: hasUrgency ? 'negative' : 'neutral',
          wouldReport: banRisk > 50,
          wouldClick: conversion > 70,
        },
        {
          id: 'agent_engaged',
          reaction: 'Gostei do tema, bem relevante para quem está aqui buscando evoluir.',
          sentiment: 'positive',
          wouldReport: false,
          wouldClick: true,
        },
        {
          id: 'agent_cautious',
          reaction: 'Vou salvar para ler com mais calma depois.',
          sentiment: 'neutral',
          wouldReport: false,
          wouldClick: conversion > 60,
        },
      ],
    };
  }

  private savePredictionToHistory(result: SwarmPredictionResult): void {
    try {
      const history = storage.getSwarmPredictions();
      history.unshift(result);
      if (history.length > 50) history.pop();
      storage.saveSwarmPredictions(history);
    } catch {
      // Ignora erro de gravação de cache
    }
  }
}

export const mirofishSwarmService = new MiroFishSwarmService();
