import { v4 as uuidv4 } from 'uuid';
import { query } from '../database/connection.js';
import { InstancePoolService } from './instancePool.js';
import { whatsappSessionManager } from './whatsappSessionManager.js';
import { whatsapp } from './whatsapp.js';

// Pool conversacional humanizado para maturação orgânica
const NATURAL_WARMUP_MESSAGES = [
  'Fala meu amigo, tudo certo por aí?',
  'Opa! Tudo em paz, e contigo como vão as coisas?',
  'Por aqui tudo tranquilo também, correria de trabalho normal.',
  'Nem me fale, semana tá cheia por aqui também!',
  'Conseguiu dar uma olhada naquele documento que conversamos?',
  'Sim, vi mais cedo! Ficou bem claro, achei excelente.',
  'Show de bola! Valeu pelo feedback, vai ajudar bastante.',
  'Imagina, precisando de qualquer coisa estamos aí!',
  'Fechado. Mais tarde te mando aquele outro detalhe.',
  'Perfeito, fico no aguardo. Grande abraço!',
  'Bom dia! Como tá o dia por aí hoje?',
  'Tudo ótimo por aqui, trabalhando bastante. E você?',
  'Aqui também a todo vapor. Depois me fala se vai no evento na sexta!',
  'Com certeza, vou passar lá sim. A gente se encontra com calma.',
  'Maravilha então, combinado!',
  'Tamo junto! Abraço e bom trabalho!',
];

export interface WarmupLogRecord {
  id: string;
  scheduleId?: string | null;
  sourceInstanceId: string;
  targetInstanceId: string;
  sourcePhone?: string | null;
  targetPhone?: string | null;
  message: string;
  delaySeconds: number;
  status: string;
  createdAt: string;
}

export interface WarmupEngineStats {
  isActive: boolean;
  totalSchedules: number;
  activeSchedules: number;
  totalExchangesAllTime: number;
  todayExchanges: number;
  recentLogs: WarmupLogRecord[];
}

export class ChipWarmupEngine {
  private static instance: ChipWarmupEngine;
  private intervalTimer: NodeJS.Timeout | null = null;
  private isRunningCycle = false;

  public static getInstance(): ChipWarmupEngine {
    if (!ChipWarmupEngine.instance) {
      ChipWarmupEngine.instance = new ChipWarmupEngine();
    }
    return ChipWarmupEngine.instance;
  }

  /**
   * Inicia o motor de aquecimento P2P com checagem a cada 2 minutos
   */
  public startEngine(): void {
    if (this.intervalTimer) return;

    this.intervalTimer = setInterval(() => {
      this.runNextScheduledWarmup().catch((err) => {
        console.error('[CHIP WARMUP ENGINE] Erro no ciclo de aquecimento:', err?.message || err);
      });
    }, 2 * 60 * 1000);

    // Ciclo inicial após 1 minuto
    setTimeout(() => {
      this.runNextScheduledWarmup().catch(() => {});
    }, 60000);

    console.log('[CHIP WARMUP ENGINE] Motor de Aquecimento Orgânico P2P Ativo.');
  }

  public stopEngine(): void {
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
  }

