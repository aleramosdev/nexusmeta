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
  { commandKey: 'menu', triggerName: 'comandos', aliases: ['menu', 'ajuda'], prefix: '!', permission: 'ALL', description: 'Lista todos os comandos disponíveis no grupo', category: 'geral' },
  { commandKey: 'regras', triggerName: 'regras', aliases: ['normas'], prefix: '!', permission: 'ALL', description: 'Exibe a descrição e regras oficiais do grupo', category: 'geral' },
  { commandKey: 'warns', triggerName: 'warns', aliases: ['advertencias', 'strikes'], prefix: '!', permission: 'ALL', description: 'Consulta a contagem de advertências do membro', category: 'moderacao' },
  { commandKey: 'status', triggerName: 'status', aliases: ['painel'], prefix: '!', permission: 'ADMINS', description: 'Exibe o status de proteções, IA e horários do grupo', category: 'grupo' },
  { commandKey: 'fechar', triggerName: 'fechar', aliases: ['trancar', 'lock'], prefix: '!', permission: 'ADMINS', description: 'Fecha o grupo permitindo mensagens apenas de admins', category: 'grupo' },
  { commandKey: 'abrir', triggerName: 'abrir', aliases: ['liberar', 'unlock'], prefix: '!', permission: 'ADMINS', description: 'Reabre o grupo para mensagens de todos os membros', category: 'grupo' },
  { commandKey: 'ban', triggerName: 'ban', aliases: ['banir'], prefix: '!', permission: 'ADMINS', description: 'Remove o membro marcado (use "bl" para incluir na Lista Negra)', category: 'moderacao' },
  { commandKey: 'kick', triggerName: 'kick', aliases: ['remover', 'expulsar'], prefix: '!', permission: 'ADMINS', description: 'Expulsa o membro marcado ou respondido do grupo', category: 'moderacao' },
  { commandKey: 'warn', triggerName: 'warn', aliases: ['advertir', 'strike'], prefix: '!', permission: 'ADMINS', description: 'Aplica uma advertência e remove ao atingir o limite', category: 'moderacao' },
  { commandKey: 'unwarn', triggerName: 'unwarn', aliases: ['desadvertir'], prefix: '!', permission: 'ADMINS', description: 'Remove 1 advertência do membro marcado', category: 'moderacao' },
  { commandKey: 'blacklist', triggerName: 'blacklist', aliases: ['bl', 'listanegra'], prefix: '!', permission: 'ADMINS', description: 'Adiciona número/usuário à Lista Negra Global e remove', category: 'seguranca' },
  { commandKey: 'unblacklist', triggerName: 'unblacklist', aliases: ['unbl'], prefix: '!', permission: 'ADMINS', description: 'Remove um número da Lista Negra Global', category: 'seguranca' },
  { commandKey: 'whitelist', triggerName: 'whitelist', aliases: ['wl', 'liberarnumero'], prefix: '!', permission: 'ADMINS', description: 'Autoriza número internacional/exceção na Whitelist', category: 'seguranca' },
  { commandKey: 'aprovar', triggerName: 'aprovar', aliases: ['aprovado'], prefix: '!', permission: 'ADMINS', description: 'Aprova manualmente a apresentação de um membro', category: 'automacao' },
  { commandKey: 'isentar', triggerName: 'isentar', aliases: ['isento'], prefix: '!', permission: 'ADMINS', description: 'Isenta um membro da obrigatoriedade de apresentação', category: 'automacao' },
  { commandKey: 'pendentes', triggerName: 'pendentes', aliases: ['aguardando'], prefix: '!', permission: 'ADMINS', description: 'Lista membros aguardando apresentação no grupo', category: 'automacao' },
  { commandKey: 'promover', triggerName: 'promover', aliases: ['adm'], prefix: '!', permission: 'ADMINS', description: 'Promove o membro marcado a administrador do grupo', category: 'grupo' },
  { commandKey: 'rebaixar', triggerName: 'rebaixar', aliases: ['tiraradm'], prefix: '!', permission: 'ADMINS', description: 'Remove cargo de administrador do membro marcado', category: 'grupo' },
  { commandKey: 'ia', triggerName: 'ia', aliases: ['gege'], prefix: '!', permission: 'ADMINS', description: 'Liga ou desliga o Gege IA no grupo (!ia on|off)', category: 'automacao' },
  { commandKey: 'noturno', triggerName: 'noturno', aliases: ['modonoturno'], prefix: '!', permission: 'ADMINS', description: 'Configura fechamento automático (!noturno on 23:00 07:00 | off)', category: 'automacao' },
  { commandKey: 'apresentacao', triggerName: 'apresentacao', aliases: ['apresentar'], prefix: '!', permission: 'ADMINS', description: 'Ativa/desativa apresentação obrigatória (!apresentacao on 120 | off)', category: 'automacao' },
  { commandKey: 'antilink', triggerName: 'antilink', aliases: ['links'], prefix: '!', permission: 'ADMINS', description: 'Define nível do anti-link (!antilink off|grupos|whitelist|tudo)', category: 'seguranca' },
  { commandKey: 'internacional', triggerName: 'internacional', aliases: ['ddi'], prefix: '!', permission: 'ADMINS', description: 'Ativa/desativa bloqueio automático de números estrangeiros', category: 'seguranca' },
  { commandKey: 'staff', triggerName: 'staff', aliases: ['admins', 'chamarstaff'], prefix: '!', permission: 'ADMINS', description: 'Envia alerta prioritário para o grupo da Staff/Administração', category: 'grupo' },
  { commandKey: 'apagar', triggerName: 'apagar', aliases: ['del', 'delete'], prefix: '!', permission: 'ADMINS', description: 'Apaga a mensagem respondida no chat', category: 'moderacao' },
  { commandKey: 'bloquear', triggerName: 'bloquear', aliases: ['rejeitarrev', 'blockrev'], prefix: '!', permission: 'ADMINS', description: 'Bloqueia figurinha/mídia em revisão (!bloquear REV-XXXX [ban])', category: 'seguranca' },
  { commandKey: 'historico', triggerName: 'historico', aliases: ['resumo', 'catchup'], prefix: '!', permission: 'ALL', description: 'Envia as últimas mensagens registradas no grupo', category: 'grupo' },
  { commandKey: 'todos', triggerName: 'todos', aliases: ['marcartodos', 'all'], prefix: '!', permission: 'ADMINS', description: 'Menciona discretamente todos os membros do grupo em aviso oficial', category: 'grupo' },
  { commandKey: 'perguntar', triggerName: 'perguntar', aliases: ['pergunte', 'ask'], prefix: '!', permission: 'ALL', description: 'Faz uma pergunta direta para a Inteligência Artificial do grupo', category: 'automacao' },
  { commandKey: 'ping', triggerName: 'ping', aliases: ['online', 'bot'], prefix: '!', permission: 'ALL', description: 'Verifica se o bot e a latência de resposta estão online', category: 'geral' },
];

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
      `SELECT command_key FROM tenant_commands WHERE tenant_id = ?`,
      [tenantId]
    );
    const existingKeys = new Set(existing.map((r) => String(r.command_key)));
    const missing = DEFAULT_SYSTEM_COMMANDS.filter((c) => !existingKeys.has(c.commandKey));
    if (missing.length === 0) return;

    for (const c of missing) {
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
    }
    this.invalidateCache(tenantId);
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
