import { v4 as uuidv4 } from 'uuid';
import { automationRepository } from '../../repositories/automationRepository.js';
import { resilientFetch } from '../../shared/resilience/httpResilience.js';
import { fridayEngine } from '../ai/fridayEngine.js';
import { logService } from '../audit/logService.js';
import { realtimeHub } from '../audit/realtimeHub.js';
import { isSafePublicHttpUrl, isSafeRegexPattern } from '../security/urlSafety.js';
import { universalHashService } from '../security/universalHashService.js';
import { botSafetyGuardService } from '../whatsapp/botSafetyGuardService.js';
import { moderationEngine } from '../whatsapp/moderationEngine.js';
import { omnichannelService } from '../omnichannel/omnichannelService.js';
import { sendQueue } from '../whatsapp/sendQueue.js';
import { sessionManager } from '../whatsapp/sessionManager.js';

export type WorkflowNodeCategory = 'trigger' | 'logic' | 'whatsapp' | 'ai' | 'security' | 'integration';

export interface WorkflowNode {
  id: string;
  type: string;
  label: string;
  category: WorkflowNodeCategory;
  x: number;
  y: number;
  config: Record<string, any>;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: 'output' | 'true' | 'false';
}

export interface WorkflowNodeLog {
  nodeId: string;
  nodeLabel: string;
  nodeType: string;
  status: 'ok' | 'error' | 'skipped';
  durationMs: number;
  output?: any;
  error?: string;
}

export const WORKFLOW_NODE_CATALOG = [
  // TRIGGERS
  { type: 'trigger.whatsapp_message', category: 'trigger', label: 'Quando Receber Mensagem', defaultConfig: { containsText: '' } },
  { type: 'trigger.member_join', category: 'trigger', label: 'Quando Membro Entrar / Aceito', defaultConfig: {} },
  { type: 'trigger.join_request', category: 'trigger', label: 'Quando Solicitar Entrada', defaultConfig: {} },
  { type: 'trigger.command', category: 'trigger', label: 'Quando Comando Executado', defaultConfig: { commandKey: '' } },
  { type: 'trigger.review_needed', category: 'trigger', label: 'Quando Bot Ficar em Dúvida', defaultConfig: {} },
  { type: 'trigger.blacklist_hit', category: 'trigger', label: 'Quando Lista Negra / DDI Bater', defaultConfig: {} },
  { type: 'trigger.webhook_inbound', category: 'trigger', label: 'Quando Webhook Externo Chegar', defaultConfig: {} },
  { type: 'trigger.payment_updated', category: 'trigger', label: 'Quando Pagamento Atualizar', defaultConfig: {} },
  { type: 'trigger.schedule_interval', category: 'trigger', label: 'Agendamento Periódico (Cron)', defaultConfig: { everyMinutes: 60 } },
  // LOGIC
  { type: 'condition.if', category: 'logic', label: 'Condição IF (Verdadeiro / Falso)', defaultConfig: { field: 'text', operator: 'contains', value: '' } },
  { type: 'delay.wait', category: 'logic', label: 'Aguardar (Delay Humano)', defaultConfig: { seconds: 3 } },
  { type: 'transform.template', category: 'logic', label: 'Montar Variável / Texto', defaultConfig: { varName: 'customText', template: 'Olá {{senderName}}, bem-vindo ao {{groupName}}!' } },
  // WHATSAPP
  { type: 'wa.send_text', category: 'whatsapp', label: 'Enviar Mensagem Humanizada', defaultConfig: { target: 'group', customJid: '', message: 'Olá {{senderName}}!' } },
  { type: 'wa.approve_join', category: 'whatsapp', label: 'Aprovar Entrada Pendente', defaultConfig: {} },
  { type: 'wa.kick_member', category: 'whatsapp', label: 'Expulsar Participante', defaultConfig: { reason: 'Removido por automação n8n' } },
  { type: 'wa.lock_group', category: 'whatsapp', label: 'Fechar Grupo (Somente Admins)', defaultConfig: {} },
  { type: 'wa.unlock_group', category: 'whatsapp', label: 'Abrir Grupo (Todos Falam)', defaultConfig: {} },
  // IA
  { type: 'ai.ask', category: 'ai', label: 'Chamar Agente IA (BYOK)', defaultConfig: { systemPrompt: 'Responda educadamente em PT-BR sem emojis.', promptTemplate: 'Analise esta mensagem de {{senderName}}: {{text}}' } },
  // SEGURANCA
  { type: 'security.add_blacklist', category: 'security', label: 'Adicionar à Lista Negra Universal', defaultConfig: { reason: 'Bloqueado via fluxo n8n' } },
  { type: 'security.add_whitelist', category: 'security', label: 'Adicionar à Lista Branca Universal', defaultConfig: { reason: 'Liberado via fluxo n8n' } },
  { type: 'security.create_review', category: 'security', label: 'Enviar para Revisão Manual Admins', defaultConfig: { reason: 'Verificação automática solicitada pelo fluxo' } },
  // INTEGRACOES
  { type: 'http.request', category: 'integration', label: 'HTTP Request (API Externa / Planilha)', defaultConfig: { method: 'POST', url: 'https://', bodyTemplate: '{"event":"{{triggerType}}","sender":"{{senderName}}","group":"{{groupName}}","text":"{{text}}"}' } },
  { type: 'omnichannel.send_telegram', category: 'integration', label: 'Enviar p/ Telegram (Omnichannel)', defaultConfig: { channelId: '', chatId: '', message: '[NexusWA] {{senderName}}: {{text}}' } },
  { type: 'omnichannel.send_discord', category: 'integration', label: 'Enviar Embed p/ Discord', defaultConfig: { channelId: '', title: 'Alerta NexusWA', message: '{{senderName}} em {{groupName}}: {{text}}' } },
  { type: 'log.audit', category: 'integration', label: 'Registrar nos Logs Gerais', defaultConfig: { title: 'Fluxo n8n executado para {{senderName}}' } },
];

