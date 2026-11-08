import type {
  AutomationProgress,
  WhatsAppGroupTarget,
  QueueItem,
  PromotionItem,
  ClassificationProgress,
} from '../types/index.js';
import { storage } from './storage.js';
import { whatsapp } from './whatsapp.js';
import { aiAnalyzer } from './ai/analyzer.js';
import { AlertNotificationService } from './alertNotification.js';
import { userService } from '../modules/users/user.service.js';

export class AutomationEngine {
  private status: 'idle' | 'running' | 'paused' | 'completed' | 'error' = 'idle';
  private totalQueue = 0;
  private processedCount = 0;
  private approvedCount = 0;
  private rejectedCount = 0;
  private currentGroupName?: string;
  private countdownSeconds = 0;
  private isCancelled = false;
  private isPaused = false;
  private logs: AutomationProgress['logs'] = [];
  private isClassifying = false;
  private isClassifyCancelled = false;
  private currentUserId?: string;
  private isTrialUser = false;
  private classificationProgress: ClassificationProgress = {
    isClassifying: false,
    total: 0,
    processed: 0,
    approved: 0,
    restricted: 0,
  };
  private schedulerTimer?: NodeJS.Timeout;
  private isSchedulerChecking = false;
  private ignoreScheduleLimits = false;

  constructor() {
    this.initScheduler();
  }

  public initScheduler(): void {
    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
    // Intervalo de verificacao a cada 60 segundos
    this.schedulerTimer = setInterval(() => {
      this.checkAutoSchedule().catch((err) => {
        console.error('[Scheduler Error]', err.message);
      });
    }, 60 * 1000);
  }

  /**
   * Avalia as regras de agendamento em segundo plano e inicia a fila se houver grupos aptos no horario
   */
  public async checkAutoSchedule(): Promise<{ triggered: boolean; message: string }> {
    if (this.isSchedulerChecking) {
      return { triggered: false, message: 'Verificacao de agendamento ja em andamento.' };
    }
    this.isSchedulerChecking = true;

    try {
      const config = storage.getConfig();
      if (!config.safety.autoSchedule?.enabled) {
        return { triggered: false, message: 'Agendamento automatico desativado nas configuracoes.' };
      }

      const wsStatus = whatsapp.getStatus();
      if (wsStatus.status !== 'connected') {
        return { triggered: false, message: 'WhatsApp desconectado. Aguardando reconexao para agendamento.' };
      }

      if (this.status === 'running') {
        return { triggered: false, message: 'Fila de publicacoes ja em execucao ativa.' };
      }

      const postsToday = storage.getPostsCountToday();
      if (postsToday >= config.safety.maxPostsPerDay) {
        return { triggered: false, message: `Limite diario de ${config.safety.maxPostsPerDay} postagens atingido.` };
      }

      const currentHour = new Date().getHours();
      const dayOfWeek = new Date().getDay();
      const scheduleLists = storage.getScheduleLists().filter((l) => l.enabled);

      // Filtra listas que estao ativas neste instante de dia e horario
      const activeLists = scheduleLists.filter((list) => {
        if (list.scheduleType === 'weekends' && dayOfWeek !== 0 && dayOfWeek !== 6) return false;
        if (list.scheduleType === 'weekdays' && (dayOfWeek === 0 || dayOfWeek === 6)) return false;
        if (list.scheduleType === 'custom_days' && list.customDays && !list.customDays.includes(dayOfWeek)) return false;
        if (list.timeWindow) {
          if (currentHour < list.timeWindow.startHour || currentHour >= list.timeWindow.endHour) return false;
        }
        return true;
      });

      if (activeLists.length === 0) {
        return { triggered: false, message: 'Nenhuma lista de agendamento ativa para este horario.' };
      }

      // Grupos vinculados as listas ativas que nao estao em cooldown
      const targets = storage.getTargets();
      const candidateGroupIds = new Set(activeLists.flatMap((l) => l.groupIds));
      const eligibleGroups = targets.filter((t) => {
        if (!candidateGroupIds.has(t.id) || t.isReadOnly) return false;
        const lastPost = storage.getLastPostForGroup(t.id);
        if (lastPost) {
          const diffDays = (Date.now() - new Date(lastPost.timestamp).getTime()) / (1000 * 60 * 60 * 24);
          if (diffDays < config.safety.cooldownDaysPerGroup) return false;
        }
        return true;
      });

      if (eligibleGroups.length === 0) {
        return { triggered: false, message: 'Todos os grupos das listas ativas estao em cooldown ou bloqueados.' };
      }

      if (config.safety.autoSchedule.autoStartQueue) {
        this.addLog(
          'info',
          `[AGENDAMENTO AUTOMATICO] Janela ativa confirmada (${activeLists.map((l) => l.name).join(', ')}). Montando fila para ${eligibleGroups.length} grupo(s)...`
        );
        await this.buildQueue(eligibleGroups.map((g) => g.id));
        await this.startQueue();
        return {
          triggered: true,
          message: `Fila iniciada automaticamente com ${eligibleGroups.length} grupos das listas ativas.`,
        };
      }

      return {
        triggered: false,
        message: `${eligibleGroups.length} grupos elegiveis encontrados, mas autoStartQueue esta desativado.`,
      };
    } finally {
      this.isSchedulerChecking = false;
    }
  }

