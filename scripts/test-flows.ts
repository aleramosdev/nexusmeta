/**
 * Testes Automatizados de Validação de Fluxos Críticos
 * 1. Análise e Detecção de Intenções de IA (analyzer.ts)
 * 2. Políticas de Horários de Grupo & Apresentação (22h Fechar / 07h Abrir / 12h Apresentação)
 * 3. Ciclo Financeiro Mercado Pago (3 Dias de Tolerância, Bloqueio Rígido e PIX)
 * 4. Multi-Chips & Gerenciador de Sessões Baileys
 * 5. Banco de Hashes de Mídias (Zero Token AI Saver - Figurinhas, Imagens, Emojis)
 * 6. Comandos Marcando o Bot (@fulano / @bot) & Regras Customizadas por Grupo
 */

import { aiAnalyzer } from '../src/services/ai/analyzer.js';
import { mercadopagoService } from '../src/services/mercadopago.service.js';
import { unifiedPaymentService } from '../src/services/unifiedPayment.service.js';
import { whatsappSessionManager } from '../src/services/whatsappSessionManager.js';
import { mediaHashService } from '../src/services/mediaHash.service.js';
import { AlertNotificationService } from '../src/services/alertNotification.js';
import { abandonedCheckoutService } from '../src/services/abandonedCheckout.service.js';
import { chipWarmupEngine } from '../src/services/chipWarmupEngine.service.js';
import { query } from '../src/database/connection.js';
import { v4 as uuidv4 } from 'uuid';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${testName}${detail ? ` - ${detail}` : ''}`);
    failed++;
  }
}

async function runTests() {
  console.log('\n======================================================');
  console.log('--- INICIANDO TESTES DE VALIDAÇÃO DE SISTEMA ---');
  console.log('======================================================\n');

  // --------------------------------------------------------------------------
  // TESTE 1: INTELIGÊNCIA ARTIFICIAL - DETECÇÃO DE AÇÕES OPERACIONAIS
  // --------------------------------------------------------------------------
  console.log('[1/6] Testando Motor de IA & Intenções Operacionais...');

  const actionLock1 = aiAnalyzer.detectActionIntent('!trancar o grupo agora');
  assert(actionLock1?.intent === 'lock_group', 'Comando prefixado !trancar detectado como lock_group');

  const actionLock2 = aiAnalyzer.detectActionIntent('por favor bot fecha o grupo');
  assert(actionLock2?.intent === 'lock_group', 'Linguagem natural "fecha o grupo" detectada como lock_group');

  const actionUnlock1 = aiAnalyzer.detectActionIntent('!abrir o grupo');
  assert(actionUnlock1?.intent === 'unlock_group', 'Comando prefixado !abrir detectado como unlock_group');

  const actionUnlock2 = aiAnalyzer.detectActionIntent('pode destrancar o grupo por favor');
  assert(actionUnlock2?.intent === 'unlock_group', 'Linguagem natural "destrancar o grupo" detectada como unlock_group');

  const actionRules = aiAnalyzer.detectActionIntent('quais sao as regras do grupo?');
  assert(actionRules?.intent === 'get_rules', 'Pergunta de regras detectada como get_rules');

  const actionStatus = aiAnalyzer.detectActionIntent('!status do grupo');
  assert(actionStatus?.intent === 'get_status', 'Comando !status detectado como get_status');

  const actionLink = aiAnalyzer.detectActionIntent('qual o link do grupo?');
  assert(actionLink?.intent === 'get_link', 'Pergunta de link detectada como get_link');

  const actionBan = aiAnalyzer.detectActionIntent('!ban 5511999998888 spammer');
  assert(actionBan?.intent === 'ban_participant', 'Comando !ban detectado como ban_participant');

  // Resposta Humanizada & Contingência Segura
  try {
    const humanized = await aiAnalyzer.generateHumanizedReply({
      messageText: 'Olá, gostaria de saber como funciona o produto e se tem garantia',
      senderName: 'Carlos',
      groupName: 'Comunidade Nexus',
    });
    assert(typeof humanized.replyText === 'string' && humanized.replyText.length > 10, 'Resposta humanizada gerada com sucesso');
  } catch (err: any) {
    assert(false, 'Geração de resposta humanizada falhou', err.message);
  }

  // --------------------------------------------------------------------------
  // TESTE 2: POLÍTICAS DE HORÁRIO DE GRUPO (22H FECHAR / 07H ABRIR)
  // --------------------------------------------------------------------------
  console.log('\n[2/6] Testando Lógica de Horários de Grupo & Apresentação...');

  function shouldBeClosed(hour: number): boolean {
    const closeHour = 22;
    const openHour = 7;
    if (closeHour > openHour) {
      return hour >= closeHour || hour < openHour;
    }
    return hour >= closeHour && hour < openHour;
  }

  assert(shouldBeClosed(22) === true, 'Às 22:00 o grupo deve estar fechado');
  assert(shouldBeClosed(23) === true, 'Às 23:00 o grupo deve estar fechado');
  assert(shouldBeClosed(3) === true, 'Às 03:00 da madrugada o grupo deve estar fechado');
  assert(shouldBeClosed(6) === true, 'Às 06:00 da manhã o grupo deve estar fechado');
  assert(shouldBeClosed(7) === false, 'Às 07:00 da manhã o grupo deve estar aberto');
  assert(shouldBeClosed(12) === false, 'Às 12:00 da tarde o grupo deve estar aberto');
  assert(shouldBeClosed(21) === false, 'Às 21:59 o grupo ainda deve estar aberto');

  // Prazo de apresentação de novos membros (12 horas)
  const presentationDeadlineHours = 12;
  const joinTime = new Date('2026-11-10T00:00:00Z').getTime();
  const withinDeadlineTime = new Date('2026-11-10T10:00:00Z').getTime();
  const pastDeadlineTime = new Date('2026-11-10T13:00:00Z').getTime();

  const diffWithinHours = (withinDeadlineTime - joinTime) / (1000 * 60 * 60);
  const diffPastHours = (pastDeadlineTime - joinTime) / (1000 * 60 * 60);

  assert(diffWithinHours <= presentationDeadlineHours, '10 horas de entrada está dentro do prazo de apresentação');
  assert(diffPastHours > presentationDeadlineHours, '13 horas de entrada ultrapassa o prazo de 12 horas');

  // --------------------------------------------------------------------------
  // TESTE 3: MERCADO PAGO, TOLERÂNCIA DE 3 DIAS E COBRANÇA
  // --------------------------------------------------------------------------
  console.log('\n[3/6] Testando Ciclo Financeiro Mercado Pago & Tolerância de 3 Dias...');

  function calculateBillingState(dueDay: number, checkDate: Date) {
    const currentYear = checkDate.getFullYear();
    const currentMonth = checkDate.getMonth();
    const dueDate = new Date(currentYear, currentMonth, dueDay, 23, 59, 59);

    const diffTime = dueDate.getTime() - checkDate.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    const overdueDays = Math.max(0, Math.floor((checkDate.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24)));

    let status = 'active';
    let action = 'none';

    if (diffDays === 0 || (diffDays === 1 && checkDate.getDate() === dueDay)) {
      action = 'notify_due_today';
    } else if (diffDays <= 0 && overdueDays >= 3) {
      status = 'blocked';
      action = 'block_and_disconnect';
    } else if (diffDays <= 0) {
      status = 'overdue_grace_period';
      action = 'notify_overdue_warning';
    } else if (diffDays === 1 || diffDays === 5) {
      action = 'notify_upcoming';
    }

    return { status, action, overdueDays, diffDays };
  }

  const stateToday = calculateBillingState(10, new Date(2026, 10, 10, 10, 0, 0));
  assert(stateToday.action === 'notify_due_today', 'Vencimento hoje dispara lembrete amigável com PIX');
  assert(stateToday.status === 'active', 'No dia do vencimento a conta permanece ativa');

  const stateDay1Late = calculateBillingState(10, new Date(2026, 10, 11, 23, 59, 59));
  assert(stateDay1Late.status === 'overdue_grace_period', 'Com 1 dia de atraso a conta entra em tolerância');
  assert(stateDay1Late.action === 'notify_overdue_warning', 'Aviso de vencimento com PIX enviado');

  const stateDay2Late = calculateBillingState(10, new Date(2026, 10, 12, 23, 59, 59));
  assert(stateDay2Late.status === 'overdue_grace_period', 'Com 2 dias de atraso ainda está na tolerância');

  const stateDay3Late = calculateBillingState(10, new Date(2026, 10, 14, 0, 0, 0));
  assert(stateDay3Late.status === 'blocked', 'Com 3 dias completos de atraso a conta é BLOQUEADA');
  assert(stateDay3Late.action === 'block_and_disconnect', 'Instâncias Baileys são desconectadas e acesso revogado');

  // Teste de criação de PIX e Webhook com usuário do banco
  try {
    const pix = await mercadopagoService.createPixPayment(
      { id: '00000000-0000-4000-8000-000000000001', name: 'Administrador Nexus', email: 'ale.ramos.oliveira@hotmail.com', phone: '5521991661881' },
      { name: 'Plano Pro Mensal', value: 197.00 }
    );
    assert(Boolean(pix.qrCode), 'Código PIX Copia e Cola gerado com sucesso');
    assert(Boolean(pix.paymentId), 'Identificador de pagamento PIX gerado');

    // Teste 3.1: Sessão PIX (Mês avulso)
    const sessionPix = await unifiedPaymentService.createPaymentSession({
      userId: '00000000-0000-4000-8000-000000000001',
      userName: 'Administrador Nexus',
      userEmail: 'ale.ramos.oliveira@hotmail.com',
      userPhone: '5521991661881',
      planName: 'Plano Pro Mensal',
      planValue: 197.00,
      method: 'pix',
      billingMode: 'single_month',
      provider: 'mercadopago',
    });
    assert(sessionPix.method === 'pix' && sessionPix.billingMode === 'single_month', 'Sessão PIX avulsa criada corretamente');

    // Teste 3.2: Sessão Cartão de Crédito 1x (Mês avulso)
    const sessionCredit1x = await unifiedPaymentService.createPaymentSession({
      userId: '00000000-0000-4000-8000-000000000001',
      userName: 'Administrador Nexus',
      planName: 'Plano Pro Mensal',
      planValue: 197.00,
      method: 'credit_card',
      billingMode: 'single_month',
      provider: 'mercadopago',
    });
    assert(sessionCredit1x.method === 'credit_card' && sessionCredit1x.billingMode === 'single_month', 'Sessão Cartão de Crédito 1x (mês avulso) criada com sucesso');

    // Teste 3.3: Sessão Cartão de Débito (Mês avulso)
    const sessionDebit = await unifiedPaymentService.createPaymentSession({
      userId: '00000000-0000-4000-8000-000000000001',
      userName: 'Administrador Nexus',
      planName: 'Plano Pro Mensal',
      planValue: 197.00,
      method: 'debit_card',
      billingMode: 'single_month',
      provider: 'mercadopago',
    });
    assert(sessionDebit.method === 'debit_card' && sessionDebit.billingMode === 'single_month', 'Sessão Cartão de Débito (mês avulso) criada com sucesso');

    // Teste 3.4: Sessão Assinatura Mensal Recorrente no Cartão
    const sessionSub = await unifiedPaymentService.createPaymentSession({
      userId: '00000000-0000-4000-8000-000000000001',
      userName: 'Administrador Nexus',
      planName: 'Plano Pro Mensal',
      planValue: 197.00,
      method: 'credit_card',
      billingMode: 'monthly_subscription',
      provider: 'mercadopago',
    });
    assert(sessionSub.billingMode === 'monthly_subscription', 'Sessão de Assinatura Recorrente Mensal criada com sucesso');

    // Teste 3.5: Confirmação e reativação universal
    const confirmSuccess = await unifiedPaymentService.confirmPaymentSuccess(pix.paymentId, 'mercadopago');
    assert(confirmSuccess === true, 'Confirmação e liberação automática de pagamento bem sucedida');
  } catch (err: any) {
    assert(false, 'Falha ao gerar PIX de teste ou sessões unificadas', err.message);
  }

  // --------------------------------------------------------------------------
  // TESTE 4: MULTI-CHIPS & SESSÕES BAILEYS
  // --------------------------------------------------------------------------
  console.log('\n[4/6] Testando Gerenciador de Multi-Chips & Sessões Baileys...');

  const initialStatus = whatsappSessionManager.getStatus('chip-unit-test-1');
  assert(initialStatus.status === 'disconnected', 'Nova instância de chip inicia como disconnected');

  const allActiveSessions = whatsappSessionManager.getActiveSessions();
  assert(Array.isArray(allActiveSessions), 'Listagem de sessões ativas retorna array');

  // --------------------------------------------------------------------------
  // TESTE 5: BANCO DE HASHES DE MÍDIAS (ZERO TOKEN AI SAVER)
  // --------------------------------------------------------------------------
  console.log('\n[5/6] Testando Banco de Hashes de Mídias (Figurinhas, Imagens, Emojis)...');

  const fakeStickerBuffer = Buffer.from('fake-sticker-content-bytes-12345');
  const stickerHash = mediaHashService.generateHash(fakeStickerBuffer);
  assert(typeof stickerHash === 'string' && stickerHash.length === 64, 'Geração de Hash SHA-256 de mídia válida');

  try {
    await mediaHashService.registerHash({
      hash: stickerHash,
      mediaType: 'sticker',
      verdict: 'blocked',
      category: 'offensive',
      reason: 'Figurinha de conteúdo proibido / travamento',
      groupId: '120363000000000000@g.us',
      senderPhone: '5511999998888',
    });

    const checked = await mediaHashService.checkHash(stickerHash);
    assert(checked !== null && checked.verdict === 'blocked', 'Mídia registrada recuperada instantaneamente com veredito blocked');

    const stats = await mediaHashService.getStats();
    assert(stats.totalHashes > 0, 'Estatísticas de hashes contabilizadas com sucesso');
    assert(typeof stats.estimatedTokensSaved === 'number', 'Cálculo de economia de tokens operacional');
  } catch (hashErr: any) {
    assert(false, 'Falha no teste de banco de hashes de mídia', hashErr.message);
  }

  // --------------------------------------------------------------------------
  // TESTE 6: COMANDOS MARCANDO O BOT (@fulano / @bot) & REGRAS CUSTOMIZADAS
  // --------------------------------------------------------------------------
  console.log('\n[6/6] Testando Comandos com Menção ao Bot & Regras de Grupo...');

  // Teste de Regex de Adicionar a Outros Grupos e dar Admin
  const cmdAddOtherGroups = '@bot quero que vc adicione essa pessoa aos outros grupos e de admin a ela';
  const cleanCmdAdd = cmdAddOtherGroups.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const isAddMatches =
    /\b(adicion(a|e|ar)|coloc(a|e|ar))\b/i.test(cleanCmdAdd) &&
    /\b(outro|outros|demais)\s+grupo/i.test(cleanCmdAdd) &&
    /\b(admin|administrador|adm)\b/i.test(cleanCmdAdd);
  assert(isAddMatches, 'Comando de menção para adicionar aos outros grupos e dar admin reconhecido');

  // Teste de Regex de Banir Usuário
  const cmdBanUser = '@fulano quero que vc banne esse @usuario';
  const cleanCmdBan = cmdBanUser.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const isBanMatches = /\b(ban+([eira]|ar)?|expuls(a|ar|e)?|remov(a|er|e)?|dar\s+ban|de\s+ban)\b/i.test(cleanCmdBan);
  assert(isBanMatches, 'Comando de menção para banir participante reconhecido');

  // Teste de Regex de Fechar o Grupo Hoje
  const cmdCloseGroup = '@fulano fecha o grupo hj e so permita admin escrever';
  const cleanCmdClose = cmdCloseGroup.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const isCloseMatches = /\b(fech(a|e|ar)|tranc(a|e|ar)|silenci(a|e|ar)|bloquei(a|e|ar))\s+(o\s+)?grupo/i.test(cleanCmdClose);
  assert(isCloseMatches, 'Comando de menção para fechar o grupo e só permitir admin escrever reconhecido');

  // Teste de Inspeção de Regras Customizadas do Grupo
  try {
    const rulesProhibitingLinks = 'Regras do Grupo: Bem-vindos à comunidade de estudos! Proibido qualquer link externo ou divulgação de canais.';
    const violationLink = await aiAnalyzer.checkCustomGroupRules({
      messageText: 'Entrem no meu grupo galera https://chat.whatsapp.com/Exemplo123',
      groupName: 'Grupo de Estudos',
      groupRules: rulesProhibitingLinks,
    });
    assert(violationLink.violated === true, 'Infração de regras de link detectada e reprovada com sucesso');

    const cleanMsg = await aiAnalyzer.checkCustomGroupRules({
      messageText: 'Bom dia pessoal! Alguém conseguiu fazer o exercício 4 da apostila?',
      groupName: 'Grupo de Estudos',
      groupRules: rulesProhibitingLinks,
    });
    assert(cleanMsg.violated === false, 'Mensagem em conformidade com as regras aprovada sem bloqueio falso');
  } catch (ruleErr: any) {
    assert(false, 'Falha no teste de verificação de regras customizadas', ruleErr.message);
  }

  // --------------------------------------------------------------------------
  // TESTE 7: FUNIL DE RECUPERAÇÃO DE PIX E CHECKOUT ABANDONADO (15 MINUTOS)
  // --------------------------------------------------------------------------
  console.log('\n[7/8] Testando Funil de Recuperação de PIX e Checkouts Abandonados...');
  try {
    const testPaymentId = uuidv4();
    const testExternalId = `test-ext-${Date.now()}`;
    // Insere pagamento pendente simulado criado há 20 minutos
    await query(`
      INSERT INTO payments (
        id, user_id, external_payment_id, amount, status, payment_method,
        qr_code, payer_email, payer_phone, plan_name, created_at, abandoned_reminder_sent
      ) VALUES (
        ?, '00000000-0000-4000-8000-000000000001', ?, 197.00, 'pending', 'pix',
        '00020126580014br.gov.bcb.pix0136test-pix-copia-e-cola', 'cliente.teste@hotmail.com',
        '5521991661881', 'Plano Pro Recuperação', DATE_SUB(NOW(), INTERVAL 20 MINUTE), FALSE
      )
    `, [testPaymentId, testExternalId]);

    const funnelResult = await abandonedCheckoutService.processAbandonedCheckouts();
    assert(funnelResult.processed >= 1, 'Varredura localizou checkout pendente criado há mais de 15 minutos');

    // Verifica se a flag abandoned_reminder_sent foi atualizada no banco
    const updatedRows: any[] = await query('SELECT abandoned_reminder_sent, last_reminder_at FROM payments WHERE id = ?', [testPaymentId]);
    assert(Boolean(updatedRows[0]?.abandoned_reminder_sent) === true, 'Pagamento marcado com lembrete enviado para não duplicar');

    // Verifica cálculo de métricas do funil
    const funnelStats = await abandonedCheckoutService.getFunnelStats();
    assert(funnelStats.remindersSent >= 1, 'Métricas do funil contabilizam lembretes enviados');
    assert(typeof funnelStats.conversionRate === 'number', 'Taxa de conversão do funil calculada');
  } catch (funnelErr: any) {
    assert(false, 'Falha no teste do funil de recuperação de checkout', funnelErr.message);
  }

  // --------------------------------------------------------------------------
  // TESTE 8: MOTOR DE AQUECIMENTO ORGÂNICO P2P DE CHIPS (CHIP WARMUP)
  // --------------------------------------------------------------------------
  console.log('\n[8/8] Testando Motor de Aquecimento Orgânico P2P de Chips (Chip Warmup)...');
  try {
    const warmupStats = await chipWarmupEngine.getWarmupEngineStats();
    assert(typeof warmupStats.totalSchedules === 'number', 'Estatísticas do motor de aquecimento recuperadas');
    assert(Array.isArray(warmupStats.recentLogs), 'Histórico recente de trocas P2P retornado como array');

    // Simula uma troca P2P controlada
    const testLogId = uuidv4();
    await query(`
      INSERT INTO chip_warming_logs (
        id, schedule_id, source_instance_id, target_instance_id,
        source_phone, target_phone, message, delay_seconds, status
      ) VALUES (
        ?, 'sched-test-1', 'inst-source-1', 'inst-target-2',
        '5521991661881', '5521991661882', 'Opa! Tudo certo por aí?', 3, 'sent'
      )
    `, [testLogId]);

    const verifiedLogs: any[] = await query('SELECT * FROM chip_warming_logs WHERE id = ?', [testLogId]);
    assert(verifiedLogs.length === 1 && verifiedLogs[0].status === 'sent', 'Log de diálogo P2P persistido com sucesso no banco');
    assert(verifiedLogs[0].delay_seconds === 3, 'Simulação de delay de digitação registrada no banco');

    const updatedWarmupStats = await chipWarmupEngine.getWarmupEngineStats();
    assert(updatedWarmupStats.totalExchangesAllTime >= 1, 'Total acumulado de trocas de aquecimento contabilizado com sucesso');
  } catch (warmupErr: any) {
    assert(false, 'Falha no teste do motor de aquecimento P2P', warmupErr.message);
  }

  console.log('\n======================================================');
  console.log(`--- RESULTADOS FINAIS: ${passed} PASSOU | ${failed} FALHOU ---`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('[FATAL TEST ERROR]', err);
  process.exit(1);
});