export const WORKFLOW_TEMPLATES = [
  // === 1. ONBOARDING & BOAS-VINDAS NO GRUPO ===
  {
    id: 'tpl-welcome-history',
    category: 'Onboarding & Boas-Vindas',
    difficulty: 'Iniciante',
    name: '1. Boas-Vindas Humanizadas no Grupo',
    description: 'Quando um membro entra ou é aprovado, aguarda 2s simulando humano e dá boas-vindas com regras diretamente no grupo (sem spammar PV).',
    howToUse: 'Importe, ajuste o texto do nó "Saudar no Grupo" se quiser e clique em Ativar Fluxo no topo.',
    triggerType: 'trigger.member_join',
    nodes: [
      { id: 'n1', type: 'trigger.member_join', category: 'trigger', label: 'Membro Entrou', x: 60, y: 120, config: {} },
      { id: 'n2', type: 'delay.wait', category: 'logic', label: 'Pausa Humana 2s', x: 320, y: 120, config: { seconds: 2 } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Saudar no Grupo', x: 580, y: 120, config: { target: 'group', message: 'Seja bem-vindo(a), {{senderName}}! Leia as regras fixadas e faça sua apresentação aqui no grupo.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e3', source: 'n2', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-auto-approve-br-only',
    category: 'Onboarding & Boas-Vindas',
    difficulty: 'Iniciante',
    name: '2. Aprovar Solicitação de Entrada Apenas DDI Brasil (+55)',
    description: 'Quando alguém pede para entrar num grupo fechado, aprova automaticamente números brasileiros (+55). Estrangeiros vão para revisão.',
    howToUse: 'Ative o bloqueio de entrada manual no WhatsApp do grupo e ligue este fluxo.',
    triggerType: 'trigger.join_request',
    nodes: [
      { id: 'n1', type: 'trigger.join_request', category: 'trigger', label: 'Pedido de Entrada', x: 50, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Telefone começa com 55?', x: 300, y: 140, config: { field: 'senderPhone', operator: 'regex', value: '^55' } },
      { id: 'n3', type: 'wa.approve_join', category: 'whatsapp', label: 'Aprovar Entrada', x: 570, y: 60, config: {} },
      { id: 'n5', type: 'security.create_review', category: 'security', label: 'Enviar Estrangeiro p/ Staff', x: 570, y: 230, config: { reason: 'Solicitação de número internacional para verificação manual.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e4', source: 'n2', target: 'n5', sourceHandle: 'false' },
    ],
  },
  {
    id: 'tpl-presentation-guide-pv',
    category: 'Onboarding & Histórico',
    difficulty: 'Iniciante',
    name: '3. Guia de Apresentação Obrigatória no Privado',
    description: 'Manda no privado do recém-chegado o modelo exato de apresentação (Nome, Cidade e Área) para evitar expulsão automática.',
    howToUse: 'Personalize o texto do nó "Enviar Modelo no PV" com os dados que seu grupo exige na apresentação.',
    triggerType: 'trigger.member_join',
    nodes: [
      { id: 'n1', type: 'trigger.member_join', category: 'trigger', label: 'Membro Entrou', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'delay.wait', category: 'logic', label: 'Esperar 4s', x: 310, y: 130, config: { seconds: 4 } },
      { id: 'n3', type: 'wa.send_text', category: 'whatsapp', label: 'Enviar Modelo no PV', x: 570, y: 130, config: { target: 'sender_pv', message: 'Olá {{senderName}}, seja bem-vindo(a) ao {{groupName}}! Para validar sua vaga no grupo, responda lá no chat com:\nNome:\nCidade/UF:\nComo nos encontrou:' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-vip-join-webhook-sync',
    category: 'Onboarding & Histórico',
    difficulty: 'Intermediário',
    name: '4. Registrar Novo Membro em Planilha/API + Enviar Regras',
    description: 'Envia os dados de quem entrou no grupo para sua Planilha ou API Externa via HTTP e publica as regras no privado.',
    howToUse: 'Troque a URL no nó "Registrar Membro" pelo endereço Webhook da sua Planilha ou servidor.',
    triggerType: 'trigger.member_join',
    nodes: [
      { id: 'n1', type: 'trigger.member_join', category: 'trigger', label: 'Membro Entrou', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'http.request', category: 'integration', label: 'Registrar Membro', x: 340, y: 70, config: { method: 'POST', url: 'https://seu-servidor.com/api/membros', bodyTemplate: '{"nome":"{{senderName}}","telefone":"{{senderPhone}}","grupo":"{{groupName}}"}' } },
      { id: 'n3', type: 'wa.send_text', category: 'whatsapp', label: 'Enviar Regras no PV', x: 340, y: 220, config: { target: 'sender_pv', message: 'Oi {{senderName}}, aqui estao as regras do {{groupName}}: 1) Sem links externos; 2) Respeito acima de tudo.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n1', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-join-request-delay-human',
    category: 'Onboarding & Histórico',
    difficulty: 'Iniciante',
    name: '5. Aprovar Solicitações com Atraso Humano (Anti-Flood)',
    description: 'Aprova todos os pedidos pendentes aguardando 5 segundos entre ações para parecer moderação humana natural.',
    howToUse: 'Ideal para grupos abertos com fila de aprovação que querem parecer gerenciados manualmente.',
    triggerType: 'trigger.join_request',
    nodes: [
      { id: 'n1', type: 'trigger.join_request', category: 'trigger', label: 'Solicitou Entrada', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'delay.wait', category: 'logic', label: 'Pausa Natural 5s', x: 310, y: 130, config: { seconds: 5 } },
      { id: 'n3', type: 'wa.approve_join', category: 'whatsapp', label: 'Aceitar no Grupo', x: 560, y: 130, config: {} },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'output' },
    ],
  },

  // === 2. MODERAÇÃO & SEGURANÇA UNIVERSAL ===
  {
    id: 'tpl-uncertain-admin-webhook',
    category: 'Moderação & Segurança',
    difficulty: 'Intermediário',
    name: '6. Escalar Dúvida do Bot + Auditoria & Webhook',
    description: 'Quando o bot fica em dúvida sobre figurinha/imagem/link suspeito, registra nos logs e dispara webhook para sua equipe externa.',
    howToUse: 'Configure a URL do webhook no nó "Notificar Equipe" caso deseje receber alertas também fora do WhatsApp.',
    triggerType: 'trigger.review_needed',
    nodes: [
      { id: 'n1', type: 'trigger.review_needed', category: 'trigger', label: 'Bot em Dúvida', x: 60, y: 120, config: {} },
      { id: 'n2', type: 'log.audit', category: 'integration', label: 'Gravar Auditoria', x: 340, y: 60, config: { title: 'Alerta n8n: ticket {{ticketCode}} enviado para staff' } },
      { id: 'n3', type: 'http.request', category: 'integration', label: 'Notificar Equipe', x: 340, y: 200, config: { method: 'POST', url: 'https://seu-painel.com/webhook/revisao', bodyTemplate: '{"ticket":"{{ticketCode}}","sender":"{{senderName}}","reason":"{{reason}}"}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n1', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-anti-betting-ban',
    category: 'Moderação & Segurança',
    difficulty: 'Iniciante',
    name: '7. Bloqueio Instantâneo de Apostas / Tigrinho / Cassino',
    description: 'Detecta palavras de jogos de azar e cassino na mensagem, expulsa o infrator e adiciona à Lista Negra Universal.',
    howToUse: 'Apenas ative! Você pode ampliar a lista de palavras no nó "Detectar Termos" usando "|" entre elas.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Nova Mensagem', x: 50, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Detectar Termos', x: 300, y: 140, config: { field: 'text', operator: 'regex', value: '(tigrinho|fortune tiger|blaze|cassino|plataforma pagando|pix dobrado)' } },
      { id: 'n3', type: 'security.add_blacklist', category: 'security', label: 'Lista Negra Universal', x: 570, y: 70, config: { reason: 'Divulgação de cassino/golpe financeiro detectada pelo n8n' } },
      { id: 'n4', type: 'wa.kick_member', category: 'whatsapp', label: 'Expulsar Infrator', x: 570, y: 210, config: { reason: 'Proibido divulgar apostas ou esquemas financeiros.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n2', target: 'n4', sourceHandle: 'true' },
    ],
  },
  {
    id: 'tpl-blacklist-hit-audit',
    category: 'Moderação & Segurança',
    difficulty: 'Iniciante',
    name: '8. Auditoria e Alerta quando Lista Negra Barrar Alguém',
    description: 'Sempre que a Lista Negra Universal ou filtro DDI bloquear um invasor, registra log detalhado e avisa no sistema externo.',
    howToUse: 'Funciona automaticamente em conjunto com a Lista Negra da aba Blacklist/Whitelist.',
    triggerType: 'trigger.blacklist_hit',
    nodes: [
      { id: 'n1', type: 'trigger.blacklist_hit', category: 'trigger', label: 'Blacklist Acionada', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'log.audit', category: 'integration', label: 'Log de Invasão Barrada', x: 350, y: 70, config: { title: 'Blacklist barrou {{senderPhone}} no grupo {{groupName}}' } },
      { id: 'n3', type: 'http.request', category: 'integration', label: 'Reportar Segurança', x: 350, y: 210, config: { method: 'POST', url: 'https://seu-painel.com/security', bodyTemplate: '{"phone":"{{senderPhone}}","group":"{{groupName}}","reason":"{{reason}}"}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n1', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-suspect-crypto-review',
    category: 'Moderação & Segurança',
    difficulty: 'Intermediário',
    name: '9. Enviar Oferta Suspeita (Cripto/PIX) para Revisão Manual',
    description: 'Se alguém mencionar termos de investimento ou transferência sem estar liberado, abre um chamado REV-XXXX para os admins decidirem.',
    howToUse: 'Os chamados abertos aparecem imediatamente na aba Revisão Manual e no grupo da Staff.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem Recebida', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Cripto / Urubu / Lucro?', x: 310, y: 140, config: { field: 'text', operator: 'regex', value: '(retorno garantido|pix premiado|bitcoin dobrado|renda extra hoje)' } },
      { id: 'n3', type: 'security.create_review', category: 'security', label: 'Abrir Ticket Staff', x: 590, y: 80, config: { reason: 'Mensagem com padrão suspeito de promessa financeira enviada por {{senderName}}' } },
      { id: 'n4', type: 'log.audit', category: 'integration', label: 'Registrar Suspeita', x: 860, y: 80, config: { title: 'Suspeita financeira escalada para staff: {{senderPhone}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-anti-raid-emergency-lock',
    category: 'Moderação & Segurança',
    difficulty: 'Avançado',
    name: '10. Trava de Emergência do Grupo ao Detectar Ataque Link',
    description: 'Ao detectar convite externo chat.whatsapp.com, fecha o grupo temporariamente para admins, expulsa quem enviou e alerta a equipe.',
    howToUse: 'Garanta que o chip conectado seja Administrador do grupo para conseguir fechar e expulsar.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem Grupo', x: 50, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Link chat.whatsapp?', x: 290, y: 140, config: { field: 'text', operator: 'contains', value: 'chat.whatsapp.com/' } },
      { id: 'n3', type: 'wa.lock_group', category: 'whatsapp', label: 'Fechar Grupo Agora', x: 540, y: 60, config: {} },
      { id: 'n4', type: 'wa.kick_member', category: 'whatsapp', label: 'Remover Divulgador', x: 540, y: 210, config: { reason: 'Divulgação não autorizada de outro grupo.' } },
      { id: 'n5', type: 'wa.send_text', category: 'whatsapp', label: 'Aviso de Proteção', x: 800, y: 60, config: { target: 'group', message: 'Grupo bloqueado preventivamente contra divulgação não autorizada. A moderação já está ciente.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n2', target: 'n4', sourceHandle: 'true' },
      { id: 'e4', source: 'n3', target: 'n5', sourceHandle: 'output' },
    ],
  },

  // === 3. IA & ATENDIMENTO INTELIGENTE ===
  {
    id: 'tpl-keyword-ai-responder',
    category: 'IA & Atendimento',
    difficulty: 'Iniciante',
    name: '11. Filtro de Suporte + Resposta Automática com IA',
    description: 'Verifica se a mensagem pede suporte ou ajuda e usa sua própria API de IA configurada no Cofre para responder de forma humana.',
    howToUse: 'Cadastre antes sua chave de IA na aba "IA & Cofre de APIs". Depois importe e ative este fluxo.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem Grupo', x: 50, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Pediu suporte/ajuda?', x: 300, y: 140, config: { field: 'text', operator: 'regex', value: '(suporte|ajuda|como funciona|duvida|dúvida)' } },
      { id: 'n3', type: 'ai.ask', category: 'ai', label: 'Consultar Sua IA', x: 560, y: 80, config: { systemPrompt: 'Você é um atendente humano cordial do grupo {{groupName}}.', promptTemplate: 'Responda de forma breve e objetiva ao membro {{senderName}}: {{text}}' } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Responder Grupo', x: 820, y: 80, config: { target: 'group', message: '{{aiReply}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-ai-sales-qualifier-pv',
    category: 'IA & Atendimento',
    difficulty: 'Intermediário',
    name: '12. Qualificador de Vendas com IA no Privado',
    description: 'Quando alguém menciona "preço", "valor" ou "comprar" no grupo, a IA gera uma abordagem elegante e envia direto no privado.',
    howToUse: 'No nó "Prompt Vendas", descreva seus produtos/valores para a IA apresentar exatamente sua oferta.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Interesse no Grupo', x: 50, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Falou de Preço/Compra?', x: 300, y: 140, config: { field: 'text', operator: 'regex', value: '(preço|preco|valor|quanto custa|quero comprar|orcamento|orçamento)' } },
      { id: 'n3', type: 'delay.wait', category: 'logic', label: 'Pausa Humana 3s', x: 550, y: 80, config: { seconds: 3 } },
      { id: 'n4', type: 'ai.ask', category: 'ai', label: 'Prompt Vendas', x: 780, y: 80, config: { systemPrompt: 'Você é um consultor comercial direto e simpático. Nunca invente descontos e não use emojis.', promptTemplate: 'O cliente {{senderName}} perguntou no grupo: "{{text}}". Escreva uma mensagem amigável para continuar o atendimento no privado.' } },
      { id: 'n5', type: 'wa.send_text', category: 'whatsapp', label: 'Chamar no Privado', x: 1020, y: 80, config: { target: 'sender_pv', message: '{{aiReply}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
      { id: 'e4', source: 'n4', target: 'n5', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-ai-triage-complaint',
    category: 'IA & Atendimento',
    difficulty: 'Intermediário',
    name: '13. Triagem de Reclamação / Cancelamento (IA + Alerta)',
    description: 'Detecta mensagens de insatisfação ("reclamação", "procon", "reembolso"), acalma o usuário com IA no PV e avisa seu gerente via Webhook.',
    howToUse: 'Coloque a URL do seu sistema ou Slack/Discord no nó "Alertar Gerência".',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem', x: 40, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Palavras Críticas?', x: 280, y: 140, config: { field: 'text', operator: 'regex', value: '(reclamacao|reclamação|reembolso|cancelar|procon|nao funciona|horrivel)' } },
      { id: 'n3', type: 'ai.ask', category: 'ai', label: 'Acalmar Cliente', x: 540, y: 70, config: { systemPrompt: 'Seja empático, profissional e peça desculpas pelo transtorno em 2 frases.', promptTemplate: 'Escreva resposta para {{senderName}} sobre: {{text}}' } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Responder PV', x: 800, y: 70, config: { target: 'sender_pv', message: '{{aiReply}}' } },
      { id: 'n5', type: 'http.request', category: 'integration', label: 'Alertar Gerência', x: 540, y: 220, config: { method: 'POST', url: 'https://seu-painel.com/alertas', bodyTemplate: '{"cliente":"{{senderName}}","phone":"{{senderPhone}}","msg":"{{text}}"}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
      { id: 'e4', source: 'n2', target: 'n5', sourceHandle: 'true' },
    ],
  },
  {
    id: 'tpl-command-ai-summary',
    category: 'IA & Atendimento',
    difficulty: 'Intermediário',
    name: '14. Resposta Especial ao Executar Comando Personalizado',
    description: 'Sempre que um comando do WhatsApp for executado no grupo, registra auditoria e consulta a IA para complementar com dicas.',
    howToUse: 'Use junto aos comandos criados na aba Comandos do WhatsApp.',
    triggerType: 'trigger.command',
    nodes: [
      { id: 'n1', type: 'trigger.command', category: 'trigger', label: 'Comando Rodado', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'log.audit', category: 'integration', label: 'Auditar Comando', x: 340, y: 130, config: { title: 'Comando acionado por {{senderName}} no {{groupName}}' } },
      { id: 'n3', type: 'http.request', category: 'integration', label: 'Enviar Métrica', x: 620, y: 130, config: { method: 'POST', url: 'https://seu-painel.com/metrics/commands', bodyTemplate: '{"sender":"{{senderPhone}}","text":"{{text}}"}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-faq-pix-payment',
    category: 'IA & Atendimento',
    difficulty: 'Iniciante',
    name: '15. Resposta Automática para Perguntas sobre PIX / Chave',
    description: 'Quando alguém pergunta qual é o PIX ou dados bancários, envia automaticamente a chave oficial sem depender de humano.',
    howToUse: 'Edite o nó "Enviar Chave PIX" colocando sua chave real (CNPJ, E-mail ou Aleatória) antes de ativar.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Perguntou Chave PIX?', x: 300, y: 140, config: { field: 'text', operator: 'regex', value: '(qual o pix|chave pix|dados bancarios|pagar pix|manda o pix)' } },
      { id: 'n3', type: 'delay.wait', category: 'logic', label: 'Pausa 2s', x: 550, y: 90, config: { seconds: 2 } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Enviar Chave PIX', x: 800, y: 90, config: { target: 'sender_pv', message: 'Olá {{senderName}}, segue nossa chave PIX oficial:\nChave: SEU-CNPJ-OU-EMAIL-AQUI\nTitular: Sua Empresa Ltda.\nPor favor envie o comprovante por aqui!' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },

  // === 4. GRUPOS & COMUNIDADES ===
  {
    id: 'tpl-scheduled-group-lock',
    category: 'Grupos & Comunidades',
    difficulty: 'Iniciante',
    name: '16. Aviso Periódico de Regras no Grupo (Cron)',
    description: 'A cada 360 minutos (6 horas), envia automaticamente um lembrete amigável com as regras da comunidade.',
    howToUse: 'Ajuste o intervalo em minutos no gatilho inicial e o JID do grupo destino no nó de envio.',
    triggerType: 'trigger.schedule_interval',
    nodes: [
      { id: 'n1', type: 'trigger.schedule_interval', category: 'trigger', label: 'A cada 360 min', x: 60, y: 130, config: { everyMinutes: 360 } },
      { id: 'n2', type: 'transform.template', category: 'logic', label: 'Montar Lembrete', x: 340, y: 130, config: { varName: 'avisoRegras', template: 'Lembrete da Moderação: Mantenha o respeito, evite flood de figurinhas e nunca envie links sem autorização dos admins.' } },
      { id: 'n3', type: 'wa.send_text', category: 'whatsapp', label: 'Publicar no Grupo', x: 640, y: 130, config: { target: 'custom', customJid: 'SEU-GRUPO@g.us', message: '{{avisoRegras}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-vip-member-whitelist',
    category: 'Grupos & Comunidades',
    difficulty: 'Iniciante',
    name: '17. Promover Parceiro para Lista Branca Universal via Mensagem',
    description: 'Quando um admin digitar "#vip", registra e inclui automaticamente na Lista Branca Universal ou audita o contato.',
    howToUse: 'Use quando quiser dar confiança extra a parceiros e moderadores.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem Grupo', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Contém "#liberarvip"?', x: 310, y: 140, config: { field: 'text', operator: 'contains', value: '#liberarvip' } },
      { id: 'n3', type: 'security.add_whitelist', category: 'security', label: 'Adicionar Whitelist', x: 580, y: 80, config: { reason: 'Parceiro liberado por comando rápido n8n' } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Confirmar Grupo', x: 840, y: 80, config: { target: 'group', message: 'Cadastro {{senderName}} marcado na Lista Branca com sucesso.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-rules-reminder-keyword',
    category: 'Grupos & Comunidades',
    difficulty: 'Iniciante',
    name: '18. Enviar Regras do Grupo por Palavra-Chave',
    description: 'Se alguém perguntar sobre regras no chat, publica orientações objetivas diretamente no próprio grupo (0 tokens de IA).',
    howToUse: 'Ative para responder dúvidas repetitivas sem gastar tokens e usando apenas o grupo.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem Grupo', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Perguntou Regras?', x: 310, y: 140, config: { field: 'text', operator: 'regex', value: '(quais as regras|onde estao as regras|como me apresento)' } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Responder no Grupo', x: 610, y: 140, config: { target: 'group', message: '{{senderName}}, confira as regras na descrição do grupo ou digite !regras aqui no chat!' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n4', sourceHandle: 'true' },
    ],
  },
  {
    id: 'tpl-admin-open-group-keyword',
    category: 'Grupos & Comunidades',
    difficulty: 'Intermediário',
    name: '19. Abertura / Fechamento Rápido por Palavra-Chave',
    description: 'Quando um gatilho externo ou mensagem de controle pedir "#fecharchat", bloqueia mensagens de membros e avisa o grupo.',
    howToUse: 'Excelente para fechar o chat durante transmissões ao vivo ou anúncios importantes.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Texto = "#fecharchat"?', x: 310, y: 140, config: { field: 'text', operator: 'equals', value: '#fecharchat' } },
      { id: 'n3', type: 'wa.lock_group', category: 'whatsapp', label: 'Fechar para Admins', x: 580, y: 80, config: {} },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Anunciar Pausa', x: 840, y: 80, config: { target: 'group', message: 'Chat fechado temporariamente pelos administradores. Em breve reabriremos!' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-reopen-group-announce',
    category: 'Grupos & Comunidades',
    difficulty: 'Intermediário',
    name: '20. Reabrir Grupo + Anúncio Matinal',
    description: 'Abre o grupo automaticamente pelo comando "#abrirchat" e publica uma mensagem acolhedora liberando as conversas.',
    howToUse: 'Use em conjunto com o fluxo #fecharchat ou vincule a um Webhook Inbound.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Mensagem', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Texto = "#abrirchat"?', x: 310, y: 140, config: { field: 'text', operator: 'equals', value: '#abrirchat' } },
      { id: 'n3', type: 'wa.unlock_group', category: 'whatsapp', label: 'Liberar Chat', x: 580, y: 80, config: {} },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Dar Bom Dia', x: 840, y: 80, config: { target: 'group', message: 'Grupo reaberto! Podem interagir respeitando sempre as regras da comunidade.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },

  // === 5. VENDAS, PAGAMENTOS & WEBHOOKS ===
  {
    id: 'tpl-inbound-hotmart-welcome',
    category: 'Vendas, Pagamentos & Webhooks',
    difficulty: 'Intermediário',
    name: '21. Hotmart / Kiwify Compra Aprovada -> Boas-Vindas VIP PV',
    description: 'Recebe o webhook externo da sua plataforma de pagamento (Hotmart, Kiwify, Eduzz) e envia no WhatsApp do comprador os links de acesso.',
    howToUse: 'Crie um Receptor Inbound na aba Webhooks vinculando a este fluxo e cole a URL na Hotmart/Kiwify.',
    triggerType: 'trigger.webhook_inbound',
    nodes: [
      { id: 'n1', type: 'trigger.webhook_inbound', category: 'trigger', label: 'Webhook Compra', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'delay.wait', category: 'logic', label: 'Pausa Natural 3s', x: 320, y: 130, config: { seconds: 3 } },
      { id: 'n3', type: 'wa.send_text', category: 'whatsapp', label: 'Enviar Acesso PV', x: 580, y: 130, config: { target: 'sender_pv', message: 'Parabéns {{senderName}}! Seu pagamento foi confirmado. Aqui esta seu link exclusivo para entrar na comunidade VIP: https://chat.whatsapp.com/SEU-LINK' } },
      { id: 'n4', type: 'log.audit', category: 'integration', label: 'Registrar Venda', x: 840, y: 130, config: { title: 'Acesso VIP entregue via Webhook Inbound para {{senderPhone}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'output' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-payment-approved-notify',
    category: 'Vendas, Pagamentos & Webhooks',
    difficulty: 'Iniciante',
    name: '22. Notificar Cliente Quando Pagamento Atualizar',
    description: 'Quando o status de pagamento mudar no sistema, envia aviso imediato no privado do cliente e grava auditoria.',
    howToUse: 'Mantém o assinante informado sem intervenção manual.',
    triggerType: 'trigger.payment_updated',
    nodes: [
      { id: 'n1', type: 'trigger.payment_updated', category: 'trigger', label: 'Pagamento Atualizado', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'wa.send_text', category: 'whatsapp', label: 'Avisar Cliente', x: 360, y: 80, config: { target: 'sender_pv', message: 'Olá {{senderName}}, atualizamos o status do seu pagamento no NexusWA. Obrigado pela confiança!' } },
      { id: 'n3', type: 'log.audit', category: 'integration', label: 'Log Financeiro', x: 360, y: 210, config: { title: 'Notificação de pagamento enviada para {{senderPhone}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n1', target: 'n3', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-google-sheets-leads',
    category: 'Vendas, Pagamentos & Webhooks',
    difficulty: 'Intermediário',
    name: '23. Exportar Mensagens de Interesse para Google Sheets / Make',
    description: 'Sempre que alguém escrever "#quero" ou "interesse" no grupo, salva o nome, telefone e mensagem na sua planilha ou Make/Zapier.',
    howToUse: 'Cole a URL de Webhook do Google Apps Script, Make.com ou Zapier no nó HTTP Request.',
    triggerType: 'trigger.whatsapp_message',
    nodes: [
      { id: 'n1', type: 'trigger.whatsapp_message', category: 'trigger', label: 'Nova Mensagem', x: 60, y: 140, config: {} },
      { id: 'n2', type: 'condition.if', category: 'logic', label: 'Contém "#quero" ou "interesse"?', x: 310, y: 140, config: { field: 'text', operator: 'regex', value: '(#quero|tenho interesse|quero participar|me chama)' } },
      { id: 'n3', type: 'http.request', category: 'integration', label: 'Enviar p/ Planilha', x: 590, y: 80, config: { method: 'POST', url: 'https://hook.us1.make.com/SUA-CHAVE', bodyTemplate: '{"nome":"{{senderName}}","whatsapp":"{{senderPhone}}","grupo":"{{groupName}}","texto":"{{text}}"}' } },
      { id: 'n4', type: 'wa.send_text', category: 'whatsapp', label: 'Responder PV', x: 860, y: 80, config: { target: 'sender_pv', message: 'Oi {{senderName}}! Vi seu interesse no grupo {{groupName}} e já separei seu atendimento por aqui.' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-inbound-erp-invoice-reminder',
    category: 'Vendas, Pagamentos & Webhooks',
    difficulty: 'Avançado',
    name: '24. Cobrança / Lembrete de Boleto vindo do ERP (Inbound)',
    description: 'Seu ERP dispara um Webhook Inbound com nome e telefone e o NexusWA envia um lembrete amigável no privado com pausa humana.',
    howToUse: 'Configure no ERP o envio de JSON com "senderPhone", "senderName" e "text" para seu endpoint Inbound.',
    triggerType: 'trigger.webhook_inbound',
    nodes: [
      { id: 'n1', type: 'trigger.webhook_inbound', category: 'trigger', label: 'Gatilho ERP', x: 60, y: 130, config: {} },
      { id: 'n2', type: 'delay.wait', category: 'logic', label: 'Simular Digitação 4s', x: 310, y: 130, config: { seconds: 4 } },
      { id: 'n3', type: 'wa.send_text', category: 'whatsapp', label: 'Enviar Cobrança PV', x: 570, y: 130, config: { target: 'sender_pv', message: 'Olá {{senderName}}, passando para lembrar do seu vencimento em aberto: {{text}}. Qualquer dúvida responda por aqui!' } },
      { id: 'n4', type: 'log.audit', category: 'integration', label: 'Auditar Disparo ERP', x: 830, y: 130, config: { title: 'Lembrete financeiro enviado para {{senderPhone}}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'output' },
      { id: 'e3', source: 'n3', target: 'n4', sourceHandle: 'output' },
    ],
  },
  {
    id: 'tpl-daily-heartbeat-status',
    category: 'Rotinas & Anti-Ban',
    difficulty: 'Iniciante',
    name: '25. Checkup Automático de Saúde do Bot + Monitor Uptime',
    description: 'A cada 60 minutos registra que o motor de automação está ativo e faz um ping para seu monitor externo (Healthchecks/BetterStack).',
    howToUse: 'Útil para garantir que seus fluxos agendados e chips continuam operando sem interrupção.',
    triggerType: 'trigger.schedule_interval',
    nodes: [
      { id: 'n1', type: 'trigger.schedule_interval', category: 'trigger', label: 'A cada 60 min', x: 60, y: 130, config: { everyMinutes: 60 } },
      { id: 'n2', type: 'log.audit', category: 'integration', label: 'Gravar Heartbeat', x: 340, y: 80, config: { title: 'Monitoramento automático: Workspace ativo e saudável.' } },
      { id: 'n3', type: 'http.request', category: 'integration', label: 'Ping Uptime Monitor', x: 340, y: 200, config: { method: 'POST', url: 'https://hc-ping.com/SEU-UUID', bodyTemplate: '{"status":"healthy","timestamp":"{{scheduledAt}}"}' } },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2', sourceHandle: 'output' },
      { id: 'e2', source: 'n1', target: 'n3', sourceHandle: 'output' },
    ],
  },
];

function getByPath(obj: Record<string, any>, path: string): any {
  const parts = String(path || '').split('.').filter(Boolean);
  let cur: any = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return '';
    cur = cur[p];
  }
  return cur ?? '';
}

function interpolateTemplate(tpl: string, ctx: Record<string, any>): string {
  return String(tpl || '').replace(/\{\{([^}]+)\}\}/g, (_m, key) => {
    const val = getByPath(ctx, key.trim());
    return val === undefined || val === null ? '' : String(val);
  });
}

class WorkflowEngine {
  private readonly runningCronSet = new Set<string>();
  private cronTimer: NodeJS.Timeout | null = null;

  public startCronWatchdog(): void {
    if (this.cronTimer) return;
    this.cronTimer = setInterval(() => {
      this.tickScheduleTriggers().catch(() => {});
    }, 60_000);
    if (typeof this.cronTimer.unref === 'function') {
      this.cronTimer.unref();
    }
  }

  public stopCronWatchdog(): void {
    if (this.cronTimer) {
      clearInterval(this.cronTimer);
      this.cronTimer = null;
    }
  }

  private async tickScheduleTriggers(): Promise<void> {
    const rows = await automationRepository.listActiveScheduleWorkflows().catch(() => []);
    const now = Date.now();
    for (const wf of rows) {
      if (this.runningCronSet.has(wf.id)) continue;
      if (await botSafetyGuardService.isGloballyPaused(wf.tenant_id)) continue;
      let nodes: WorkflowNode[] = [];
      try {
        nodes = JSON.parse(wf.nodes_json || '[]');
      } catch {}
      const trig = nodes.find((n) => n.type === 'trigger.schedule_interval');
      const everyMins = Math.max(5, Number(trig?.config?.everyMinutes || 60));
      const lastAt = wf.last_executed_at ? new Date(wf.last_executed_at).getTime() : 0;
      if (now - lastAt >= everyMins * 60_000) {
        this.runningCronSet.add(wf.id);
        this.executeWorkflow(wf, { triggerType: 'trigger.schedule_interval', scheduledAt: new Date().toISOString() })
          .catch(() => {})
          .finally(() => this.runningCronSet.delete(wf.id));
      }
    }
  }

  public async triggerEvent(tenantId: string, triggerType: string, payload: Record<string, any>): Promise<void> {
    try {
      if (await botSafetyGuardService.isGloballyPaused(tenantId)) return;
      const workflows = await automationRepository.listActiveWorkflowsByTrigger(tenantId, triggerType);
      if (!workflows.length) return;
      for (const wf of workflows) {
        this.executeWorkflow(wf, { triggerType, ...payload }).catch(() => {});
      }
    } catch {}
  }

  public async executeWorkflow(
    workflowRow: any,
    initialPayload: Record<string, any>,
    options?: { isDryRun?: boolean }
  ): Promise<{ executionId: string; status: 'success' | 'error'; durationMs: number; logs: WorkflowNodeLog[]; error?: string }> {
    const executionId = uuidv4();
    const tenantId = workflowRow.tenant_id;
    const t0 = Date.now();
    const nodeLogs: WorkflowNodeLog[] = [];

    if (!options?.isDryRun && (await botSafetyGuardService.isGloballyPaused(tenantId))) {
      return {
        executionId,
        status: 'error',
        durationMs: Math.max(1, Date.now() - t0),
        logs: [],
        error: 'Workflow bloqueado: Botão de Pânico Global (Kill Switch) ativo.',
      };
    }

    let nodes: WorkflowNode[] = [];
    let edges: WorkflowEdge[] = [];
    try {
      nodes = JSON.parse(workflowRow.nodes_json || '[]');
      edges = JSON.parse(workflowRow.edges_json || '[]');
    } catch {}

    await automationRepository
      .insertWorkflowExecution({
        id: executionId,
        workflowId: workflowRow.id,
        tenantId,
        triggerType: workflowRow.trigger_type,
        triggerPayloadJson: JSON.stringify(initialPayload).slice(0, 16000),
      })
      .catch(() => {});

    const ctx: Record<string, any> = {
      ...initialPayload,
      vars: {},
      aiReply: '',
      httpStatus: null,
      httpResponse: null,
    };

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const triggerNode = nodes.find((n) => n.category === 'trigger' || n.type.startsWith('trigger.')) || nodes[0];

    let finalStatus: 'success' | 'error' = 'success';
    let finalError: string | undefined;

    try {
      if (triggerNode) {
        const queue: Array<{ nodeId: string }> = [{ nodeId: triggerNode.id }];
        let steps = 0;
        const maxSteps = 40;

        while (queue.length > 0 && steps < maxSteps) {
          steps++;
          const { nodeId } = queue.shift()!;
          const node = nodeMap.get(nodeId);
          if (!node) continue;

          const nt0 = Date.now();
          let handleToFollow: 'output' | 'true' | 'false' | null = 'output';
          let output: any = null;

          try {
            if (node.type.startsWith('trigger.')) {
              output = { started: true };
            } else if (node.type === 'condition.if') {
              const fieldVal = String(getByPath(ctx, String(node.config?.field || 'text')));
              const targetVal = interpolateTemplate(String(node.config?.value || ''), ctx);
              const op = String(node.config?.operator || 'contains');
              let passed = false;
              if (op === 'equals') passed = fieldVal.toLowerCase() === targetVal.toLowerCase();
              else if (op === 'not_equals') passed = fieldVal.toLowerCase() !== targetVal.toLowerCase();
              else if (op === 'contains') passed = fieldVal.toLowerCase().includes(targetVal.toLowerCase());
              else if (op === 'not_contains') passed = !fieldVal.toLowerCase().includes(targetVal.toLowerCase());
              else if (op === 'gt') passed = Number(fieldVal) > Number(targetVal);
              else if (op === 'lt') passed = Number(fieldVal) < Number(targetVal);
              else if (op === 'exists') passed = fieldVal.trim().length > 0;
              else if (op === 'regex') {
                if (isSafeRegexPattern(targetVal)) {
                  try {
                    passed = new RegExp(targetVal, 'i').test(fieldVal);
                  } catch {}
                }
              }
              handleToFollow = passed ? 'true' : 'false';
              output = { fieldVal: fieldVal.slice(0, 120), passed };
            } else if (node.type === 'delay.wait') {
              const secs = Math.min(25, Math.max(0, Number(node.config?.seconds || 2)));
              if (!options?.isDryRun && secs > 0) {
                await new Promise((r) => setTimeout(r, secs * 1000));
              }
              output = { waitedSeconds: secs };
            } else if (node.type === 'transform.template') {
              const varName = String(node.config?.varName || 'customText').replace(/[^a-zA-Z0-9_]/g, '');
              const rendered = interpolateTemplate(String(node.config?.template || ''), ctx);
              ctx[varName] = rendered;
              ctx.vars[varName] = rendered;
              output = { varName, value: rendered };
            } else if (node.type === 'wa.send_text') {
              const msgText = interpolateTemplate(String(node.config?.message || ''), ctx);
              const targetMode = String(node.config?.target || 'group');
              const jid =
                targetMode === 'sender_pv'
                  ? ctx.senderJid
                  : targetMode === 'custom'
                  ? String(node.config?.customJid || '').includes('@')
                    ? String(node.config?.customJid)
                    : `${String(node.config?.customJid || '').replace(/\D/g, '')}@s.whatsapp.net`
                  : ctx.groupJid;
              if (!options?.isDryRun && jid && msgText.trim()) {
                const resolved = sessionManager.resolveSocketForGroup(tenantId, ctx.groupJid || jid, ctx.instanceId);
                if (resolved) {
                  await sendQueue.sendHumanizedText(resolved.instanceId, resolved.sock, jid, msgText, {
                    simulateTyping: true,
                  });
                }
              }
              output = { targetJid: jid, preview: msgText.slice(0, 150), dryRun: Boolean(options?.isDryRun) };
            } else if (node.type === 'wa.send_history') {
              // No-op seguro para fluxos antigos importados: envio no PV descontinuado em favor do Historico Nativo em grupo.
              output = { sentCount: 0, deprecated: true, dryRun: Boolean(options?.isDryRun) };
            } else if (node.type === 'wa.approve_join') {
              if (!options?.isDryRun && ctx.groupJid && ctx.senderJid) {
                const resolved = sessionManager.resolveSocketForGroup(tenantId, ctx.groupJid, ctx.instanceId);
                if (resolved) {
                  await resolved.sock.groupRequestParticipantsUpdate(ctx.groupJid, [ctx.senderJid], 'approve');
                }
              }
              output = { approvedJid: ctx.senderJid };
            } else if (node.type === 'wa.kick_member') {
              if (!options?.isDryRun && ctx.groupJid && ctx.senderJid) {
                const resolved = sessionManager.resolveSocketForGroup(tenantId, ctx.groupJid, ctx.instanceId);
                if (resolved) {
                  await moderationEngine.kickMemberSafely(resolved.sock, ctx.groupJid, ctx.senderJid);
                }
              }
              output = { kickedJid: ctx.senderJid };
            } else if (node.type === 'wa.lock_group' || node.type === 'wa.unlock_group') {
              const setting = node.type === 'wa.lock_group' ? 'announcement' : 'not_announcement';
              if (!options?.isDryRun && ctx.groupJid) {
                const resolved = sessionManager.resolveSocketForGroup(tenantId, ctx.groupJid, ctx.instanceId);
                if (resolved) {
                  await resolved.sock.groupSettingUpdate(ctx.groupJid, setting);
                }
              }
              output = { groupJid: ctx.groupJid, setting };
            } else if (node.type === 'ai.ask') {
              const sys = interpolateTemplate(String(node.config?.systemPrompt || ''), ctx);
              const pr = interpolateTemplate(String(node.config?.promptTemplate || '{{text}}'), ctx);
              const cacheTtlSeconds = Number(node.config?.cacheTtlSeconds || 0) || undefined;
              const answer = options?.isDryRun
                ? `[Simulação IA]: Resposta gerada para "${pr.slice(0, 60)}"`
                : await fridayEngine.runCustomPrompt({
                    tenantId,
                    prompt: pr,
                    systemInstruction: sys,
                    cacheTtlSeconds,
                  });
              ctx.aiReply = answer;
              ctx.vars.aiReply = answer;
              output = { aiReply: answer.slice(0, 220) };
            } else if (node.type === 'security.add_blacklist' || node.type === 'security.add_whitelist') {
              const isBl = node.type === 'security.add_blacklist';
              const targetDigits = String(ctx.senderPhone || ctx.senderJid || '').replace(/\D/g, '');
              if (!options?.isDryRun && targetDigits) {
                await universalHashService.addUniversalListEntry({
                  listType: isBl ? 'BLACKLIST' : 'WHITELIST',
                  matchType: 'PHONE',
                  patternValue: targetDigits,
                  reason: interpolateTemplate(String(node.config?.reason || 'Regra n8n'), ctx),
                  addedByTenantId: tenantId,
                  addedByUser: `Workflow: ${workflowRow.name}`,
                });
              }
              output = { targetDigits, listType: isBl ? 'BLACKLIST' : 'WHITELIST' };
            } else if (node.type === 'security.create_review') {
              const reason = interpolateTemplate(String(node.config?.reason || 'Revisão via fluxo n8n'), ctx);
              if (!options?.isDryRun && ctx.groupJid && ctx.senderJid) {
                const ticket = await universalHashService.createReviewTicket({
                  tenantId,
                  instanceId: ctx.instanceId || 'workflow',
                  groupJid: ctx.groupJid,
                  groupName: ctx.groupName || ctx.groupJid,
                  communityId: ctx.communityId || null,
                  senderJid: ctx.senderJid,
                  senderName: ctx.senderName || 'Membro',
                  senderPhone: ctx.senderPhone || null,
                  mediaType: 'text',
                  sha256Hash: universalHashService.computeSha256(`${ctx.groupJid}:${ctx.text || Date.now()}`),
                  contentExcerpt: String(ctx.text || reason),
                  botReason: reason,
                  aiConfidence: 50,
                });
                ctx.ticketCode = ticket.ticketCode;
                output = ticket;
              } else {
                output = { simulatedTicket: 'REV-TEST', reason };
              }
            } else if (node.type === 'http.request') {
              const method = String(node.config?.method || 'POST').toUpperCase();
              const url = interpolateTemplate(String(node.config?.url || ''), ctx);
              const bodyStr = interpolateTemplate(String(node.config?.bodyTemplate || '{}'), ctx);
              if (options?.isDryRun) {
                output = { method, url, dryRun: true };
              } else if (isSafePublicHttpUrl(url)) {
                const res = await resilientFetch(
                  `workflow:${workflowRow.id}`,
                  url,
                  {
                    method,
                    headers: { 'Content-Type': 'application/json', 'User-Agent': 'NexusWA-n8n-Engine/3.0' },
                    body: method !== 'GET' && method !== 'HEAD' ? bodyStr : undefined,
                  },
                  { timeoutMs: 8000, retries: method === 'GET' || method === 'HEAD' ? 1 : 0 }
                );
                const txt = (await res.text().catch(() => '')).slice(0, 600);
                ctx.httpStatus = res.status;
                ctx.httpResponse = txt;
                output = { status: res.status, responsePreview: txt };
              } else {
                throw new Error(`URL HTTP bloqueada ou inválida: ${url}`);
              }
            } else if (node.type === 'omnichannel.send_telegram') {
              const channelId = interpolateTemplate(String(node.config?.channelId || ''), ctx).trim();
              const chatId = interpolateTemplate(String(node.config?.chatId || ''), ctx).trim() || undefined;
              const message = interpolateTemplate(String(node.config?.message || '[NexusWA] {{senderName}}: {{text}}'), ctx);
              if (options?.isDryRun) {
                output = { platform: 'telegram', channelId, chatId, preview: message.slice(0, 150), dryRun: true };
              } else if (!channelId) {
                throw new Error('Informe o channelId do canal Telegram no nó do workflow.');
              } else {
                const res = await omnichannelService.sendToChannel({
                  tenantId,
                  channelId,
                  chatId,
                  text: message,
                });
                output = { ...res, chatId, preview: message.slice(0, 150) };
              }
            } else if (node.type === 'omnichannel.send_discord') {
              const channelId = interpolateTemplate(String(node.config?.channelId || ''), ctx).trim();
              const title = interpolateTemplate(String(node.config?.title || 'Alerta NexusWA'), ctx);
              const message = interpolateTemplate(String(node.config?.message || '{{senderName}}: {{text}}'), ctx);
              if (options?.isDryRun) {
                output = { platform: 'discord', channelId, title, preview: message.slice(0, 150), dryRun: true };
              } else if (!channelId) {
                throw new Error('Informe o channelId do Webhook Discord no nó do workflow.');
              } else {
                const res = await omnichannelService.sendToChannel({
                  tenantId,
                  channelId,
                  embedTitle: title,
                  text: message,
                });
                output = { ...res, title, preview: message.slice(0, 150) };
              }
            } else if (node.type === 'log.audit') {
              const title = interpolateTemplate(String(node.config?.title || `Fluxo ${workflowRow.name}`), ctx);
              if (!options?.isDryRun) {
                await logService.record({
                  tenantId,
                  category: 'workflow',
                  severity: 'action',
                  groupJid: ctx.groupJid || null,
                  groupName: ctx.groupName || null,
                  targetName: ctx.senderName || null,
                  title,
                  actionTaken: 'workflow_log_node',
                });
              }
              output = { title };
            }

            nodeLogs.push({
              nodeId: node.id,
              nodeLabel: node.label,
              nodeType: node.type,
              status: 'ok',
              durationMs: Date.now() - nt0,
              output,
            });
          } catch (nodeErr: any) {
            nodeLogs.push({
              nodeId: node.id,
              nodeLabel: node.label,
              nodeType: node.type,
              status: 'error',
              durationMs: Date.now() - nt0,
              error: nodeErr?.message || String(nodeErr),
            });
            throw nodeErr;
          }

          // Enfileira proximos nos conectados pela porta correspondente
          const nextEdges = edges.filter(
            (e) =>
              e.source === node.id &&
              (!e.sourceHandle || e.sourceHandle === handleToFollow || (node.type !== 'condition.if' && e.sourceHandle === 'output'))
          );
          for (const edge of nextEdges) {
            queue.push({ nodeId: edge.target });
          }
        }
      }
    } catch (err: any) {
      finalStatus = 'error';
      finalError = err?.message || String(err);
    }

    const durationMs = Date.now() - t0;

    await automationRepository
      .completeWorkflowExecution({
        executionId,
        workflowId: workflowRow.id,
        status: finalStatus,
        nodeLogsJson: JSON.stringify(nodeLogs).slice(0, 32000),
        errorMessage: finalError || null,
        durationMs,
      })
      .catch(() => {});

    realtimeHub.emit(tenantId, 'workflow_executed', {
      executionId,
      workflowId: workflowRow.id,
      workflowName: workflowRow.name,
      status: finalStatus,
      durationMs,
    });

    return { executionId, status: finalStatus, durationMs, logs: nodeLogs, error: finalError };
  }
}

export const workflowEngine = new WorkflowEngine();
