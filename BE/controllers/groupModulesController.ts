import type { Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { exec, query } from '../../BD/connection.js';
import { NotFoundError, ValidationError } from '../middlewares/http.middleware.js';
import { workspaceRepository } from '../repositories/workspaceRepository.js';
import { automationExtrasService } from '../services/whatsapp/automationExtrasService.js';
import { economyService } from '../services/whatsapp/economyService.js';
import { gamesChatService } from '../services/whatsapp/gamesChatService.js';
import { levelingService } from '../services/whatsapp/levelingService.js';
import { moderationEngine } from '../services/whatsapp/moderationEngine.js';

export const createAutoResponseSchema = z.object({
  triggers: z.array(z.string().min(1)).min(1, 'Informe triggers e replyPayload.'),
  matchMode: z.string().max(40).optional().default('contains'),
  replyType: z.string().max(40).optional().default('text'),
  replyPayload: z.string().min(1, 'Informe triggers e replyPayload.').max(8000),
});

export const updateAutoResponseSchema = z.object({
  isActive: z.boolean().optional(),
  triggers: z.array(z.string().min(1)).optional(),
  matchMode: z.enum(['contains', 'exact', 'starts_with']).optional(),
  replyType: z.enum(['text', 'audio', 'image']).optional(),
  replyPayload: z.string().min(1).max(8000).optional(),
});

export const createMuteSchema = z.object({
  memberJid: z.string().trim().min(1, 'Informe o número ou JID do membro.').max(140),
  minutes: z.coerce.number().optional(),
  reason: z.string().max(300).optional(),
});

export const updateMuteSchema = z.object({
  minutes: z.coerce.number().min(1).max(525600).optional(),
  reason: z.string().max(300).optional(),
});

export const createNoteSchema = z.object({
  title: z.string().trim().min(1, 'Informe título e conteúdo da anotação.').max(160),
  content: z.string().trim().min(1, 'Informe título e conteúdo da anotação.').max(4000),
});

export const updateNoteSchema = z.object({
  newTitle: z.string().trim().min(1).max(160).optional(),
  content: z.string().trim().min(1).max(4000),
});

export const updateStickerCmdSchema = z.object({
  commandText: z.string().trim().min(1, 'Informe o comando de destino.').max(200),
});

function resolveTenantId(req: Request): string {
  const tenantId = req.effectiveTenantId || req.user?.tenantId;
  if (!tenantId) {
    throw new ValidationError('Tenant não identificado.');
  }
  return tenantId;
}

class GroupModulesController {
  public listPublicGames(_req: Request, res: Response): void {
    const catalog = gamesChatService.listHtml5Games();
    const items = catalog
      .map(
        (g) =>
          `<a href="/games/${encodeURIComponent(g.slug)}" style="display:block;padding:12px 16px;background:#18181b;border:1px solid #27272a;border-radius:10px;color:#fafafa;text-decoration:none;font-weight:600">${g.titulo}</a>`
      )
      .join('');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Arcade (${catalog.length} Jogos)</title></head><body style="margin:0;padding:24px;background:#09090b;color:#fafafa;font-family:system-ui,sans-serif"><h1 style="margin-top:0">Nexus Arcade (${catalog.length} Jogos HTML5)</h1><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px">${items}</div></body></html>`
    );
  }

  public getPublicGame(req: Request, res: Response): void {
    const game = gamesChatService.getHtml5Game(String(req.params.slug));
    if (!game) {
      res.status(404).send('Jogo não encontrado.');
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${game.titulo}</title></head><body style="margin:0;padding:0;background:#000">${game.html}</body></html>`
    );
  }

  public async listAutoResponses(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const rows = await workspaceRepository.listGroupAutoResponses(tenantId, groupJid);
    res.json({
      success: true,
      items: rows.map((r) => ({
        id: r.id,
        groupJid: r.group_jid,
        triggers: (() => {
          try {
            return JSON.parse(r.trigger_words_json || '[]');
          } catch {
            return [];
          }
        })(),
        matchMode: r.match_mode,
        replyType: r.reply_type,
        replyPayload: r.reply_payload,
        isActive: Boolean(r.is_active),
        hitCount: Number(r.hit_count || 0),
        createdAt: r.created_at,
      })),
    });
  }

  public async createAutoResponse(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const { triggers, matchMode, replyType, replyPayload } = req.body as z.infer<typeof createAutoResponseSchema>;
    const id = uuidv4();
    await exec(
      `INSERT INTO group_auto_responses (id, tenant_id, group_jid, trigger_words_json, match_mode, reply_type, reply_payload, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [id, tenantId, groupJid, JSON.stringify(triggers), matchMode || 'contains', replyType || 'text', String(replyPayload)]
    );
    res.json({ success: true, id });
  }

  public async updateAutoResponse(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const b = req.body as z.infer<typeof updateAutoResponseSchema>;
    const sets: string[] = [];
    const params: any[] = [];

    if (b.isActive !== undefined) {
      sets.push('is_active = ?');
      params.push(Boolean(b.isActive));
    }
    if (b.triggers !== undefined) {
      sets.push('trigger_words_json = ?');
      params.push(JSON.stringify(b.triggers));
    }
    if (b.matchMode !== undefined) {
      sets.push('match_mode = ?');
      params.push(b.matchMode);
    }
    if (b.replyType !== undefined) {
      sets.push('reply_type = ?');
      params.push(b.replyType);
    }
    if (b.replyPayload !== undefined) {
      sets.push('reply_payload = ?');
      params.push(b.replyPayload);
    }

    if (!sets.length) {
      throw new ValidationError('Informe ao menos um campo para atualizar na auto-resposta.');
    }
    params.push(req.params.id, tenantId);
    await exec(`UPDATE group_auto_responses SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, params);
    res.json({ success: true });
  }

  public async deleteAutoResponse(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    await exec(`DELETE FROM group_auto_responses WHERE id = ? AND tenant_id = ?`, [req.params.id, tenantId]);
    res.json({ success: true });
  }

  public async listMutes(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const items = await moderationEngine.listMutedUsers(tenantId, groupJid);
    res.json({ success: true, items });
  }

  public async muteMember(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const { memberJid, minutes, reason } = req.body as z.infer<typeof createMuteSchema>;
    const normalizedJid = memberJid.includes('@') ? memberJid : `${memberJid.replace(/\D/g, '')}@s.whatsapp.net`;
    await moderationEngine.muteUser(
      tenantId,
      groupJid,
      normalizedJid,
      minutes !== undefined ? Number(minutes) : 15,
      reason ? String(reason) : 'Mutado via painel',
      req.user?.username || 'admin'
    );
    res.json({ success: true });
  }

  public async updateMute(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const memberJid = decodeURIComponent(String(req.params.memberJid));
    const { minutes, reason } = req.body as z.infer<typeof updateMuteSchema>;
    await moderationEngine.muteUser(
      tenantId,
      groupJid,
      memberJid,
      minutes !== undefined ? Number(minutes) : 15,
      reason ? String(reason) : 'Silenciamento atualizado via painel',
      req.user?.username || 'admin'
    );
    res.json({ success: true });
  }

  public async unmuteMember(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const memberJid = decodeURIComponent(String(req.params.memberJid));
    await moderationEngine.unmuteUser(tenantId, groupJid, memberJid);
    res.json({ success: true });
  }

  public async listNotes(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const items = await automationExtrasService.listNotes(tenantId, groupJid);
    res.json({ success: true, items });
  }

  public async saveNote(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const { title, content } = req.body as z.infer<typeof createNoteSchema>;
    await automationExtrasService.saveNote(tenantId, groupJid, title, content, req.user?.username || 'admin');
    res.json({ success: true });
  }

  public async updateNote(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const oldTitle = decodeURIComponent(String(req.params.title));
    const { newTitle, content } = req.body as z.infer<typeof updateNoteSchema>;
    const targetTitle = (newTitle || oldTitle).trim();
    if (targetTitle.toLowerCase() !== oldTitle.trim().toLowerCase()) {
      await automationExtrasService.deleteNote(tenantId, groupJid, oldTitle);
    }
    await automationExtrasService.saveNote(tenantId, groupJid, targetTitle, content, req.user?.username || 'admin');
    res.json({ success: true, title: targetTitle });
  }

  public async deleteNote(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const title = decodeURIComponent(String(req.params.title));
    await automationExtrasService.deleteNote(tenantId, groupJid, title);
    res.json({ success: true });
  }

  public async listStickerCommands(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const items = await query<any>(
      `SELECT id, sha256, command_text, created_by, created_at
       FROM group_sticker_commands
       WHERE tenant_id = ? AND (group_jid = ? OR group_jid = '*')
       ORDER BY created_at DESC LIMIT 100`,
      [tenantId, groupJid]
    );
    res.json({ success: true, items });
  }

  public async updateStickerCommand(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const { commandText } = req.body as z.infer<typeof updateStickerCmdSchema>;
    const rows = await query<any>(`SELECT id FROM group_sticker_commands WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      req.params.id,
      tenantId,
    ]);
    if (!rows.length) {
      throw new NotFoundError('Sticker-comando não encontrado.');
    }
    await exec(`UPDATE group_sticker_commands SET command_text = ? WHERE id = ? AND tenant_id = ?`, [
      commandText,
      req.params.id,
      tenantId,
    ]);
    res.json({ success: true });
  }

  public async deleteStickerCommand(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    await exec(`DELETE FROM group_sticker_commands WHERE id = ? AND tenant_id = ?`, [req.params.id, tenantId]);
    res.json({ success: true });
  }

  public async getRankings(req: Request, res: Response): Promise<void> {
    const tenantId = resolveTenantId(req);
    const groupJid = decodeURIComponent(String(req.params.groupJid));
    const [levels, economy, rentalRows] = await Promise.all([
      levelingService.getRanking(tenantId, groupJid, 'total', 15),
      economyService.getRichRanking(tenantId, groupJid, 15),
      query<any>(`SELECT status, expires_at, last_paid_at FROM group_rentals WHERE tenant_id = ? AND group_jid = ? LIMIT 1`, [
        tenantId,
        groupJid,
      ]),
    ]);
    res.json({ success: true, levels, economy, rental: rentalRows[0] || null });
  }
}

export const groupModulesController = new GroupModulesController();