  public getProgress(): AutomationProgress {
    return {
      status: this.status,
      totalQueue: this.totalQueue,
      processedCount: this.processedCount,
      approvedCount: this.approvedCount,
      rejectedCount: this.rejectedCount,
      currentGroupName: this.currentGroupName,
      countdownSeconds: this.countdownSeconds,
      logs: this.logs.slice(-100),
    };
  }

  public addLog(level: 'info' | 'success' | 'warn' | 'error', message: string): void {
    const logItem = {
      id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      timestamp: new Date().toLocaleTimeString('pt-BR'),
      level,
      message,
    };
    this.logs.push(logItem);
    console.log(`[${logItem.timestamp}] [${level.toUpperCase()}] ${message}`);
  }

  public getClassificationProgress(): ClassificationProgress {
    return this.classificationProgress;
  }

  public stopClassification(): void {
    if (this.isClassifying) {
      this.isClassifyCancelled = true;
      this.addLog('warn', 'Auditoria de grupos por IA interrompida pelo usuario.');
    }
  }

  /**
   * Verifica se as regras de agendamento/programação de lista permitem envio no momento
   */
  public isGroupScheduleActive(groupId: string): { active: boolean; reason?: string } {
    const lists = storage.getScheduleLists().filter((l) => l.enabled && l.groupIds.includes(groupId));
    if (lists.length === 0) return { active: true };

    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado
    const currentHour = now.getHours();

    for (const list of lists) {
      if (list.scheduleType === 'weekends') {
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
          return {
            active: false,
            reason: `Programacao: Lista "${list.name}" so e ativada aos finais de semana (Sabado/Domingo).`,
          };
        }
      } else if (list.scheduleType === 'weekdays') {
        if (dayOfWeek === 0 || dayOfWeek === 6) {
          return {
            active: false,
            reason: `Programacao: Lista "${list.name}" so e ativada em dias uteis (Segunda a Sexta).`,
          };
        }
      } else if (list.scheduleType === 'custom_days' && list.customDays && list.customDays.length > 0) {
        if (!list.customDays.includes(dayOfWeek)) {
          return {
            active: false,
            reason: `Programacao: Lista "${list.name}" inativa para o dia de hoje.`,
          };
        }
      }

      if (list.timeWindow) {
        if (currentHour < list.timeWindow.startHour || currentHour >= list.timeWindow.endHour) {
          return {
            active: false,
            reason: `Horario: Fora do horario permitido (${list.timeWindow.startHour}h as ${list.timeWindow.endHour}h) da lista "${list.name}".`,
          };
        }
      }
    }

