import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { ValidationError } from '../middlewares/http.middleware.js';
import { workspaceRepository } from '../repositories/workspaceRepository.js';
import { logService } from '../services/audit/logService.js';
import { cryptoService } from '../services/security/cryptoService.js';
import { jwtService } from '../services/security/jwtService.js';
import { tenantService } from '../services/tenantService.js';
import { sendQueue } from '../services/whatsapp/sendQueue.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';

export interface GatewayRequest extends Request {
  gatewayTenantId?: string;
  gatewayKeyName?: string;
  gatewayScopes?: string[];
}

function parseScopes(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((s) => String(s).trim()).filter(Boolean);
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.map((s) => String(s).trim()).filter(Boolean);
    } catch {}
    return raw.split(/[\s,]+/).filter(Boolean);
  }
  return ['*'];
}

export function requireGatewayScope(needed: 'gateway:read' | 'gateway:write') {
  const legacyAlias = needed === 'gateway:read' ? 'read' : 'write';
  return (req: GatewayRequest, res: Response, next: NextFunction): void => {
    const scopes = req.gatewayScopes || ['*'];
    if (scopes.includes('*') || scopes.includes(needed) || scopes.includes(legacyAlias)) {
      next();
      return;
    }
    res.status(403).json({
      success: false,
      code: 'INSUFFICIENT_SCOPE',
      error: `Escopo insuficiente no Gateway. Requerido: ${needed}`,
    });
  };
}

export async function requireGatewayAuth(req: GatewayRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = String(req.headers.authorization || '').trim();
    const authBearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const explicitApiKey = String(req.headers['x-api-key'] || '').trim();
    const rawCredential = explicitApiKey || authBearer;

    if (!rawCredential) {
      res.status(401).json({
        success: false,
        error: 'Header x-api-key ou Authorization Bearer é obrigatório.',
      });
      return;
    }

    if (!explicitApiKey && authBearer.split('.').length === 3) {
      try {
        const claims = await jwtService.verifyAccessToken(authBearer);
        if (claims.purpose !== 'oauth_m2m' || !claims.tenantId || !claims.oauthClientId) {
          res.status(401).json({ success: false, error: 'Token OAuth M2M inválido para o Gateway.' });
          return;
        }
        const op = await tenantService.isOperational(claims.tenantId);
        if (!op.allowed) {
          res.status(402).json({ success: false, error: op.reason || 'Assinatura inativa.' });
          return;
        }
        req.gatewayTenantId = claims.tenantId;
        req.gatewayKeyName = `OAuth (${claims.oauthClientId})`;
        req.gatewayScopes = parseScopes(claims.scope || '');
        next();
        return;
      } catch {
        res.status(401).json({ success: false, error: 'Token OAuth Bearer inválido ou expirado.' });
        return;
      }
    }

    const keyHash = cryptoService.sha256(rawCredential);
    const keyRow = await workspaceRepository.findActiveApiKeyByHash(keyHash);
    if (!keyRow) {
      res.status(401).json({ success: false, error: 'Chave de API inválida ou revogada.' });
      return;
    }

    const op = await tenantService.isOperational(keyRow.tenant_id);
    if (!op.allowed) {
      res.status(402).json({ success: false, error: op.reason || 'Assinatura do workspace inativa.' });
      return;
    }

    await workspaceRepository.touchApiKeyUsage(keyRow.id);
    req.gatewayTenantId = keyRow.tenant_id;
    req.gatewayKeyName = keyRow.name;
    req.gatewayScopes = parseScopes(keyRow.scopes_json || '["*"]');
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Erro de autenticação do Gateway.' });
  }
}

export const checkNumberSchema = z.object({
  phone: z.string().min(8, 'Informe o campo "phone" válido.').max(30),
  instanceId: z.string().uuid().optional().nullable(),
});

export const sendTextSchema = z.object({
  to: z.string().min(5, 'Campos "to" e "text" são obrigatórios.').max(120),
  text: z.string().min(1, 'Campos "to" e "text" são obrigatórios.').max(8000),
  instanceId: z.string().uuid().optional().nullable(),
});

class GatewayController {
  public async health(req: GatewayRequest, res: Response): Promise<void> {
    const instances = await sessionManager.listTenantInstances(req.gatewayTenantId!);
    const connected = instances.filter((i) => i.status === 'connected');
    res.json({
      success: true,
      tenantId: req.gatewayTenantId,
      keyName: req.gatewayKeyName,
      scopes: req.gatewayScopes,
      totalChips: instances.length,
      connectedChips: connected.length,
    });
  }

  public async checkNumber(req: GatewayRequest, res: Response): Promise<void> {
    const tenantId = req.gatewayTenantId!;
    const phone = String(req.body.phone).replace(/\D/g, '');
    if (phone.length < 8) {
      throw new ValidationError('Informe um número "phone" válido.');
    }

    const resolved = sessionManager.resolveSocketForGroup(tenantId, `${phone}@s.whatsapp.net`, req.body.instanceId || null);
    if (!resolved) {
      throw new ValidationError('Nenhum chip WhatsApp conectado.');
    }

    const [check] = await resolved.sock.onWhatsApp(`${phone}@s.whatsapp.net`).catch(() => []);
    res.json({
      success: true,
      phone,
      exists: Boolean(check?.exists),
      jid: check?.jid || null,
    });
  }

  public async listInstances(req: GatewayRequest, res: Response): Promise<void> {
    const instances = await sessionManager.listTenantInstances(req.gatewayTenantId!);
    res.json({ success: true, instances });
  }

  public async listGroups(req: GatewayRequest, res: Response): Promise<void> {
    const rows = await workspaceRepository.listGatewayGroups(req.gatewayTenantId!);
    res.json({ success: true, groups: rows });
  }

  public async sendText(req: GatewayRequest, res: Response): Promise<void> {
    const tenantId = req.gatewayTenantId!;
    const { to, text, instanceId } = req.body as z.infer<typeof sendTextSchema>;

    const targetJid = String(to).includes('@')
      ? String(to).trim()
      : `${String(to).replace(/\D/g, '')}@s.whatsapp.net`;

    const resolved = sessionManager.resolveSocketForGroup(tenantId, targetJid, instanceId || null);
    if (!resolved) {
      throw new ValidationError('Nenhum chip WhatsApp conectado para disparar a mensagem.');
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
  }
}

export const gatewayController = new GatewayController();
