import { v4 as uuidv4 } from 'uuid';
import { commandsRepository } from '../../repositories/commandsRepository.js';
import { isSafeRegexPattern } from '../security/urlSafety.js';
import { tenantService } from '../tenantService.js';

export type CommandPermission = 'ALL' | 'ADMINS' | 'OWNER';

export interface TenantCommand {
  id: string;
  tenantId: string;
  commandKey: string;
  triggerName: string;
  aliases: string[];
  prefix: string;
  permission: CommandPermission;
  isEnabled: boolean;
  deleteTriggerMsg: boolean;
  description: string;
  customReply: string | null;
  category: string;
  moduleKey: string;
  execCount: number;
  deniedCount: number;
  lastExecutedAt: string | null;
  isSystem: boolean;
  cooldownSeconds: number;
  autoDeleteReplySec: number;
  requiresBotAdmin: boolean;
  triggerMode: 'PREFIX' | 'KEYWORD' | 'REGEX';
}

export interface DefaultCommandSeed {
  commandKey: string;
  triggerName: string;
  aliases: string[];
  prefix: string;
  permission: CommandPermission;
  description: string;
  category: string;
  moduleKey: string;
  cooldownSeconds?: number;
  requiresBotAdmin?: boolean;
}

export const DEFAULT_SYSTEM_COMMANDS: DefaultCommandSeed[] = [
  // =========================================================================
  // 1. GERAIS & CENTRAL (7)
  // =========================================================================
  { commandKey: 'menu', triggerName: 'comandos', aliases: ['comando', 'ajuda', 'lista', 'opcoes', 'menu', 'help', 'cmds'], prefix: '!', permission: 'ALL', description: 'Mostra a lista completa de comandos ativos do grupo', category: 'geral', moduleKey: 'core' },
  { commandKey: 'regras', triggerName: 'regras', aliases: ['normas', 'diretrizes'], prefix: '!', permission: 'ALL', description: 'Exibe a descrição e regras oficiais do grupo', category: 'geral', moduleKey: 'core' },
  { commandKey: 'ping', triggerName: 'teste', aliases: ['ativo', 'latencia', 'sinal', 'ping', 'online'], prefix: '!', permission: 'ALL', description: 'Verifica se o bot está ativo e o tempo de resposta', category: 'geral', moduleKey: 'core' },
  { commandKey: 'infogrupo', triggerName: 'info', aliases: ['sobre', 'grupo', 'infogrupo'], prefix: '!', permission: 'ALL', description: 'Exibe resumo do grupo, comunidade e administradores', category: 'geral', moduleKey: 'core' },
  { commandKey: 'meuperfil', triggerName: 'eu', aliases: ['perfil', 'meustatus', 'meuperfil'], prefix: '!', permission: 'ALL', description: 'Mostra mensagens, advertências, XP e saldo no grupo', category: 'geral', moduleKey: 'leveling' },
  { commandKey: 'ranking', triggerName: 'ranking', aliases: ['top', 'ativos', 'rank'], prefix: '!', permission: 'ALL', description: 'Exibe rankings de mensagens, XP, diário, semanal ou Gold', category: 'geral', moduleKey: 'leveling' },
  { commandKey: 'ativacoes', triggerName: 'ativacoes', aliases: ['ativacao', 'modulos'], prefix: '!', permission: 'ADMINS', description: 'Lista e liga/desliga módulos diretamente pelo chat do grupo', category: 'geral', moduleKey: 'core' },

  // =========================================================================
  // 2. GRUPO & EQUIPE (14)
  // =========================================================================
  { commandKey: 'status', triggerName: 'status', aliases: ['estado', 'situacao', 'diagnostico', 'saude', 'checkup', 'diag'], prefix: '!', permission: 'ADMINS', description: 'Mostra diagnóstico completo do grupo: proteções, bot admin, fuso, IA e módulos', category: 'grupo', moduleKey: 'moderation_core' },
  { commandKey: 'painel', triggerName: 'painel', aliases: ['dashboard', 'configbot'], prefix: '!', permission: 'ADMINS', description: 'Exibe resumo executivo, links do painel web e atalhos de gestão', category: 'grupo', moduleKey: 'moderation_core' },
  { commandKey: 'menuadmin', triggerName: 'menuadmin', aliases: ['adminmenu', 'miniapp', 'gestao'], prefix: '!', permission: 'ADMINS', description: 'Abre o Mini-App interativo exclusivo de administração do grupo', category: 'grupo', moduleKey: 'core' },
  { commandKey: 'bot', triggerName: 'bot', aliases: ['pausarbot', 'desativarbot', 'ativarbot', 'religarbot'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga o bot somente neste grupo (!bot off|on|status)', category: 'grupo', moduleKey: 'core' },
  { commandKey: 'fechar', triggerName: 'fechar', aliases: ['trancar', 'lock'], prefix: '!', permission: 'ADMINS', description: 'Fecha o grupo permitindo mensagens apenas de admins', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'abrir', triggerName: 'abrir', aliases: ['liberar', 'destrancar', 'unlock'], prefix: '!', permission: 'ADMINS', description: 'Reabre o grupo para mensagens de todos os membros', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'promover', triggerName: 'promover', aliases: ['tornaradm', 'elevar'], prefix: '!', permission: 'ADMINS', description: 'Promove o membro marcado a administrador do grupo', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'rebaixar', triggerName: 'rebaixar', aliases: ['tiraradm', 'removeradm'], prefix: '!', permission: 'ADMINS', description: 'Remove o cargo de administrador do membro marcado', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'staff', triggerName: 'equipe', aliases: ['chamaradm', 'socorro', 'staff'], prefix: '!', permission: 'ADMINS', description: 'Envia alerta prioritário para o grupo da administração', category: 'grupo', moduleKey: 'moderation_core' },
  { commandKey: 'todos', triggerName: 'todos', aliases: ['marcartodos', 'geral', 'all'], prefix: '!', permission: 'ADMINS', description: 'Menciona todos os membros do grupo em aviso oficial', category: 'grupo', moduleKey: 'moderation_core' },
  { commandKey: 'linkgrupo', triggerName: 'link', aliases: ['convite', 'linkconvite', 'linkgrupo'], prefix: '!', permission: 'ADMINS', description: 'Gera e exibe o link oficial de convite do grupo', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'revogarlink', triggerName: 'reset', aliases: ['novolink', 'resetar', 'resetlink', 'redefinirlink', 'revogarlink'], prefix: '!', permission: 'ADMINS', description: 'Reseta o link de convite deste grupo e gera um novo', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'resettodos', triggerName: 'reset_todos', aliases: ['resettodos', 'resetartodos', 'resetar_todos'], prefix: '!', permission: 'ADMINS', description: 'Reseta os links de todos os grupos e comunidades administradas', category: 'grupo', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'inativos', triggerName: 'inativos', aliases: ['fantasmas'], prefix: '!', permission: 'ADMINS', description: 'Lista membros inativos segundo dias e mínimo de mensagens', category: 'grupo', moduleKey: 'inactivity' },

  // =========================================================================
  // 3. MODERAÇÃO & MUTES (10)
  // =========================================================================
  { commandKey: 'warns', triggerName: 'advertencias', aliases: ['faltas', 'pontos', 'warns', 'strikes'], prefix: '!', permission: 'ALL', description: 'Consulta a contagem de advertências de um membro', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'ban', triggerName: 'banir', aliases: ['expulsar', 'remover', 'retirar', 'kick', 'banimento', 'banirbl', 'ban'], prefix: '!', permission: 'ADMINS', description: 'Expulsa/remove o membro marcado (!banir / !expulsar — adicione "ln" para Lista Negra Global)', category: 'moderacao', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'warn', triggerName: 'advertir', aliases: ['notificar', 'falta', 'warn', 'strike'], prefix: '!', permission: 'ADMINS', description: 'Aplica uma advertência e remove ao atingir o limite', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'unwarn', triggerName: 'desadvertir', aliases: ['perdoar', 'limparfalta', 'unwarn', 'limparfaltas', 'zerarfaltas', 'perdoartudo', 'zeraradvertencias'], prefix: '!', permission: 'ADMINS', description: 'Remove 1 advertência do membro (ou zera todas com !limparfaltas / !desadvertir @membro tudo)', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'apagar', triggerName: 'apagar', aliases: ['excluir', 'apagarmsg', 'del', 'delete'], prefix: '!', permission: 'ADMINS', description: 'Apaga a mensagem respondida no chat', category: 'moderacao', moduleKey: 'moderation_core', requiresBotAdmin: true },
  { commandKey: 'mute', triggerName: 'mutar', aliases: ['mute', 'silenciar'], prefix: '!', permission: 'ADMINS', description: 'Silencia um membro apagando mensagens temporariamente (!mutar @membro 15)', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'desmute', triggerName: 'desmutar', aliases: ['desmute'], prefix: '!', permission: 'ADMINS', description: 'Remove o silenciamento ativo de um membro', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'mutados', triggerName: 'mutados', aliases: ['silenciados'], prefix: '!', permission: 'ADMINS', description: 'Lista todos os membros atualmente silenciados no grupo', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'reportar', triggerName: 'reportar', aliases: ['denunciar', 'report'], prefix: '!', permission: 'ALL', description: 'Denuncia uma mensagem/membro para a equipe de administradores', category: 'moderacao', moduleKey: 'moderation_core' },
  { commandKey: 'resolver', triggerName: 'resolver', aliases: ['fecharreport', 'resolvido'], prefix: '!', permission: 'ADMINS', description: 'Marca um ticket de denúncia REP-XXXX como resolvido ou descartado', category: 'moderacao', moduleKey: 'moderation_core' },

  // =========================================================================
  // 4. BLINDAGEM & LISTAS (7)
  // =========================================================================
  { commandKey: 'blacklist', triggerName: 'listanegra', aliases: ['ln', 'proibirnumero', 'blacklist', 'bl'], prefix: '!', permission: 'ADMINS', description: 'Adiciona número/usuário à Lista Negra Global e remove', category: 'seguranca', moduleKey: 'anti_spam' },
  { commandKey: 'unblacklist', triggerName: 'removerlista', aliases: ['desbanir', 'tirarln', 'unblacklist', 'unbl'], prefix: '!', permission: 'ADMINS', description: 'Remove um número da Lista Negra Global', category: 'seguranca', moduleKey: 'anti_spam' },
  { commandKey: 'whitelist', triggerName: 'listabranca', aliases: ['lb', 'liberarnumero', 'whitelist', 'wl'], prefix: '!', permission: 'ADMINS', description: 'Autoriza número internacional/exceção na Lista Branca', category: 'seguranca', moduleKey: 'anti_spam' },
  { commandKey: 'antilink', triggerName: 'antilink', aliases: ['links', 'travarlinks'], prefix: '!', permission: 'ADMINS', description: 'Define nível do bloqueio (!antilink desligado|grupos|liberados|tudo)', category: 'seguranca', moduleKey: 'anti_spam' },
  { commandKey: 'internacional', triggerName: 'internacional', aliases: ['ddi', 'estrangeiros'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga o bloqueio de números estrangeiros', category: 'seguranca', moduleKey: 'shield_media' },
  { commandKey: 'bloquear', triggerName: 'bloquear', aliases: ['rejeitar', 'recusar'], prefix: '!', permission: 'ADMINS', description: 'Bloqueia mídia em revisão (!bloquear REV-XXXX [banir])', category: 'seguranca', moduleKey: 'shield_media' },
  { commandKey: 'antiflood', triggerName: 'antiflood', aliases: ['rajada', 'travaspam'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga proteção contra rajada de mensagens', category: 'seguranca', moduleKey: 'anti_spam' },
  { commandKey: 'panico', triggerName: 'panico', aliases: ['botgeral', 'desativargeral', 'retomargeral', 'desativarpanico', 'killswitch'], prefix: '!', permission: 'OWNER', description: 'Desliga ou religa o bot em TODOS os grupos imediatamente (Kill Switch Geral)', category: 'seguranca', moduleKey: 'core' },

  // =========================================================================
  // 5. IA, MENSAGENS, STICKER-CMD & APRESENTAÇÃO (9)
  // =========================================================================
  { commandKey: 'resumir', triggerName: 'resumir', aliases: ['resumochat', 'sintese', 'resumo'], prefix: '!', permission: 'ALL', description: 'Usa a IA para resumir os últimos assuntos do grupo', category: 'automacao', moduleKey: 'ai_chat' },
  { commandKey: 'perguntar', triggerName: 'perguntar', aliases: ['pergunte', 'responder', 'ask'], prefix: '!', permission: 'ALL', description: 'Faz uma pergunta direta para a Inteligência Artificial', category: 'automacao', moduleKey: 'ai_chat' },
  { commandKey: 'aprovar', triggerName: 'aprovar', aliases: ['aprovado', 'aceitar'], prefix: '!', permission: 'ADMINS', description: 'Aprova apresentação de membro ou ticket REV-XXXX', category: 'automacao', moduleKey: 'presentation' },
  { commandKey: 'isentar', triggerName: 'isentar', aliases: ['isento', 'dispensar'], prefix: '!', permission: 'ADMINS', description: 'Isenta um membro da obrigatoriedade de apresentação', category: 'automacao', moduleKey: 'presentation' },
  { commandKey: 'pendentes', triggerName: 'pendentes', aliases: ['aguardando', 'fila'], prefix: '!', permission: 'ADMINS', description: 'Lista membros aguardando apresentação no grupo', category: 'automacao', moduleKey: 'presentation' },
  { commandKey: 'ia', triggerName: 'ia', aliases: ['robo', 'inteligencia', 'testaria', 'testia', 'diagnosticoia'], prefix: '!', permission: 'ADMINS', description: 'Liga, desliga ou testa a IA ao vivo no grupo (!ia ligar|desligar|testar ou !testaria)', category: 'automacao', moduleKey: 'ai_chat' },
  { commandKey: 'noturno', triggerName: 'noturno', aliases: ['modonoturno', 'dormir'], prefix: '!', permission: 'ADMINS', description: 'Agenda fechamento noturno (!noturno ligar 23:00 07:00)', category: 'automacao', moduleKey: 'night_mode' },
  { commandKey: 'apresentacao', triggerName: 'apresentacao', aliases: ['apresentar', 'boasvindas'], prefix: '!', permission: 'ADMINS', description: 'Configura apresentação obrigatória (!apresentacao ligar 120)', category: 'automacao', moduleKey: 'presentation' },
  { commandKey: 'stickercmd', triggerName: 'stickercmd', aliases: ['figcmd', 'figurinhacmd'], prefix: '!', permission: 'ADMINS', description: 'Vincula uma figurinha respondida a qualquer comando do bot', category: 'automacao', moduleKey: 'auto_sticker' },

  // =========================================================================
  // 6. UTILIDADES, ANOTAÇÕES & AFK (5)
  // =========================================================================
  { commandKey: 'anotar', triggerName: 'anotar', aliases: ['salvarnota'], prefix: '!', permission: 'ADMINS', description: 'Salva ou atualiza anotação rápida (!anotar titulo | conteúdo)', category: 'utilidades', moduleKey: 'notes_afk' },
  { commandKey: 'nota', triggerName: 'nota', aliases: ['vernota'], prefix: '!', permission: 'ALL', description: 'Exibe uma anotação salva do grupo (!nota titulo)', category: 'utilidades', moduleKey: 'notes_afk' },
  { commandKey: 'notas', triggerName: 'notas', aliases: ['listarnotas'], prefix: '!', permission: 'ALL', description: 'Lista todas as anotações disponíveis neste grupo', category: 'utilidades', moduleKey: 'notes_afk' },
  { commandKey: 'delnota', triggerName: 'delnota', aliases: ['apagarnota', 'removernota'], prefix: '!', permission: 'ADMINS', description: 'Exclui uma anotação salva (!delnota titulo)', category: 'utilidades', moduleKey: 'notes_afk' },
  { commandKey: 'afk', triggerName: 'afk', aliases: ['ausente'], prefix: '!', permission: 'ALL', description: 'Define seu status como ausente com motivo personalizado', category: 'utilidades', moduleKey: 'notes_afk' },

  // =========================================================================
  // 7. JOGOS DE CHAT & ARCADE HTML5 (10)
  // =========================================================================
  { commandKey: 'forca', triggerName: 'forca', aliases: [], prefix: '!', permission: 'ALL', description: 'Inicia ou joga uma rodada de Jogo da Forca no chat', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'termo', triggerName: 'termo', aliases: ['wordle'], prefix: '!', permission: 'ALL', description: 'Jogo diário de adivinhar palavras de 5 letras (!termo livro)', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'gartic', triggerName: 'gartic', aliases: ['desenho', 'dica'], prefix: '!', permission: 'ALL', description: 'Adivinhe a palavra a partir da dica temática (!gartic palpite)', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'anagrama', triggerName: 'anagrama', aliases: [], prefix: '!', permission: 'ALL', description: 'Desembaralhe as letras para descobrir a palavra oculta', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'quiz', triggerName: 'quiz', aliases: ['perguntaquiz'], prefix: '!', permission: 'ALL', description: 'Perguntas e respostas rápidas no chat do grupo', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'eununca', triggerName: 'eununca', aliases: ['eujaeununca'], prefix: '!', permission: 'ALL', description: 'Sorteia uma rodada clássica de "Eu Nunca..." para o grupo', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'roletarussa', triggerName: 'roletarussa', aliases: ['roleta'], prefix: '!', permission: 'ALL', description: 'Roleta russa aleatória de 1 em 6 chances no chat', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'caracoroa', triggerName: 'caracoroa', aliases: ['moeda'], prefix: '!', permission: 'ALL', description: 'Joga cara ou coroa instantaneamente no chat', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'ppt', triggerName: 'ppt', aliases: ['jokenpo'], prefix: '!', permission: 'ALL', description: 'Pedra, Papel ou Tesoura contra o bot (!ppt pedra)', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'jogos', triggerName: 'jogos', aliases: ['arcade', 'games'], prefix: '!', permission: 'ALL', description: 'Lista e busca nos 216 jogos HTML5 interativos no navegador', category: 'jogos', moduleKey: 'fun_games' },

  // =========================================================================
  // 8. DIVERSÃO, SORTEIOS, RELACIONAMENTOS & FUTEBOL (11)
  // =========================================================================
  { commandKey: 'sorteio', triggerName: 'sorteio', aliases: ['criarsorteio'], prefix: '!', permission: 'ADMINS', description: 'Abre um novo sorteio oficial no grupo (!sorteio Prêmio)', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'participar', triggerName: 'participar', aliases: ['entrarsorteio'], prefix: '!', permission: 'ALL', description: 'Confirma sua participação no sorteio ativo do grupo', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'sortear', triggerName: 'sortear', aliases: ['finalizarsorteio'], prefix: '!', permission: 'ADMINS', description: 'Sorteia aleatoriamente o vencedor e encerra o sorteio', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'medidor', triggerName: 'medidor', aliases: ['porcentagem'], prefix: '!', permission: 'ALL', description: 'Calcula porcentagem aleatória em categorias de humor (!medidor sorte @membro)', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'perfilzueiro', triggerName: 'perfilzueiro', aliases: ['ficha'], prefix: '!', permission: 'ALL', description: 'Gera uma ficha divertida aleatória para você ou @membro', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'namorar', triggerName: 'namorar', aliases: ['pediremnamoro'], prefix: '!', permission: 'ALL', description: 'Registra relacionamento de namoro com @membro no grupo', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'casar', triggerName: 'casar', aliases: ['casamento'], prefix: '!', permission: 'ALL', description: 'Oficializa casamento simbólico com @membro no grupo', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'divorciar', triggerName: 'divorciar', aliases: ['terminar'], prefix: '!', permission: 'ALL', description: 'Encerra seu relacionamento atual registrado no grupo', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'futebol', triggerName: 'futebol', aliases: ['jogoshoje', 'placar'], prefix: '!', permission: 'ALL', description: 'Mostra partidas e agenda de futebol do dia', category: 'diversao', moduleKey: 'fun_social' },

  // =========================================================================
  // 9. ECONOMIA GOLD, BANCO, TRABALHO & LOJA (9)
  // =========================================================================
  { commandKey: 'gold', triggerName: 'gold', aliases: ['saldo', 'carteira'], prefix: '!', permission: 'ALL', description: 'Consulta saldo na carteira, banco e energia na Economia Gold', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'daily', triggerName: 'daily', aliases: ['diaria', 'resgatar'], prefix: '!', permission: 'ALL', description: 'Resgata sua recompensa diária e restaura energia', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'trabalhar', triggerName: 'trabalhar', aliases: ['work', 'emprego'], prefix: '!', permission: 'ALL', description: 'Trabalha no cargo atual para ganhar moedas Gold', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'depositar', triggerName: 'depositar', aliases: ['dep'], prefix: '!', permission: 'ALL', description: 'Transfere moedas da carteira para proteção no banco', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'sacar', triggerName: 'sacar', aliases: ['saque'], prefix: '!', permission: 'ALL', description: 'Retira moedas do banco para sua carteira no chat', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'pixgold', triggerName: 'pixgold', aliases: ['doar', 'transferirgold'], prefix: '!', permission: 'ALL', description: 'Transfere moedas da carteira para @membro (!pixgold @membro 50)', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'roubar', triggerName: 'roubar', aliases: ['assaltar'], prefix: '!', permission: 'ALL', description: 'Tenta assaltar a carteira de @membro (respeitando Escudo)', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'comprar', triggerName: 'comprar', aliases: ['loja', 'shop'], prefix: '!', permission: 'ALL', description: 'Abre a loja do grupo ou compra item (!comprar escudo)', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'rankgold', triggerName: 'rankgold', aliases: ['topgold', 'ricos'], prefix: '!', permission: 'ALL', description: 'Exibe o ranking de riqueza (carteira + banco) do grupo', category: 'economia', moduleKey: 'economy_core' },

  // =========================================================================
  // 10. CASSINO (5)
  // =========================================================================
  { commandKey: 'slot', triggerName: 'slot', aliases: ['cacaniquel', 'caca'], prefix: '!', permission: 'ALL', description: 'Caça-níqueis 3 rolos apostando moedas Gold (!slot 50)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'double', triggerName: 'double', aliases: ['blaze'], prefix: '!', permission: 'ALL', description: 'Roleta de cores vermelho (2x), preto (2x) ou branco (5x)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'aviator', triggerName: 'aviator', aliases: ['aviao', 'crash'], prefix: '!', permission: 'ALL', description: 'Aposta multiplicadora estilo crash (!aviator 50 2.5)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'caixa', triggerName: 'caixa', aliases: ['caixamisteriosa'], prefix: '!', permission: 'ALL', description: 'Abre caixa misteriosa com multiplicadores (!caixa 2 50)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'corrida', triggerName: 'corrida', aliases: ['cavalos'], prefix: '!', permission: 'ALL', description: 'Aposta em corrida rápida no grupo (!corrida 1 50)', category: 'cassino', moduleKey: 'economy_casino' },

  // =========================================================================
  // 11. RPG, MINERAÇÃO, PESCA, FAZENDA & ARENA (7)
  // =========================================================================
  { commandKey: 'minerar', triggerName: 'minerar', aliases: ['mina'], prefix: '!', permission: 'ALL', description: 'Escava minérios em busca de recompensas Gold (cooldown 5m)', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'pescar', triggerName: 'pescar', aliases: ['pesca'], prefix: '!', permission: 'ALL', description: 'Pesca peixes raros para venda instantânea no grupo', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'fazenda', triggerName: 'fazenda', aliases: ['plantacao', 'plantar', 'semente', 'colher', 'colheita'], prefix: '!', permission: 'ALL', description: 'Gerencia sua fazenda: ver status (!fazenda), plantar (!plantar trigo) ou colher (!colher)', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'dungeon', triggerName: 'dungeon', aliases: ['masmorra'], prefix: '!', permission: 'ALL', description: 'Enfrenta andares de dungeon com seu herói para ganhar Gold e ATK', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'arena', triggerName: 'arena', aliases: ['pvp', 'duelar'], prefix: '!', permission: 'ALL', description: 'Duelo PvP contra outro membro valendo ELO e moedas Gold', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'rpg', triggerName: 'rpg', aliases: ['heroi', 'classe', 'skins'], prefix: '!', permission: 'ALL', description: 'Abre sua ficha de RPG, escolhe classe, habilidades e equipamentos', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'pet', triggerName: 'pet', aliases: ['mascote'], prefix: '!', permission: 'ALL', description: 'Adota, alimenta e treina seu mascote de batalha no RPG', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'torre', triggerName: 'torre', aliases: ['torreinfinita'], prefix: '!', permission: 'ALL', description: 'Escala andares da Torre Infinita com recompensas progressivas', category: 'rpg', moduleKey: 'economy_rpg' },
  { commandKey: 'boss', triggerName: 'boss', aliases: ['chefe', 'raid'], prefix: '!', permission: 'ALL', description: 'Ataca o Chefe diário do grupo em raid cooperativa valendo Gold', category: 'rpg', moduleKey: 'economy_rpg' },

  // =========================================================================
  // 12. SUBMÓDULOS AVANÇADOS GOLD & CASSINO EXTRA (16)
  // =========================================================================
  { commandKey: 'cofre', triggerName: 'cofre', aliases: ['pote'], prefix: '!', permission: 'ALL', description: 'Consulta ou doa moedas para o Cofre Comunitário do grupo', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'loteria', triggerName: 'loteria', aliases: ['bilhete'], prefix: '!', permission: 'ALL', description: 'Compra bilhete ou realiza o sorteio da Loteria do grupo', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'chuva', triggerName: 'chuva', aliases: ['chuvagold', 'rain'], prefix: '!', permission: 'ALL', description: 'Faz chover moedas Gold para os membros ativos no chat', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'conquistas', triggerName: 'conquistas', aliases: ['medalhas', 'trofeus'], prefix: '!', permission: 'ALL', description: 'Exibe suas medalhas e conquistas desbloqueadas no grupo', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'energia', triggerName: 'energia', aliases: ['stamina'], prefix: '!', permission: 'ALL', description: 'Mostra sua energia atual para ações de trabalho e RPG', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'emprestimo', triggerName: 'emprestimo', aliases: ['credito', 'emprestar'], prefix: '!', permission: 'ALL', description: 'Solicita ou quita empréstimo no banco do grupo', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'investir', triggerName: 'investir', aliases: ['aplicar', 'rendimento'], prefix: '!', permission: 'ALL', description: 'Aplica ou resgata moedas com rendimento automático', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'craft', triggerName: 'craft', aliases: ['forjar', 'forja'], prefix: '!', permission: 'ALL', description: 'Transforma recursos e moedas em equipamentos na Forja', category: 'economia', moduleKey: 'economy_rpg' },
  { commandKey: 'mercado', triggerName: 'mercado', aliases: ['market', 'vender'], prefix: '!', permission: 'ALL', description: 'Compra e vende itens entre membros do grupo (!mercado)', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'duelo', triggerName: 'duelo', aliases: ['apostar', 'x1'], prefix: '!', permission: 'ALL', description: 'Desafio 1 contra 1 apostando moedas Gold (!duelo @membro 50)', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'vinganca', triggerName: 'vinganca', aliases: ['revanche'], prefix: '!', permission: 'ALL', description: 'Dá o troco contra o último membro que assaltou sua carteira', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'missoes', triggerName: 'missoes', aliases: ['quests', 'tarefas'], prefix: '!', permission: 'ALL', description: 'Exibe o progresso das suas missões diárias no grupo', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'emojigold', triggerName: 'emojigold', aliases: ['desafioemoji'], prefix: '!', permission: 'ADMINS', description: 'Lança manualmente o desafio relâmpago de Emoji Gold no grupo', category: 'economia', moduleKey: 'economy_core' },
  { commandKey: 'blackjack', triggerName: 'blackjack', aliases: ['21', 'vinteeum'], prefix: '!', permission: 'ALL', description: 'Joga Blackjack 21 contra a banca valendo Gold (!blackjack 50)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'jackpot', triggerName: 'jackpot', aliases: ['acumulado'], prefix: '!', permission: 'ALL', description: 'Gira o Mega Jackpot acumulado do grupo (!jackpot 50)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'bicho', triggerName: 'bicho', aliases: ['jogodobicho'], prefix: '!', permission: 'ALL', description: 'Aposta nos 25 animais do Jogo do Bicho (!bicho leao 50)', category: 'cassino', moduleKey: 'economy_casino' },
  { commandKey: 'bingo', triggerName: 'bingo', aliases: ['cartela'], prefix: '!', permission: 'ALL', description: 'Sorteia cartela rápida de Bingo valendo Gold (!bingo 50)', category: 'cassino', moduleKey: 'economy_casino' },

  // =========================================================================
  // 13. JOGOS EXTRAS, TABULEIRO & BRINCADEIRAS SOCIAIS (9)
  // =========================================================================
  { commandKey: 'akinator', triggerName: 'akinator', aliases: ['genio'], prefix: '!', permission: 'ALL', description: 'O gênio tenta adivinhar o personagem em que você está pensando', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'velha', triggerName: 'velha', aliases: ['jogodavelha'], prefix: '!', permission: 'ALL', description: 'Partida de Jogo da Velha contra um amigo no chat (!velha @membro)', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'damas', triggerName: 'damas', aliases: ['tabuleiro'], prefix: '!', permission: 'ALL', description: 'Desafio rápido de Damas contra outro membro (!damas @membro)', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'charada', triggerName: 'charada', aliases: ['enigma'], prefix: '!', permission: 'ALL', description: 'Lança ou responde uma charada no grupo valendo prêmio', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'adivinha', triggerName: 'adivinha', aliases: ['numero'], prefix: '!', permission: 'ALL', description: 'Adivinhe o número secreto de 1 a 10 (!adivinha 7)', category: 'jogos', moduleKey: 'fun_games' },
  { commandKey: 'printfake', triggerName: 'printfake', aliases: ['fakemsg', 'citacao'], prefix: '!', permission: 'ALL', description: 'Cria uma citação/print falso divertido (!printfake @membro | frase)', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'casal', triggerName: 'casal', aliases: ['ship', 'shippar'], prefix: '!', permission: 'ALL', description: 'Calcula afinidade de casal entre dois membros do grupo', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'top5', triggerName: 'top5', aliases: ['top3', 'rankzueiro'], prefix: '!', permission: 'ALL', description: 'Monta um Top 5 aleatório engraçado no grupo (!top5 mais ricos)', category: 'diversao', moduleKey: 'fun_social' },
  { commandKey: 'tapa', triggerName: 'tapa', aliases: ['beijar', 'beijo', 'abracar', 'abraco', 'chute', 'cafune', 'dancar'], prefix: '!', permission: 'ALL', description: 'Interação social animada mencionando @membro (!beijar, !abracar, !tapa, !chute, !cafune, !dancar)', category: 'diversao', moduleKey: 'fun_social' },

  // =========================================================================
  // 14. MÍDIA, FIGURINHAS (!s, !ttp/!brat), EFEITOS, ÁUDIO & PESQUISA (8)
  // =========================================================================
  { commandKey: 'sticker', triggerName: 's', aliases: ['f', 'fig', 'sticker', 'figurinha', 'figia', 'stickerai', 'figmodelo', 'figestilo'], prefix: '!', permission: 'ALL', description: 'Cria figurinha de imagem, vídeo, áudio ou texto em 12 estilos (!s modelos, !s neon, !s polaroid, !s quote, !s audio)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'saudio', triggerName: 'saudio', aliases: ['fga', 'figa', 'fgaudio', 'faudio', 'figsom', 'stickervoz', 'figaudio', 'audiofig', 'figvoz', 'stickeraudio', 'vincularaudio'], prefix: '!', permission: 'ALL', description: 'Cria Figurinha Falante com Áudio (!fga / !saudio) a partir de link YouTube, GIF/Tenor/Giphy, vídeo, áudio, foto ou texto com voz humana!', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'quote', triggerName: 'quote', aliases: ['q', 'figquote', 'figbalao', 'balao'], prefix: '!', permission: 'ALL', description: 'Transforma qualquer mensagem respondida em figurinha estilo balão de citação com foto de perfil', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'fignome', triggerName: 'fignome', aliases: ['rename', 'take', 'exif', 'figpack'], prefix: '!', permission: 'ALL', description: 'Muda o nome do Pacote e Autor (EXIF) de uma figurinha respondida (!fignome MeuPack | MeuNome)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'toimg', triggerName: 'toimg', aliases: ['paraimg', 'figimg', 'imgfig'], prefix: '!', permission: 'ALL', description: 'Converte uma figurinha respondida em imagem PNG em alta definição', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'ttp', triggerName: 'ttp', aliases: ['attp', 'brat', 'figbrat'], prefix: '!', permission: 'ALL', description: 'Cria figurinha estilizada de texto (!ttp Olá, !attp Animado RGB ou !brat texto verde neon)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'figpronta', triggerName: 'figmeme', aliases: ['figanime', 'figemoji', 'figdesenho', 'figraiva', 'figpronta'], prefix: '!', permission: 'ALL', description: 'Envia figurinhas prontas por categoria (anime, meme, emoji, desenho, raiva)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'efeito', triggerName: 'efeito', aliases: ['filtro', 'meme'], prefix: '!', permission: 'ALL', description: 'Aplica filtros (cinza, sepia, inverter, blur, espelhar, meme) na imagem', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'play', triggerName: 'play', aliases: ['baixar', 'musica', 'download', 'yt', 'tiktok', 'ytmp3', 'ytmp4'], prefix: '!', permission: 'ALL', description: 'Busca música/vídeo no YouTube e oferece download em MP3 ou Vídeo MP4 (!play nome ou link)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'voz', triggerName: 'voz', aliases: ['tts', 'efeitoaudio', 'falar'], prefix: '!', permission: 'ALL', description: 'Converte texto ou aplica efeito de áudio no grupo (!voz texto)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'letra', triggerName: 'letra', aliases: ['lyrics'], prefix: '!', permission: 'ALL', description: 'Pesquisa a letra ou informações de uma música (!letra artista - música)', category: 'midia', moduleKey: 'auto_sticker' },
  { commandKey: 'pesquisar', triggerName: 'pesquisar', aliases: ['busca', 'google', 'imagem'], prefix: '!', permission: 'ALL', description: 'Pesquisa rápida de conteúdo ou enciclopédia no chat (!pesquisar tema)', category: 'midia', moduleKey: 'auto_sticker' },

  // =========================================================================
  // 15. GESTÃO DO DONO, ALUGUEL PIX, FUSO & CHANGELOGS (4)
  // =========================================================================
  { commandKey: 'aluguel', triggerName: 'aluguel', aliases: ['vencimento', 'assinaturagrupo', 'renovar', 'pixaluguel', 'pagaraluguel'], prefix: '!', permission: 'ADMINS', description: 'Consulta vencimento do aluguel ou gera PIX de renovação (!aluguel / !renovar)', category: 'gestao', moduleKey: 'core' },
  { commandKey: 'divulgar', triggerName: 'divulgar', aliases: ['transmissao', 'aviso_geral'], prefix: '!', permission: 'OWNER', description: 'Envia aviso/divulgação para os grupos administrados pelo bot', category: 'gestao', moduleKey: 'core' },
  { commandKey: 'fuso', triggerName: 'fuso', aliases: ['horario', 'hora', 'timezone'], prefix: '!', permission: 'ALL', description: 'Mostra ou altera o fuso horário sincronizado do bot (!fuso America/Sao_Paulo)', category: 'gestao', moduleKey: 'core' },
  { commandKey: 'changelogs', triggerName: 'changelogs', aliases: ['novidades', 'versao', 'atualizacoes'], prefix: '!', permission: 'ALL', description: 'Exibe o que mudou nas últimas versões do NexusWA Bot', category: 'geral', moduleKey: 'core' },
  // === SUPER-UPGRADE v3: CLUBE VIP & NEXUSMIND IA ===
  { commandKey: 'vip', triggerName: 'vip', aliases: ['assinar', 'clubevip', 'meuvip'], prefix: '!', permission: 'ALL', description: 'Exibe planos do Clube VIP com PIX automático ou validade do seu VIP', category: 'gestao', moduleKey: 'core' },
  { commandKey: 'memorias', triggerName: 'memorias', aliases: ['lembrar', 'memoria', 'cerebro', 'nexusmind'], prefix: '!', permission: 'ALL', description: 'Lista ou ensina uma memória individual da IA para este grupo (!lembrar fato)', category: 'automacao', moduleKey: 'ai_chat' },
  { commandKey: 'momento', triggerName: 'momento', aliases: ['hall', 'perola', 'momentos'], prefix: '!', permission: 'ALL', description: 'Eterniza uma frase respondida no Hall da Fama ou lista momentos do grupo', category: 'diversao', moduleKey: 'ai_chat' },
  { commandKey: 'memegrupo', triggerName: 'memegrupo', aliases: ['memeia', 'fazermeme'], prefix: '!', permission: 'ALL', description: 'Cria um meme + figurinha WebP usando memórias e momentos reais deste grupo', category: 'diversao', moduleKey: 'auto_sticker' },
  { commandKey: 'perfilia', triggerName: 'perfilia', aliases: ['meuperfilia', 'oqueiasabe'], prefix: '!', permission: 'ALL', description: 'Mostra o que a IA NexusMind aprendeu sobre você neste grupo', category: 'automacao', moduleKey: 'ai_chat' },
  // === SUPER-UPGRADE v5: ESTUDOS INTERATIVOS & BUSCADOR DE PDF ===
  { commandKey: 'estudo', triggerName: 'estudo', aliases: ['estudos', 'debate', 'temaestudo'], prefix: '!', permission: 'ALL', description: 'Exibe o estudo ativo do grupo ou publica/encerra um novo debate (!estudo novo [tema] / !estudo encerrar)', category: 'automacao', moduleKey: 'ai_chat' },
  { commandKey: 'pdf', triggerName: 'pdf', aliases: ['buscarpdf', 'apostila', 'livro'], prefix: '!', permission: 'ALL', description: 'Busca um arquivo PDF no acervo pré-gravado ou na internet, baixa e envia no grupo (!pdf nome)', category: 'midia', moduleKey: 'core' },
];

export const DEPRECATED_MERGED_SYSTEM_KEYS = new Set([
  'kick',
  'zeraradvertencias',
  'diagnostico',
  'figia',
  'brat',
  'beijar',
  'abracar',
  'plantar',
  'colher',
  'renovar',
]);

const CONSOLIDATED_ALIAS_SYNC_KEYS = new Set([
  'ban',
  'unwarn',
  'status',
  'sticker',
  'ttp',
  'tapa',
  'fazenda',
  'aluguel',
]);

const LEGACY_ENGLISH_TRIGGERS = new Set([
  'ban',
  'kick',
  'warn',
  'unwarn',
  'warns',
  'blacklist',
  'unblacklist',
  'whitelist',
  'status',
  'staff',
  'ping',
  'novolink',
]);

export interface CommandDiagnosticIssue {
  id: string;
  severity: 'warn' | 'error' | 'info';
  kind: 'duplicate_trigger' | 'invalid_regex' | 'module_disabled' | 'bot_not_admin' | 'deleted_defaults';
  title: string;
  detail: string;
  commandIds?: string[];
  commandKey?: string;
}

class CommandService {
  private readonly cache = new Map<string, { expiresAt: number; items: TenantCommand[] }>();

  public invalidateCache(tenantId: string): void {
    this.cache.delete(tenantId);
  }

  private mapRow(r: any): TenantCommand {
    let aliases: string[] = [];
    try {
      aliases = JSON.parse(r.aliases_json || '[]');
    } catch {}
    return {
      id: r.id,
      tenantId: r.tenant_id,
      commandKey: r.command_key,
      triggerName: r.trigger_name,
      aliases: Array.isArray(aliases) ? aliases : [],
      prefix: r.prefix || '!',
      permission: (r.permission || 'ADMINS') as CommandPermission,
      isEnabled: Boolean(r.is_enabled),
      deleteTriggerMsg: Boolean(r.delete_trigger_msg),
      description: r.description || '',
      customReply: r.custom_reply || null,
      category: r.category || 'geral',
      moduleKey: r.module_key || 'core',
      execCount: Number(r.exec_count || 0),
      deniedCount: Number(r.denied_count || 0),
      lastExecutedAt: r.last_executed_at ? new Date(r.last_executed_at).toISOString() : null,
      isSystem: Boolean(r.is_system),
      cooldownSeconds: Number(r.cooldown_seconds ?? 3),
      autoDeleteReplySec: Number(r.auto_delete_reply_sec ?? 0),
      requiresBotAdmin: Boolean(r.requires_bot_admin),
      triggerMode: (r.trigger_mode || 'PREFIX') as 'PREFIX' | 'KEYWORD' | 'REGEX',
    };
  }

  public async listDeletedSystemKeys(tenantId: string): Promise<string[]> {
    return await commandsRepository.listDeletedSystemKeys(tenantId).catch(() => []);
  }

  public async ensureTenantCommands(tenantId: string): Promise<void> {
    const [existing, deletedKeys] = await Promise.all([
      commandsRepository.listCommandSyncRows(tenantId),
      commandsRepository.listDeletedSystemKeys(tenantId).catch(() => []),
    ]);

    const byKey = new Map<string, any>();
    for (const r of existing) {
      byKey.set(String(r.command_key), r);
    }
    const tombstones = new Set<string>(deletedKeys);

    let changed = false;

    // Remove comandos nativos redundantes que foram unificados em comandos canônicos com aliases retrocompatíveis
    for (const obsoleteKey of DEPRECATED_MERGED_SYSTEM_KEYS) {
      const legacyRow = byKey.get(obsoleteKey);
      if (legacyRow && legacyRow.is_system) {
        await commandsRepository.deleteSystemCommandByKey(tenantId, obsoleteKey).catch(() => {});
        byKey.delete(obsoleteKey);
        changed = true;
      }
    }

    for (const c of DEFAULT_SYSTEM_COMMANDS) {
      const row = byKey.get(c.commandKey);
      if (!row) {
        if (tombstones.has(c.commandKey)) continue;
        await commandsRepository.insertSystemCommandIgnore({
          id: uuidv4(),
          tenantId,
          commandKey: c.commandKey,
          triggerName: c.triggerName,
          aliasesJson: JSON.stringify(c.aliases),
          prefix: c.prefix,
          permission: c.permission,
          description: c.description,
          category: c.category,
          moduleKey: c.moduleKey || 'core',
          cooldownSeconds: c.cooldownSeconds ?? 3,
          requiresBotAdmin: Boolean(c.requiresBotAdmin),
        });
        changed = true;
      } else if (row.is_system) {
        const needsLegacyTranslation = LEGACY_ENGLISH_TRIGGERS.has(String(row.trigger_name)) || c.commandKey === 'menu';
        const needsModuleSync = !row.module_key || (row.module_key === 'core' && c.moduleKey !== 'core');
        let needsMergedAliasSync = false;
        if (CONSOLIDATED_ALIAS_SYNC_KEYS.has(c.commandKey)) {
          let existingAliases: string[] = [];
          try {
            existingAliases = JSON.parse(row.aliases_json || '[]');
          } catch {}
          const aliasSet = new Set(existingAliases.map((a) => String(a).toLowerCase()));
          if (c.aliases.some((a) => !aliasSet.has(a.toLowerCase()))) {
            needsMergedAliasSync = true;
          }
        }
        if (needsLegacyTranslation || needsMergedAliasSync) {
          await commandsRepository.updateSystemCommandTranslation({
            id: row.id,
            tenantId,
            triggerName: needsLegacyTranslation ? c.triggerName : String(row.trigger_name || c.triggerName),
            aliasesJson: JSON.stringify(c.aliases),
            description: c.description,
            category: c.category,
            moduleKey: c.moduleKey || 'core',
          });
          changed = true;
        } else if (needsModuleSync) {
          await commandsRepository.updateSystemCommandModule(row.id, tenantId, c.moduleKey || 'core', c.category);
          changed = true;
        }
      }
    }
    if (changed) {
      this.invalidateCache(tenantId);
    }
  }

  public async listCommands(tenantId: string, useCache = true): Promise<TenantCommand[]> {
    const now = Date.now();
    if (useCache) {
      const hit = this.cache.get(tenantId);
      if (hit && hit.expiresAt > now) {
        return hit.items;
      }
    }
    await this.ensureTenantCommands(tenantId);
    const rows = await commandsRepository.listCommands(tenantId);
    const items = rows.map((r) => this.mapRow(r));
    this.cache.set(tenantId, { expiresAt: now + 30_000, items });
    return items;
  }

  public async deleteCommand(tenantId: string, id: string): Promise<{ commandKey: string; triggerName: string } | null> {
    const row = await commandsRepository.findCommandById(id, tenantId);
    if (!row) return null;
    const isKnownSystem = Boolean(row.is_system) || DEFAULT_SYSTEM_COMMANDS.some((c) => c.commandKey === row.command_key);
    await commandsRepository.deleteCommandAndRecordTombstone(id, tenantId, String(row.command_key), isKnownSystem);
    this.invalidateCache(tenantId);
    return { commandKey: String(row.command_key), triggerName: String(row.trigger_name) };
  }

  public async restoreSingleDefault(tenantId: string, commandKey: string): Promise<boolean> {
    const seed = DEFAULT_SYSTEM_COMMANDS.find((c) => c.commandKey === commandKey);
    if (!seed) return false;
    await commandsRepository.deleteTombstone(tenantId, commandKey).catch(() => {});
    await this.ensureTenantCommands(tenantId);
    this.invalidateCache(tenantId);
    return true;
  }

  public async resetDefaults(tenantId: string): Promise<TenantCommand[]> {
    await commandsRepository.deleteTombstone(tenantId).catch(() => {});
    await commandsRepository.deleteSystemCommands(tenantId);
    this.invalidateCache(tenantId);
    await this.ensureTenantCommands(tenantId);
    return this.listCommands(tenantId, false);
  }

  public async cloneCommand(tenantId: string, id: string): Promise<string | null> {
    const row = await commandsRepository.findCommandById(id, tenantId);
    if (!row) return null;
    const src = this.mapRow(row);
    const existing = await this.listCommands(tenantId, false);
    const usedTriggers = new Set(existing.map((c) => `${c.prefix}:${c.triggerName}`));
    let candidate = `${src.triggerName}_copia`;
    let suffix = 2;
    while (usedTriggers.has(`${src.prefix}:${candidate}`)) {
      candidate = `${src.triggerName}_copia${suffix++}`;
    }
    const newId = uuidv4();
    await commandsRepository.createCustomCommand({
      id: newId,
      tenantId,
      commandKey: src.commandKey,
      triggerName: candidate,
      aliasesJson: JSON.stringify([]),
      prefix: src.prefix,
      permission: src.permission,
      isEnabled: src.isEnabled,
      deleteTriggerMsg: src.deleteTriggerMsg,
      description: `${src.description} (Cópia)`,
      customReply: src.customReply,
      category: src.category || 'personalizado',
      moduleKey: src.moduleKey || 'core',
      cooldownSeconds: src.cooldownSeconds,
      autoDeleteReplySec: src.autoDeleteReplySec,
      requiresBotAdmin: src.requiresBotAdmin,
      triggerMode: src.triggerMode,
    });
    this.invalidateCache(tenantId);
    return newId;
  }

  public async bulkAction(
    tenantId: string,
    params: {
      ids: string[];
      action: 'enable' | 'disable' | 'delete' | 'set_prefix' | 'set_permission';
      prefix?: string;
      permission?: CommandPermission;
    }
  ): Promise<{ affected: number }> {
    const ids = Array.from(new Set((params.ids || []).filter(Boolean)));
    if (!ids.length) return { affected: 0 };

    let affected = 0;
    if (params.action === 'delete') {
      for (const id of ids) {
        const res = await this.deleteCommand(tenantId, id);
        if (res) affected++;
      }
      return { affected };
    }

    if (params.action === 'enable' || params.action === 'disable') {
      affected = await commandsRepository.bulkUpdateCommands(tenantId, ids, 'is_enabled', params.action === 'enable');
    } else if (params.action === 'set_prefix' && ['!', '/', '.', '#'].includes(String(params.prefix || ''))) {
      affected = await commandsRepository.bulkUpdateCommands(tenantId, ids, 'prefix', params.prefix);
    } else if (params.action === 'set_permission' && ['ALL', 'ADMINS', 'OWNER'].includes(String(params.permission || ''))) {
      affected = await commandsRepository.bulkUpdateCommands(tenantId, ids, 'permission', params.permission);
    }
    this.invalidateCache(tenantId);
    return { affected };
  }

  public recordUsage(tenantId: string, commandId: string, kind: 'exec' | 'denied'): void {
    commandsRepository.recordCommandUsage(tenantId, commandId, kind).catch(() => {});
  }

  public async diagnoseWorkspace(tenantId: string): Promise<{
    issues: CommandDiagnosticIssue[];
    deletedDefaults: DefaultCommandSeed[];
  }> {
    const [commands, deletedKeys, tenantBundle, groupRows] = await Promise.all([
      this.listCommands(tenantId, false),
      this.listDeletedSystemKeys(tenantId),
      tenantService.getById(tenantId),
      commandsRepository.listDiagnosticGroupConfigs(tenantId).catch(() => []),
    ]);

    const issues: CommandDiagnosticIssue[] = [];
    const active = commands.filter((c) => c.isEnabled);

    // 1. Duplicidade de gatilhos ou aliases no mesmo prefixo e modo
    const triggerMap = new Map<string, TenantCommand[]>();
    for (const c of active) {
      const mode = c.triggerMode || 'PREFIX';
      const tokens = [c.triggerName, ...(c.aliases || [])].map((t) => t.toLowerCase().trim()).filter(Boolean);
      for (const t of tokens) {
        const k = mode === 'PREFIX' ? `${c.prefix}:${t}` : `${mode}:${t}`;
        if (!triggerMap.has(k)) triggerMap.set(k, []);
        triggerMap.get(k)!.push(c);
      }
    }
    for (const [k, list] of triggerMap.entries()) {
      const uniqueIds = Array.from(new Set(list.map((c) => c.id)));
      if (uniqueIds.length > 1) {
        issues.push({
          id: `dup-${k}`,
          severity: 'warn',
          kind: 'duplicate_trigger',
          title: `Gatilho conflitante "${k}"`,
          detail: `${uniqueIds.length} comandos ativos disputam o mesmo gatilho: ${list.map((x) => `${x.prefix}${x.triggerName}`).join(', ')}.`,
          commandIds: uniqueIds,
        });
      }
    }

    // 2. Regex inválida ou insegura
    for (const c of active) {
      if (c.triggerMode === 'REGEX' && !isSafeRegexPattern(c.triggerName)) {
        issues.push({
          id: `regex-${c.id}`,
          severity: 'error',
          kind: 'invalid_regex',
          title: `Regex inválida ou arriscada em "${c.triggerName}"`,
          detail: `O padrão REGEX do comando ${c.triggerName} falhou na validação anti-ReDoS e foi bloqueado.`,
          commandIds: [c.id],
        });
      }
    }

    // 3. Módulos desativados globalmente vs comandos ativos
    const disabledMods = new Set(tenantBundle?.tenant.globalSettings.disabledModuleIds || []);
    for (const modId of disabledMods) {
      const activeInDisabledMod = active.filter((c) => c.moduleKey === modId);
      if (activeInDisabledMod.length > 0) {
        issues.push({
          id: `mod-${modId}`,
          severity: 'info',
          kind: 'module_disabled',
          title: `Módulo "${modId}" desativado com ${activeInDisabledMod.length} comandos ativos`,
          detail: `Os comandos do módulo "${modId}" não serão executados enquanto o módulo permanecer desabilitado na Central Modular.`,
          commandIds: activeInDisabledMod.map((c) => c.id),
        });
      }
    }

    // 4. Bot sem admin em grupos para comandos que exigem admin
    const noAdminGroups = groupRows.filter((g) => !g.bot_is_admin);
    const needAdminCmds = active.filter((c) => c.requiresBotAdmin);
    if (noAdminGroups.length > 0 && needAdminCmds.length > 0) {
      issues.push({
        id: 'bot-admin-missing',
        severity: 'warn',
        kind: 'bot_not_admin',
        title: `${noAdminGroups.length} grupo(s) sem o Bot como Administrador`,
        detail: `Comandos administrativos (${needAdminCmds.slice(0, 4).map((c) => c.prefix + c.triggerName).join(', ')}...) falharão nesses grupos até que o bot seja promovido.`,
      });
    }

    // 5. Comandos nativos excluídos que podem ser restaurados
    const deletedDefaults = DEFAULT_SYSTEM_COMMANDS.filter((c) => deletedKeys.includes(c.commandKey));
    if (deletedDefaults.length > 0) {
      issues.push({
        id: 'deleted-defaults-info',
        severity: 'info',
        kind: 'deleted_defaults',
        title: `${deletedDefaults.length} comando(s) nativo(s) removido(s) pelo usuário`,
        detail: `Eles permanecem ocultos do bot e do menu, mas podem ser reativados individualmente a qualquer hora.`,
      });
    }

    return { issues, deletedDefaults };
  }
}

export const commandService = new CommandService();