    return { active: true };
  }

  /**
   * Executa a auditoria e classificação semântica com IA de todos os grupos
   */
  public async classifyAllTargets(): Promise<{ total: number; approved: number }> {
    if (this.isClassifying) {
      throw new Error('Uma auditoria de grupos por IA ja esta em andamento.');
    }

    const promotions = storage.getPromotions();
    if (promotions.length === 0) {
      throw new Error('Nenhum link ou conteudo cadastrado em "O Que Divulgar". Cadastre ao menos um conteudo primeiro.');
    }

    let targets = storage.getTargets();
    if (targets.length === 0) {
      const syncRes = await whatsapp.syncAllGroupsToTargets();
      targets = syncRes.groups;
    }

    this.isClassifying = true;
    this.isClassifyCancelled = false;
    let approvedCount = 0;
    let restrictedCount = 0;

    this.classificationProgress = {
      isClassifying: true,
      total: targets.length,
      processed: 0,
      approved: 0,
      restricted: 0,
      currentGroupName: '',
    };

    this.addLog('info', `Iniciando auditoria semantica por IA em ${targets.length} grupos...`);

    try {
      for (let i = 0; i < targets.length; i++) {
        if (this.isClassifyCancelled) {
          this.addLog('warn', `Auditoria encerrada antecipadamente (${i}/${targets.length} grupos processados).`);
          break;
        }

        const target = targets[i];
        this.classificationProgress.processed = i + 1;
        this.classificationProgress.currentGroupName = target.name;

        // Se for grupo fechado apenas para administradores
        if (target.isReadOnly) {
          storage.updateTargetClassification(target.id, {
            canPost: false,
            reason: 'Grupo restrito: apenas administradores podem postar.',
          });
          restrictedCount++;
          this.classificationProgress.restricted = restrictedCount;
          continue;
        }

        // Se não tiver descrição
        if (!target.description || target.description.trim().length === 0) {
          const config = storage.getConfig();
          if (config.safety.skipGroupsWithoutRules) {
            storage.updateTargetClassification(target.id, {
              canPost: false,
              reason: 'Grupo sem regras ou descricao cadastradas.',
            });
            restrictedCount++;
            this.classificationProgress.restricted = restrictedCount;
            continue;
          }
        }

        // Analisa com IA
        const analysis = await aiAnalyzer.analyzeGroupAndMatchPromotion({
          groupName: target.name,
          groupDescription: target.description,
          promotions,
        });

        storage.updateTargetClassification(target.id, {
          canPost: analysis.canPost,
          reason: analysis.reason,
          matchedPromotionId: analysis.matchedPromotionId,
        });

        if (analysis.canPost) {
          approvedCount++;
          this.classificationProgress.approved = approvedCount;
          this.addLog('success', `[${i + 1}/${targets.length}] Grupo "${target.name}": Aprovado pela IA.`);
        } else {
          restrictedCount++;
          this.classificationProgress.restricted = restrictedCount;
          this.addLog('info', `[${i + 1}/${targets.length}] Grupo "${target.name}": Recusado (${analysis.reason}).`);
        }

        // Intervalo entre análises para não sobrecarregar
        await new Promise((r) => setTimeout(r, 600));
      }

      this.addLog('success', `Auditoria concluida: ${approvedCount} aptos, ${restrictedCount} restritos de ${targets.length} grupos.`);
      storage.addNotification(
        'verification',
        'Auditoria IA Concluida',
        `Avaliacao finalizada: ${approvedCount} grupos aptos e ${restrictedCount} grupos com restricoes ou regras a verificar.`,
        { total: targets.length, approved: approvedCount, restricted: restrictedCount }
      );
      return { total: targets.length, approved: approvedCount };
    } finally {
      this.isClassifying = false;
      this.classificationProgress.isClassifying = false;
    }
  }

  /**
   * Monta a fila de publicações a partir dos grupos selecionados, de uma lista específica ou de todos os aprovados
   */
  public async buildQueue(selectedGroupIds?: string[], listId?: string): Promise<QueueItem[]> {
    const promotions = storage.getPromotions().filter((p) => p.enabled !== false);
    if (promotions.length === 0) {
      throw new Error('Cadastre ao menos um conteudo em "O Que Divulgar" para montar a fila.');
    }

    const targets = storage.getTargets();
    let candidateTargets: WhatsAppGroupTarget[] = [];

    if (listId) {
      const scheduleLists = storage.getScheduleLists();
      const targetList = scheduleLists.find((l) => l.id === listId);
      if (!targetList || targetList.groupIds.length === 0) {
        throw new Error(`A lista informada nao possui grupos vinculados.`);
      }
      const listGroupIds = new Set(targetList.groupIds);
      candidateTargets = targets.filter((t) => listGroupIds.has(t.id));
    } else if (selectedGroupIds && selectedGroupIds.length > 0) {
      candidateTargets = targets.filter((t) => selectedGroupIds.includes(t.id));
    } else {
      const scheduleLists = storage.getScheduleLists().filter((l) => l.enabled);
      const activeListGroupIds = new Set(scheduleLists.flatMap((l) => l.groupIds));

      if (activeListGroupIds.size > 0) {
        candidateTargets = targets.filter((t) => activeListGroupIds.has(t.id) && !t.isReadOnly);
      } else {
        candidateTargets = targets.filter((t) => t.aiClassification?.canPost === true);
        if (candidateTargets.length === 0) {
          candidateTargets = targets.filter((t) => !t.isReadOnly).slice(0, 15);
        }
      }
    }

    if (candidateTargets.length === 0) {
      throw new Error('Nenhum grupo aberto ou compativel disponivel para adicionar a fila.');
    }

    const queue: QueueItem[] = [];
    const config = storage.getConfig();
    const isConsolidated = config.safety.sequenceMode === 'consolidated_catalog';
    const isRotate = config.safety.variationMode !== 'fixed_template';

    this.addLog(
      'info',
      `Montando fila para ${candidateTargets.length} grupos no modo ${isConsolidated ? 'CATALOGO CONSOLIDADO (1 Guia Oficial)' : 'SEQUENCIA INDIVIDUAL (' + promotions.length + ' links com 6 variacoes anti-ban)'}...`
    );

    for (let tIdx = 0; tIdx < candidateTargets.length; tIdx++) {
      const target = candidateTargets[tIdx];
      if (target.isReadOnly) {
        queue.push({
          id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          groupId: target.id,
          groupName: target.name,
          promotionsCount: 0,
          promotions: [],
          reason: 'Grupo restrito: apenas administradores podem postar.',
          canPost: false,
          status: 'rejected',
          createdAt: new Date().toISOString(),
        });
        continue;
      }

      let sequenceMessages: {
        promotionId: string;
        promotionTitle: string;
        promotionLink: string;
        message: string;
      }[] = [];

      if (isConsolidated) {
        const catalogMsg = aiAnalyzer.generateConsolidatedCatalog(promotions);
        sequenceMessages = [
          {
            promotionId: 'catalog_all',
            promotionTitle: 'Catalogo Oficial Consolidado',
            promotionLink: promotions[0]?.link || '',
            message: catalogMsg,
          },
        ];
      } else {
        // Sequência com rotação dinâmica das 6 variações profissionais anti-ban
        sequenceMessages = promotions.map((promo, pIdx) => {
          let chosenTemplate = promo.customTemplate;
          if (isRotate && promo.variations && promo.variations.length > 0) {
            const varIdx = (tIdx + pIdx) % promo.variations.length;
            chosenTemplate = promo.variations[varIdx];
          }

          const msg = chosenTemplate
            ? chosenTemplate.replace(/\{link\}/g, promo.link)
            : `*${promo.title}*\n${promo.description || ''}\nParticipe pelo link: ${promo.link}`;

          return {
            promotionId: promo.id,
            promotionTitle: promo.title,
            promotionLink: promo.link,
            message: msg,
          };
        });
      }

      queue.push({
        id: `queue_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        groupId: target.id,
        groupName: target.name,
        promotionId: sequenceMessages[0]?.promotionId || null,
        promotionTitle: isConsolidated ? 'Catalogo Oficial Consolidado' : `${sequenceMessages.length} links em sequencia`,
        promotionLink: sequenceMessages[0]?.promotionLink || null,
        generatedMessage: sequenceMessages[0]?.message || '',
        promotionsCount: sequenceMessages.length,
        promotions: sequenceMessages,
        sentCount: 0,
        reason: target.aiClassification?.reason || 'Grupo apto para envio de divulgacoes.',
        canPost: true,
        status: 'pending',
        createdAt: new Date().toISOString(),
      });
    }

    storage.saveQueue(queue);
    this.addLog('success', `Fila gerada para ${queue.length} grupo(s). Modo: ${isConsolidated ? 'Catalogo Consolidado' : 'Sequencia (' + promotions.length + ' links com 6 variacoes rotativas)'}.`);
    return queue;
  }

  /**
   * Inicia o processamento da fila de publicações
   */
  public async startQueue(options?: { ignoreScheduleLimits?: boolean; userId?: string }): Promise<void> {
    if (this.status === 'running') {
      throw new Error('A fila de publicacoes ja esta em execucao.');
    }

    const wsStatus = whatsapp.getStatus();
    if (wsStatus.status !== 'connected') {
      throw new Error('O WhatsApp precisa estar conectado antes de iniciar a fila.');
    }

    this.ignoreScheduleLimits = options?.ignoreScheduleLimits ?? true;
    this.currentUserId = options?.userId;
    this.isTrialUser = false;

    if (this.currentUserId) {
      try {
        const u = await userService.getUserById(this.currentUserId);
        if (u && u.is_trial) {
          this.isTrialUser = true;
          const postsToday = storage.getPostsCountToday(this.currentUserId);
          const TRIAL_LIMIT = 50;
          if (postsToday >= TRIAL_LIMIT) {
            throw new Error(`[Proteção Anti-Burn de Chips] Limite de segurança de 50 disparos/dia do período de teste atingido (${postsToday}/${TRIAL_LIMIT}). Ative a licença oficial Admin para disparos ilimitados.`);
          }
        }
      } catch (err: any) {
        if (err.message?.includes('Anti-Burn')) throw err;
      }
    }

    let queue = storage.getQueue(this.currentUserId);

    // Se houver itens na fila rejeitados anteriormente por restrição de horário de lista, reseta para pendente
    let hasReset = false;
    for (const q of queue) {
      if (q.status === 'rejected' && q.errorMessage && (q.errorMessage.includes('Programacao') || q.errorMessage.includes('Horario') || q.errorMessage.includes('Cooldown'))) {
        q.status = 'pending';
        q.errorMessage = undefined;
        hasReset = true;
      }
    }
    if (hasReset) {
      storage.saveQueue(queue);
    }

    // Se a fila estiver vazia ou sem pendentes, tenta montar automaticamente com os grupos aprovados
    if (queue.length === 0 || !queue.some((q) => q.status === 'pending')) {
      this.addLog('info', 'Fila pendente vazia. Montando fila automatica com grupos aptos...');
      queue = await this.buildQueue();
    }

    const pendingItems = queue.filter((q) => q.status === 'pending' && q.canPost);
    if (pendingItems.length === 0) {
      throw new Error('Nenhum item pendente para envio na fila.');
    }

    const config = storage.getConfig();

    this.status = 'running';
    this.isCancelled = false;
    this.isPaused = false;
    this.totalQueue = pendingItems.length;
    this.processedCount = 0;
    this.approvedCount = 0;
    this.rejectedCount = 0;

    this.addLog('info', `Iniciando execucao da fila (${pendingItems.length} publicacoes). Modo: ${config.safety.dryRun ? 'SIMULACAO' : 'PRODUCAO REAL'}`);

    this.processLoop(pendingItems).catch((err) => {
      this.status = 'error';
      this.addLog('error', `Erro critico na execucao da fila: ${err.message}`);
    });
  }

  public stop(): void {
    if (this.status === 'running' || this.status === 'paused') {
      this.isCancelled = true;
      this.status = 'idle';
      this.currentGroupName = undefined;
      this.countdownSeconds = 0;
      this.addLog('warn', 'Fila interrompida pelo usuario.');
    }
  }

  public pause(): void {
    if (this.status === 'running') {
      this.isPaused = true;
      this.status = 'paused';
      this.addLog('warn', 'Fila pausada.');
    }
  }

  public resume(): void {
    if (this.status === 'paused') {
      this.isPaused = false;
      this.status = 'running';
      this.addLog('info', 'Fila retomada.');
    }
  }

  private async processLoop(items: QueueItem[]): Promise<void> {
    const config = storage.getConfig();

    for (let i = 0; i < items.length; i++) {
      if (this.isCancelled) break;

      while (this.isPaused && !this.isCancelled) {
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (this.isCancelled) break;

      const item = items[i];
      this.currentGroupName = item.groupName;
      this.processedCount = i + 1;

      storage.updateQueueItem(item.id, { status: 'processing' });
      this.addLog('info', `[${i + 1}/${items.length}] Processando grupo: "${item.groupName}"...`);

      // Checa agendamento por lista (Fins de semana, dias úteis, horários)
      if (!this.ignoreScheduleLimits) {
        const scheduleCheck = this.isGroupScheduleActive(item.groupId);
        if (!scheduleCheck.active) {
          this.addLog('warn', `[AGENDAMENTO] Pulado "${item.groupName}": ${scheduleCheck.reason}`);
          storage.updateQueueItem(item.id, { status: 'rejected', errorMessage: scheduleCheck.reason });
          this.rejectedCount++;
          continue;
        }
      } else {
        this.addLog('info', `[DISPARO MANUAL] Preparando envio para "${item.groupName}"...`);
      }

      // Checa limite diário (com proteção anti-burn de chip para contas em modo teste)
      const effectiveMaxPosts = this.isTrialUser ? 50 : config.safety.maxPostsPerDay;
      const postsToday = storage.getPostsCountToday(this.currentUserId);
      if (postsToday >= effectiveMaxPosts) {
        const msg = this.isTrialUser
          ? `[Proteção Anti-Burn de Chips] Limite de segurança de 50 envios/dia atingido no período de teste. Fila pausada. Faça o upgrade para a licença Admin oficial para disparos ilimitados!`
          : `Limite diario atingido (${postsToday}/${config.safety.maxPostsPerDay}). Fila pausada.`;
        this.addLog('warn', msg);
        break;
      }

      // Checa cooldown
      const lastPost = storage.getLastPostForGroup(item.groupId);
      if (lastPost) {
        const diffDays = (Date.now() - new Date(lastPost.timestamp).getTime()) / (1000 * 60 * 60 * 24);
        if (diffDays < config.safety.cooldownDaysPerGroup) {
          this.addLog('warn', `Pulado: "${item.groupName}" ja recebeu post ha ${diffDays.toFixed(1)} dias.`);
          storage.updateQueueItem(item.id, { status: 'rejected', errorMessage: 'Cooldown ativo' });
          this.rejectedCount++;
          continue;
        }
      }

      const promoList = (item.promotions && item.promotions.length > 0)
        ? item.promotions
        : (item.generatedMessage ? [{ promotionId: item.promotionId || '', promotionTitle: item.promotionTitle || '', promotionLink: item.promotionLink || '', message: item.generatedMessage }] : []);

      if (config.safety.dryRun) {
        // Simulação da sequência completa no grupo
        this.addLog('info', `[SIMULACAO] Iniciando sequencia de ${promoList.length} postagens no grupo "${item.groupName}"...`);
        for (let pIdx = 0; pIdx < promoList.length; pIdx++) {
          if (this.isCancelled) break;
          const p = promoList[pIdx];
          this.addLog('info', `[SIMULACAO ${pIdx + 1}/${promoList.length}] Postando "${p.promotionTitle}" em "${item.groupName}":\n"${p.message}"`);

          storage.addHistoryEntry({
            timestamp: new Date().toISOString(),
            groupId: item.groupId,
            groupName: item.groupName,
            promotionId: p.promotionId,
            promotionTitle: p.promotionTitle,
            promotionLink: p.promotionLink,
            status: 'simulated',
            reason: item.reason,
            messageContent: p.message,
          });

          storage.incrementPromotionStats(p.promotionId);

          // Pausa suave de simulação entre mensagens da sequência
          if (pIdx < promoList.length - 1) {
            await new Promise((r) => setTimeout(r, 1000));
          }
        }

        storage.updateQueueItem(item.id, {
          status: 'simulated',
          sentCount: promoList.length,
          processedAt: new Date().toISOString(),
        });
        this.approvedCount++;

        storage.addNotification(
          'publication',
          `Sequencia Simulada: ${item.groupName}`,
          `Todos os ${promoList.length} links foram simulados com sucesso no grupo "${item.groupName}".`,
          { groupId: item.groupId, groupName: item.groupName, count: promoList.length, status: 'simulated' }
        );
      } else {
        // Envio Real no WhatsApp da Sequência
        try {
          this.addLog('info', `Iniciando envio real da sequencia de ${promoList.length} links no grupo "${item.groupName}"...`);
          let successfulSubSends = 0;

          for (let pIdx = 0; pIdx < promoList.length; pIdx++) {
            if (this.isCancelled) break;
            while (this.isPaused && !this.isCancelled) {
              await new Promise((r) => setTimeout(r, 1000));
            }

            const p = promoList[pIdx];
            this.addLog('info', `[Link ${pIdx + 1}/${promoList.length}] Enviando "${p.promotionTitle}" para "${item.groupName}"...`);

            await whatsapp.sendGroupMessage(item.groupId, p.message);
            successfulSubSends++;

            storage.addHistoryEntry({
              timestamp: new Date().toISOString(),
              groupId: item.groupId,
              groupName: item.groupName,
              promotionId: p.promotionId,
              promotionTitle: p.promotionTitle,
              promotionLink: p.promotionLink,
              status: 'sent',
              reason: item.reason,
              messageContent: p.message,
            });

            storage.incrementPromotionStats(p.promotionId);

            // Pausa humana e segura entre links DENTRO do mesmo grupo (5 a 8 segundos)
            if (pIdx < promoList.length - 1 && !this.isCancelled) {
              const intraDelay = config.safety.intraGroupDelaySeconds || 6;
              for (let d = intraDelay; d > 0; d--) {
                if (this.isCancelled) break;
                await new Promise((r) => setTimeout(r, 1000));
              }
            }
          }

          this.addLog('success', `Sequencia completa de ${successfulSubSends} links divulgada com sucesso no grupo "${item.groupName}".`);

          storage.updateQueueItem(item.id, {
            status: 'posted',
            sentCount: successfulSubSends,
            processedAt: new Date().toISOString(),
          });
          this.approvedCount++;

          storage.addNotification(
            'publication',
            `Sequencia Publicada: ${item.groupName}`,
            `Todos os ${successfulSubSends} links foram postados com sucesso no grupo "${item.groupName}".`,
            { groupId: item.groupId, groupName: item.groupName, count: successfulSubSends, status: 'sent' }
          );
        } catch (err: any) {
          this.addLog('error', `Falha ao postar sequencia no grupo "${item.groupName}": ${err.message}`);
          storage.updateQueueItem(item.id, { status: 'failed', errorMessage: err.message });
          this.rejectedCount++;

          storage.addHistoryEntry({
            timestamp: new Date().toISOString(),
            groupId: item.groupId,
            groupName: item.groupName,
            promotionId: item.promotionId || null,
            promotionTitle: item.promotionTitle || null,
            promotionLink: item.promotionLink || null,
            status: 'failed',
            reason: `Erro: ${err.message}`,
          });

          storage.addNotification(
            'error',
            `Falha no Envio: ${item.groupName}`,
            `Nao foi possivel postar no grupo: ${err.message}`,
            { groupId: item.groupId, groupName: item.groupName, status: 'failed', error: err.message }
          );
        }
      }

      // Intervalo humano anti-bloqueio entre envios
      if (i < items.length - 1 && !this.isCancelled) {
        const minSec = Math.max(10, config.safety.minDelaySeconds);
        const maxSec = Math.max(minSec, config.safety.maxDelaySeconds);
        const delaySec = Math.floor(Math.random() * (maxSec - minSec + 1)) + minSec;

        this.addLog('info', `Pausa de seguranca anti-ban: aguardando ${delaySec} segundos para o proximo envio...`);

        for (let s = delaySec; s > 0; s--) {
          if (this.isCancelled) break;
          while (this.isPaused && !this.isCancelled) {
            await new Promise((r) => setTimeout(r, 1000));
          }
          this.countdownSeconds = s;
          await new Promise((r) => setTimeout(r, 1000));
        }
        this.countdownSeconds = 0;

        // Pausa estendida a cada 5 envios para resetar metricas de flood da Meta
        if (this.approvedCount > 0 && this.approvedCount % 5 === 0 && i < items.length - 1 && !this.isCancelled) {
          const restSec = Math.floor(Math.random() * 60) + 120; // 120s a 180s
          this.addLog('info', `[COMPLIANCE META] Pausa estrategica de descanso (${restSec}s) a cada 5 envios para simular comportamento humano organico.`);
          for (let r = restSec; r > 0; r--) {
            if (this.isCancelled) break;
            while (this.isPaused && !this.isCancelled) {
              await new Promise((res) => setTimeout(res, 1000));
            }
            this.countdownSeconds = r;
            await new Promise((res) => setTimeout(res, 1000));
          }
          this.countdownSeconds = 0;
        }
      }
    }

    if (!this.isCancelled) {
      this.status = 'completed';
      this.currentGroupName = undefined;
      this.addLog('success', `Fila de publicacoes finalizada. Sucessos: ${this.approvedCount} | Falhas/Pulados: ${this.rejectedCount}`);
      storage.addNotification(
        'system',
        'Ciclo de Publicacoes Finalizado',
        `Execucao concluida: ${this.approvedCount} mensagens publicadas com sucesso e ${this.rejectedCount} com erro ou restricoes.`,
        { approved: this.approvedCount, rejected: this.rejectedCount }
      );
      AlertNotificationService.notifyQueueFinished(this.approvedCount, this.rejectedCount).catch(() => {});
    }
  }
}

export const automation = new AutomationEngine();