  /**
   * Executa a próxima conversa agendada entre instâncias do pool
   */
  public async runNextScheduledWarmup(): Promise<{ executed: boolean; reason?: string }> {
    if (this.isRunningCycle) {
      return { executed: false, reason: 'Ciclo anterior ainda em andamento.' };
    }

    this.isRunningCycle = true;
    try {
      const schedules = await InstancePoolService.listWarmingSchedules();
      const activeSchedules = schedules.filter((s) => s.isActive);

      if (activeSchedules.length === 0) {
        return { executed: false, reason: 'Nenhum cronograma de aquecimento ativo encontrado.' };
      }

      const now = Date.now();

      for (const schedule of activeSchedules) {
        // Verifica se já transcorreu o intervalo mínimo estipulado
        const lastSent = schedule.lastSentAt ? new Date(schedule.lastSentAt).getTime() : 0;
        const minMs = (schedule.intervalMinutesMin || 15) * 60 * 1000;
        const maxMs = (schedule.intervalMinutesMax || 45) * 60 * 1000;

        // Intervalo aleatório entre min e max com jitter orgânico
        const targetInterval = minMs + Math.floor(Math.random() * (maxMs - minMs));

        if (now - lastSent < targetInterval) {
          continue; // Ainda dentro da janela de espera orgânica
        }

        // Seleciona mensagem aleatória do pool configurado ou do pool natural padrão
        const msgPool =
          schedule.messagesPool && schedule.messagesPool.length > 0
            ? schedule.messagesPool
            : NATURAL_WARMUP_MESSAGES;
        const chosenMessage = msgPool[Math.floor(Math.random() * msgPool.length)];

        // Dispara o aquecimento entre as duas instâncias
        const result = await this.sendWarmupMessage({
          scheduleId: schedule.id,
          sourceInstanceId: schedule.sourceInstanceId,
          targetInstanceId: schedule.targetInstanceId,
          message: chosenMessage,
        });

        if (result.success) {
          // Atualiza last_sent_at no cronograma
          await query('UPDATE chip_warming_schedules SET last_sent_at = NOW() WHERE id = ?', [schedule.id]);
          return { executed: true };
        }
      }

      return { executed: false, reason: 'Nenhum cronograma atingiu o intervalo para envio neste minuto.' };
    } catch (err: any) {
      console.error('[CHIP WARMUP ENGINE] Falha na execução da fila de aquecimento:', err);
      return { executed: false, reason: err.message };
    } finally {
      this.isRunningCycle = false;
    }
  }

  /**
   * Envia uma mensagem de aquecimento P2P com simulação realista de digitação humana
   */
  public async sendWarmupMessage(params: {
    scheduleId?: string;
    sourceInstanceId: string;
    targetInstanceId: string;
    message: string;
  }): Promise<{ success: boolean; error?: string; logId?: string }> {
    const { scheduleId, sourceInstanceId, targetInstanceId, message } = params;

    if (sourceInstanceId === targetInstanceId) {
      return { success: false, error: 'Instância de origem e destino não podem ser a mesma.' };
    }

    try {
      const srcInstance = await InstancePoolService.getInstanceById(sourceInstanceId);
      const tgtInstance = await InstancePoolService.getInstanceById(targetInstanceId);

      if (!srcInstance || !tgtInstance) {
        return { success: false, error: 'Uma das instâncias não foi encontrada no banco.' };
      }

      if (srcInstance.dailyMessagesSent >= srcInstance.maxDailyMessages) {
        return { success: false, error: `Instância de origem ${srcInstance.name} atingiu a cota diária máxima de segurança.` };
      }

      // Busca número de telefone de destino
      const targetPhone = (tgtInstance.phoneNumber || '').replace(/\D/g, '');
      if (!targetPhone || targetPhone.length < 10) {
        return { success: false, error: `Instância destino ${tgtInstance.name} não possui número de telefone válido associado.` };
      }

      const targetJid = `${targetPhone}@s.whatsapp.net`;

      // Simulação humana: delay de digitação orgânico (2 a 6 segundos)
      const typingDelay = Math.floor(Math.random() * 4000) + 2000;

      // Obtém socket Baileys da instância de origem
      const sourceSock = whatsappSessionManager.getSessionSocket(sourceInstanceId);

      if (sourceSock && sourceSock.user) {
        // Envia evento de presença "digitando..."
        try {
          await sourceSock.sendPresenceUpdate('composing', targetJid);
          await new Promise((r) => setTimeout(r, typingDelay));
          await sourceSock.sendPresenceUpdate('paused', targetJid);
        } catch {}

        // Envia a mensagem real de texto
        await sourceSock.sendMessage(targetJid, { text: message });
      } else if (whatsapp.isReady()) {
        // Fallback: se a sessão Baileys individual ainda estiver ligando, usa o socket principal se disponível
        try {
          await whatsapp.sendPresenceUpdate('composing', targetJid);
          await new Promise((r) => setTimeout(r, typingDelay));
          await whatsapp.sendPresenceUpdate('paused', targetJid);
        } catch {}
        await whatsapp.sendMessage(targetJid, message);
      } else {
        return { success: false, error: 'Sessão Baileys da instância de origem não está conectada no momento.' };
      }

      // Incrementa contagem diária da instância
      await InstancePoolService.incrementDailyCount(sourceInstanceId);

      // Registra log do diálogo no banco de dados
      const logId = uuidv4();
      await query(
        `INSERT INTO chip_warming_logs 
         (id, schedule_id, source_instance_id, target_instance_id, source_phone, target_phone, message, delay_seconds, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent')`,
        [
          logId,
          scheduleId || null,
          sourceInstanceId,
          targetInstanceId,
          srcInstance.phoneNumber || null,
          tgtInstance.phoneNumber || null,
          message,
          Math.round(typingDelay / 1000),
        ]
      );

      console.log(`[CHIP WARMUP] P2P: ${srcInstance.name} ➔ ${tgtInstance.name} (${targetPhone}): "${message.slice(0, 30)}..."`);
      return { success: true, logId };
    } catch (err: any) {
      console.error('[CHIP WARMUP] Erro ao enviar mensagem de aquecimento:', err);
      return { success: false, error: err.message || 'Falha no envio de mensagem de aquecimento.' };
    }
  }

