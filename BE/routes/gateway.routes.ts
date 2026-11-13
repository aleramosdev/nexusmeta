import crypto from 'node:crypto';
import { type NextFunction, type Request, type Response, Router } from 'express';
import { exec, query } from '../../BD/connection.js';
import { logService } from '../services/audit/logService.js';
import { tenantService } from '../services/tenantService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

interface GatewayRequest extends Request {
  gatewayTenantId?: string;
  gatewayKeyName?: string;
}

const router = Router();

async function requireApiKey(req: GatewayRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authBearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    const rawKey = String(req.headers['x-api-key'] || authBearer || '').trim();
    if (!rawKey) {
      res.status(401).json({ success: false, error: 'Header x-api-key ou Authorization Bearer é obrigatório.' });
      return;
    }

    const hash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const rows = await query<any>(
      `SELECT id, tenant_id, name, is_active FROM api_keys WHERE key_hash = ? LIMIT 1`,
      [hash]
    );
    if (!rows.length ||!rows[0].is_active) {
      res.status(401).json({ success: false, error: 'API Key inválida ou revogada.' });
      return;
    }

    const op = await tenantService.isOperational(rows[0].tenant_id);
    if (!op.allowed) {
      res.status(402).json({ success: false, error: op.reason || 'Assinatura inativa.' });
      return;
    }

    req.gatewayTenantId = rows[0].tenant_id;
    req.gatewayKeyName = rows[0].name;
    await exec(`UPDATE api_keys SET last_used_at = NOW() WHERE id = ?`, [rows[0].id]).catch(() => {});
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
}

router.use(requireApiKey);

router.get('/health', async (req: GatewayRequest, res) => {
  try {
    const instances = await sessionManager.listTenantInstances(req.gatewayTenantId!);
    const connectedCount = instances.filter((i: any) => i.status === 'connected').length;
    res.json({
      success: true,
      gatewayReady: connectedCount > 0,
      connectedChips: connectedCount,
      totalChips: instances.length,
      keyName: req.gatewayKeyName,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/check-number', async (req: GatewayRequest, res) => {
  try {
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    if (!phone) {
      res.status(400).json({ success: false, error: 'Campo "phone" obrigatório (ex: 5511999998888).' });
      return;
    }
    const resolved = sessionManager.resolveSocketForGroup(req.gatewayTenantId!, `${phone}@s.whatsapp.net`);
    if (!resolved) {
      res.status(400).json({ success: false, error: 'Nenhum chip online para consultar o número.' });
      return;
    }
    const [check] = await resolved.sock.onWhatsApp(`${phone}@s.whatsapp.net`).catch(() => []);
    res.json({
      success: true,
      exists: Boolean(check?.exists),
      jid: check?.jid || null,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/instances', async (req: GatewayRequest, res) => {
  try {
    const instances = await sessionManager.listTenantInstances(req.gatewayTenantId!);
    res.json({ success: true, instances });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.get('/groups', async (req: GatewayRequest, res) => {
  try {
    const rows = await query<any>(
      `SELECT group_jid, name, participants_count, bot_is_admin, community_id
       FROM whatsapp_groups WHERE tenant_id = ? ORDER BY name ASC`,
      [req.gatewayTenantId]
    );
    res.json({ success: true, groups: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

router.post('/send-text', async (req: GatewayRequest, res) => {
  try {
    const tenantId = req.gatewayTenantId!;
    const { to, text, instanceId } = req.body || {};
    if (!to ||!text) {
      res.status(400).json({ success: false, error: 'Campos "to" e "text" são obrigatórios.' });
      return;
    }

    const targetJid = String(to).includes('@')
      ? String(to).trim()
      : `${String(to).replace(/\D/g, '')}@s.whatsapp.net`;

    const resolved = sessionManager.resolveSocketForGroup(tenantId, targetJid, instanceId || null);
    if (!resolved) {
      res.status(400).json({ success: false, error: 'Nenhum chip WhatsApp conectado para disparar a mensagem.' });
      return;
    }

    await sendQueue.sendHumanizedText(resolved.instanceId, resolved.sock, targetJid, String(text), {
      simulateTyping: true,
    });

    await logService.record({
      tenantId,
      instanceId: resolved.instanceId,
      category: 'system',
      severity: 'info',
      targetJid,
      actorName: `API Key (${req.gatewayKeyName})`,
      title: `OpenWA Gateway: texto enviado para ${targetJid}`,
      actionTaken: 'gateway_send_text',
      details: { preview: String(text).slice(0, 120) },
    });

    res.json({ success: true, instanceId: resolved.instanceId, to: targetJid });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message });
  }
});

export default router;
