import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';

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
}

export const DEFAULT_SYSTEM_COMMANDS: DefaultCommandSeed[] = [
  // Gerais (6)
  { commandKey: 'menu', triggerName: 'comandos', aliases: ['comando', 'ajuda', 'lista', 'opcoes'], prefix: '!', permission: 'ALL', description: 'Mostra a lista completa de comandos do grupo', category: 'geral' },
  { commandKey: 'regras', triggerName: 'regras', aliases: ['normas', 'diretrizes'], prefix: '!', permission: 'ALL', description: 'Exibe a descrição e regras oficiais do grupo', category: 'geral' },
  { commandKey: 'ping', triggerName: 'teste', aliases: ['ativo', 'latencia', 'sinal'], prefix: '!', permission: 'ALL', description: 'Verifica se o bot está ativo e o tempo de resposta', category: 'geral' },
  { commandKey: 'infogrupo', triggerName: 'info', aliases: ['sobre', 'grupo'], prefix: '!', permission: 'ALL', description: 'Exibe resumo do grupo, comunidade e administradores', category: 'geral' },
  { commandKey: 'meuperfil', triggerName: 'eu', aliases: ['perfil', 'meustatus'], prefix: '!', permission: 'ALL', description: 'Mostra suas mensagens, advertências e apresentação', category: 'geral' },
  { commandKey: 'ranking', triggerName: 'ranking', aliases: ['top', 'ativos'], prefix: '!', permission: 'ALL', description: 'Exibe os membros mais participativos do grupo', category: 'geral' },

  // Grupo & Equipe (10)
  { commandKey: 'status', triggerName: 'painel', aliases: ['estado', 'situacao'], prefix: '!', permission: 'ADMINS', description: 'Mostra o estado de proteções, IA e horários do grupo', category: 'grupo' },
  { commandKey: 'fechar', triggerName: 'fechar', aliases: ['trancar', 'silenciar'], prefix: '!', permission: 'ADMINS', description: 'Fecha o grupo permitindo mensagens apenas de admins', category: 'grupo' },
  { commandKey: 'abrir', triggerName: 'abrir', aliases: ['liberar', 'destrancar'], prefix: '!', permission: 'ADMINS', description: 'Reabre o grupo para mensagens de todos os membros', category: 'grupo' },
  { commandKey: 'promover', triggerName: 'promover', aliases: ['tornaradm', 'elevar'], prefix: '!', permission: 'ADMINS', description: 'Promove o membro marcado a administrador do grupo', category: 'grupo' },
  { commandKey: 'rebaixar', triggerName: 'rebaixar', aliases: ['tiraradm', 'removeradm'], prefix: '!', permission: 'ADMINS', description: 'Remove o cargo de administrador do membro marcado', category: 'grupo' },
  { commandKey: 'staff', triggerName: 'equipe', aliases: ['chamaradm', 'socorro'], prefix: '!', permission: 'ADMINS', description: 'Envia alerta prioritário para o grupo da administração', category: 'grupo' },
  { commandKey: 'todos', triggerName: 'todos', aliases: ['marcartodos', 'geral'], prefix: '!', permission: 'ADMINS', description: 'Menciona todos os membros do grupo em aviso oficial', category: 'grupo' },
  { commandKey: 'linkgrupo', triggerName: 'link', aliases: ['convite', 'linkconvite'], prefix: '!', permission: 'ADMINS', description: 'Gera e exibe o link oficial de convite do grupo', category: 'grupo' },
  { commandKey: 'revogarlink', triggerName: 'reset', aliases: ['novolink', 'resetar', 'resetlink', 'redefinirlink'], prefix: '!', permission: 'ADMINS', description: 'Reseta o link de convite deste grupo e gera um novo', category: 'grupo' },
  { commandKey: 'resettodos', triggerName: 'reset_todos', aliases: ['resettodos', 'resetartodos', 'resetar_todos'], prefix: '!', permission: 'ADMINS', description: 'Reseta os links de todos os grupos e comunidades onde você e o bot são admins', category: 'grupo' },

  // Moderação (7)
  { commandKey: 'warns', triggerName: 'advertencias', aliases: ['faltas', 'pontos'], prefix: '!', permission: 'ALL', description: 'Consulta a contagem de advertências de um membro', category: 'moderacao' },
  { commandKey: 'ban', triggerName: 'banir', aliases: ['banimento', 'banirbl'], prefix: '!', permission: 'ADMINS', description: 'Remove o membro marcado (use "ln" para Lista Negra)', category: 'moderacao' },
  { commandKey: 'kick', triggerName: 'expulsar', aliases: ['remover', 'retirar'], prefix: '!', permission: 'ADMINS', description: 'Expulsa o membro marcado ou respondido do grupo', category: 'moderacao' },
  { commandKey: 'warn', triggerName: 'advertir', aliases: ['notificar', 'falta'], prefix: '!', permission: 'ADMINS', description: 'Aplica uma advertência e remove ao atingir o limite', category: 'moderacao' },
  { commandKey: 'unwarn', triggerName: 'desadvertir', aliases: ['perdoar', 'limparfalta'], prefix: '!', permission: 'ADMINS', description: 'Remove 1 advertência do membro marcado', category: 'moderacao' },
  { commandKey: 'apagar', triggerName: 'apagar', aliases: ['excluir', 'apagarmsg'], prefix: '!', permission: 'ADMINS', description: 'Apaga a mensagem respondida no chat', category: 'moderacao' },
  { commandKey: 'zeraradvertencias', triggerName: 'limparfaltas', aliases: ['zerarfaltas', 'perdoartudo'], prefix: '!', permission: 'ADMINS', description: 'Zera todas as advertências acumuladas de um membro', category: 'moderacao' },

  // Blindagem & Listas (7)
  { commandKey: 'blacklist', triggerName: 'listanegra', aliases: ['ln', 'proibirnumero'], prefix: '!', permission: 'ADMINS', description: 'Adiciona número/usuário à Lista Negra Global e remove', category: 'seguranca' },
  { commandKey: 'unblacklist', triggerName: 'removerlista', aliases: ['desbanir', 'tirarln'], prefix: '!', permission: 'ADMINS', description: 'Remove um número da Lista Negra Global', category: 'seguranca' },
  { commandKey: 'whitelist', triggerName: 'listabranca', aliases: ['lb', 'liberarnumero'], prefix: '!', permission: 'ADMINS', description: 'Autoriza número internacional/exceção na Lista Branca', category: 'seguranca' },
  { commandKey: 'antilink', triggerName: 'antilink', aliases: ['links', 'travarlinks'], prefix: '!', permission: 'ADMINS', description: 'Define nível do bloqueio (!antilink desligado|grupos|liberados|tudo)', category: 'seguranca' },
  { commandKey: 'internacional', triggerName: 'internacional', aliases: ['ddi', 'estrangeiros'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga o bloqueio de números estrangeiros', category: 'seguranca' },
  { commandKey: 'bloquear', triggerName: 'bloquear', aliases: ['rejeitar', 'recusar'], prefix: '!', permission: 'ADMINS', description: 'Bloqueia mídia em revisão (!bloquear REV-XXXX [banir])', category: 'seguranca' },
  { commandKey: 'antiflood', triggerName: 'antiflood', aliases: ['rajada', 'travaspam'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga proteção contra rajada de mensagens', category: 'seguranca' },

  // IA, Mensagens & Apresentação (9)
  { commandKey: 'historico', triggerName: 'historico', aliases: ['ultimas', 'mensagens'], prefix: '!', permission: 'ALL', description: 'Envia as últimas mensagens registradas no grupo', category: 'automacao' },
  { commandKey: 'resumir', triggerName: 'resumir', aliases: ['resumochat', 'sintese'], prefix: '!', permission: 'ALL', description: 'Usa a IA para resumir os últimos assuntos do grupo', category: 'automacao' },
  { commandKey: 'perguntar', triggerName: 'perguntar', aliases: ['pergunte', 'responder'], prefix: '!', permission: 'ALL', description: 'Faz uma pergunta direta para a Inteligência Artificial', category: 'automacao' },
  { commandKey: 'aprovar', triggerName: 'aprovar', aliases: ['aprovado', 'aceitar'], prefix: '!', permission: 'ADMINS', description: 'Aprova apresentação de membro ou ticket REV-XXXX', category: 'automacao' },
  { commandKey: 'isentar', triggerName: 'isentar', aliases: ['isento', 'dispensar'], prefix: '!', permission: 'ADMINS', description: 'Isenta um membro da obrigatoriedade de apresentação', category: 'automacao' },
  { commandKey: 'pendentes', triggerName: 'pendentes', aliases: ['aguardando', 'fila'], prefix: '!', permission: 'ADMINS', description: 'Lista membros aguardando apresentação no grupo', category: 'automacao' },
  { commandKey: 'ia', triggerName: 'ia', aliases: ['robo', 'inteligencia'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga a IA no grupo (!ia ligar|desligar)', category: 'automacao' },
  { commandKey: 'noturno', triggerName: 'noturno', aliases: ['modonoturno', 'dormir'], prefix: '!', permission: 'ADMINS', description: 'Agenda fechamento noturno (!noturno ligar 23:00 07:00)', category: 'automacao' },
  { commandKey: 'apresentacao', triggerName: 'apresentacao', aliases: ['apresentar', 'boasvindas'], prefix: '!', permission: 'ADMINS', description: 'Configura apresentação obrigatória (!apresentacao ligar 120)', category: 'automacao' },
];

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
      isSystem: Boolean(r.is_system),
      cooldownSeconds: Number(r.cooldown_seconds ?? 3),
      autoDeleteReplySec: Number(r.auto_delete_reply_sec ?? 0),
      requiresBotAdmin: Boolean(r.requires_bot_admin),
      triggerMode: (r.trigger_mode || 'PREFIX') as 'PREFIX' | 'KEYWORD' | 'REGEX',
    };
  }

  public async ensureTenantCommands(tenantId: string): Promise<void> {
    const existing = await query<any>(
      `SELECT id, command_key, trigger_name, is_system FROM tenant_commands WHERE tenant_id = ?`,
      [tenantId]
    );
    const byKey = new Map<string, any>();
    for (const r of existing) {
      byKey.set(String(r.command_key), r);
    }

    let changed = false;
    for (const c of DEFAULT_SYSTEM_COMMANDS) {
      const row = byKey.get(c.commandKey);
      if (!row) {
        await exec(
          `INSERT IGNORE INTO tenant_commands (
            id, tenant_id, command_key, trigger_name, aliases_json, prefix, permission,
            is_enabled, delete_trigger_msg, description, custom_reply, category, is_system
          ) VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, FALSE, ?, NULL, ?, TRUE)`,
          [
            uuidv4(),
            tenantId,
            c.commandKey,
            c.triggerName,
            JSON.stringify(c.aliases),
            c.prefix,
            c.permission,
            c.description,
            c.category,
          ]
        );
        changed = true;
      } else if (row.is_system && (LEGACY_ENGLISH_TRIGGERS.has(String(row.trigger_name)) || c.commandKey === 'menu')) {
        await exec(
          `UPDATE tenant_commands
           SET trigger_name = ?, aliases_json = ?, description = ?, category = ?
           WHERE id = ? AND tenant_id = ? AND is_system = TRUE`,
          [c.triggerName, JSON.stringify(c.aliases), c.description, c.category, row.id, tenantId]
        );
        changed = true;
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
    const rows = await query<any>(
      `SELECT * FROM tenant_commands WHERE tenant_id = ? ORDER BY is_system DESC, category ASC, trigger_name ASC`,
      [tenantId]
    );
    const items = rows.map((r) => this.mapRow(r));
    this.cache.set(tenantId, { expiresAt: now + 30_000, items });
    return items;
  }

  public async resetDefaults(tenantId: string): Promise<TenantCommand[]> {
    await exec(`DELETE FROM tenant_commands WHERE tenant_id = ? AND is_system = TRUE`, [tenantId]);
    this.invalidateCache(tenantId);
    await this.ensureTenantCommands(tenantId);
    return this.listCommands(tenantId, false);
  }
}

export const commandService = new CommandService();