  /**
   * Obtém estatísticas e histórico do motor de aquecimento
   */
  public async getWarmupEngineStats(): Promise<WarmupEngineStats> {
    try {
      const schedules = await InstancePoolService.listWarmingSchedules();
      const totalSchedules = schedules.length;
      const activeSchedules = schedules.filter((s) => s.isActive).length;

      // Total de trocas de todos os tempos
      const totalRows: any[] = await query('SELECT COUNT(*) as count FROM chip_warming_logs');
      const totalExchangesAllTime = Number(totalRows[0]?.count || 0);

      // Total de trocas hoje
      const todayRows: any[] = await query(
        'SELECT COUNT(*) as count FROM chip_warming_logs WHERE DATE(created_at) = CURDATE()'
      );
      const todayExchanges = Number(todayRows[0]?.count || 0);

      // Últimos 30 logs com dados das instâncias
      const recentRows: any[] = await query(`
        SELECT l.*, 
               s.name as source_name, 
               t.name as target_name
        FROM chip_warming_logs l
        LEFT JOIN whatsapp_instances s ON l.source_instance_id = s.id
        LEFT JOIN whatsapp_instances t ON l.target_instance_id = t.id
        ORDER BY l.created_at DESC
        LIMIT 30
      `);

      const recentLogs: WarmupLogRecord[] = recentRows.map((r: any) => ({
        id: r.id,
        scheduleId: r.schedule_id,
        sourceInstanceId: r.source_instance_id,
        targetInstanceId: r.target_instance_id,
        sourcePhone: r.source_phone,
        targetPhone: r.target_phone,
        message: r.message,
        delaySeconds: Number(r.delay_seconds || 0),
        status: r.status,
        createdAt: new Date(r.created_at).toISOString(),
      }));

      return {
        isActive: this.intervalTimer !== null,
        totalSchedules,
        activeSchedules,
        totalExchangesAllTime,
        todayExchanges,
        recentLogs,
      };
    } catch (err) {
      console.error('[CHIP WARMUP ENGINE] Erro ao carregar estatísticas:', err);
      return {
        isActive: this.intervalTimer !== null,
        totalSchedules: 0,
        activeSchedules: 0,
        totalExchangesAllTime: 0,
        todayExchanges: 0,
        recentLogs: [],
      };
    }
  }
}

export const chipWarmupEngine = ChipWarmupEngine.getInstance();
