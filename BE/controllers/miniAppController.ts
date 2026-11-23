import type { Request, Response } from 'express';
import { ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../middlewares/http.middleware.js';
import { groupsRepository } from '../repositories/groupsRepository.js';
import { reportsRepository } from '../repositories/reportsRepository.js';
import { logService } from '../services/audit/logService.js';
import { STICKER_MODEL_CATALOG } from '../services/ai/aiAvatarService.js';
import { miniAppTokenService, type MiniAppSessionClaims } from '../services/security/miniAppTokenService.js';
import { escapeHtml } from '../services/security/urlSafety.js';
import { botSafetyGuardService } from '../services/whatsapp/botSafetyGuardService.js';
import { mergeGroupConfig } from '../services/whatsapp/groupHelper.js';
import { reportsService } from '../services/whatsapp/reportsService.js';
import { sessionManager } from '../services/whatsapp/sessionManager.js';
import { trustScoreService } from '../services/whatsapp/trustScoreService.js';

function extractMiniAppClaims(req: Request): MiniAppSessionClaims {
  const headerToken = String(req.headers['x-miniapp-token'] || '').trim();
  const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const bodyToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const raw = headerToken || bodyToken || queryToken;
  if (!raw) {
    throw new UnauthorizedError('Token do Mini-App ausente.');
  }
  return miniAppTokenService.verifyMiniAppToken(raw);
}

class MiniAppController {
  public async renderMiniAppPage(req: Request, res: Response): Promise<void> {
    const token = String(req.params.token || '').trim();
    let claims: MiniAppSessionClaims;
    try {
      claims = miniAppTokenService.verifyMiniAppToken(token);
    } catch (err: any) {
      res.status(401).setHeader('Content-Type', 'text/html; charset=utf-8').send(`<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Mini-App Expirado — NexusWA</title>
<style>body{font-family:system-ui,sans-serif;background:#090d16;color:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px}
.box{max-width:420px;background:#111827;border:1px solid #1f2937;border-radius:18px;padding:24px;text-align:center}
h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#94a3b8;line-height:1.5}</style></head>
<body><div class="box"><h1>⏳ Link do Mini-App expirado</h1><p>${escapeHtml(
        err?.message || 'Digite !menu no grupo do WhatsApp para gerar um novo acesso instantâneo.'
      )}</p></div></body></html>`);
      return;
    }

    const isAdmin = claims.role === 'ADMIN';
    const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/>
<title>NexusWA Mini-App — ${escapeHtml(claims.groupName)}</title>
<style>
  :root{--bg:#090d16;--card:#111827;--card2:#162033;--border:#1f2937;--fg:#f8fafc;--muted:#94a3b8;--accent:#10b981;--danger:#f43f5e;--warn:#f59e0b}
  *{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:system-ui,-apple-system,sans-serif;padding:16px;max-width:560px;margin-inline:auto}
  .hdr{background:linear-gradient(135deg,#0f172a,#064e3b);border:1px solid #10b98144;border-radius:18px;padding:18px;margin-bottom:14px}
  .badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700;background:#10b98122;color:#34d399;border:1px solid #10b98155}
  .badge.adm{background:#f59e0b22;color:#fbbf24;border-color:#f59e0b55}
  h1{font-size:18px;margin:8px 0 4px}.sub{font-size:12px;color:#cbd5e1}
  .card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:14px;margin-bottom:12px}
  .card h2{font-size:13px;margin:0 0 10px;color:#e2e8f0;text-transform:uppercase;letter-spacing:.04em}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  button{border:1px solid var(--border);background:var(--card2);color:var(--fg);border-radius:12px;padding:12px 10px;font-size:13px;font-weight:600;cursor:pointer;min-height:46px;transition:.15s}
  button:active{transform:scale(.98)}button.primary{background:var(--accent);color:#042f2e;border-color:var(--accent)}
  button.danger{background:#f43f5e22;color:#fda4af;border-color:#f43f5e66}
  .toast{padding:10px 12px;border-radius:12px;font-size:12px;margin-bottom:12px;display:none}
  .toast.ok{display:block;background:#10b98122;border:1px solid #10b98155;color:#6ee7b7}
  .toast.err{display:block;background:#f43f5e22;border:1px solid #f43f5e55;color:#fda4af}
  .row{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #1f293788;font-size:13px}
  .row:last-child{border-bottom:none}
  textarea{width:100%;background:#090d16;color:#f8fafc;border:1px solid var(--border);border-radius:12px;padding:10px;font-family:inherit;font-size:13px;min-height:76px}
</style>
</head>
<body>
  <div class="hdr">
    <span class="badge ${isAdmin ? 'adm' : ''}">${isAdmin ? '🎛️ MINI-APP ADMINISTRADOR' : '✨ MINI-APP DO MEMBRO'}</span>
    <h1>${escapeHtml(claims.groupName)}</h1>
    <div class="sub">Olá, ${escapeHtml(claims.senderName)} · Sessão segura temporária</div>
  </div>
  <div id="toast" class="toast"></div>
  <div id="app"><div class="card">Carregando dados do grupo...</div></div>
<script>
const TOKEN = ${JSON.stringify(token)};
const IS_ADMIN = ${JSON.stringify(isAdmin)};
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]||c;});}
function showToast(msg, ok=true){const t=document.getElementById('toast');t.textContent=msg;t.className='toast '+(ok?'ok':'err');}
async function api(url, opts={}){
  const r = await fetch(url, { ...opts, headers: { 'Content-Type':'application/json', 'x-miniapp-token': TOKEN, ...(opts.headers||{}) }});
  const d = await r.json().catch(()=>({}));
  if(!r.ok || d.success===false) throw new Error(d.error||'Falha na ação');
  return d;
}
async function adminAct(action, extra={}){
  try{const r=await api('/api/miniapp/admin-action',{method:'POST',body:JSON.stringify({action,...extra})});showToast(r.message||'Ação concluída!',true);load();}
  catch(e){showToast(e.message,false);}
}
async function submitReport(){
  const txt=document.getElementById('repReason')?.value?.trim();
  if(!txt||txt.length<3){showToast('Descreva o motivo (mín. 3 letras).',false);return;}
  try{const r=await api('/api/miniapp/member-action',{method:'POST',body:JSON.stringify({action:'submit_report',reason:txt})});showToast(r.message||'Denúncia enviada!',true);document.getElementById('repReason').value='';}
  catch(e){showToast(e.message,false);}
}
async function load(){
  try{
    const data = await api('/api/miniapp/session');
    const root = document.getElementById('app');
    if(IS_ADMIN){
      const c = data.group.config;
      const reps = (data.openReports||[]).map(r=>'<div class="row"><div><b>'+esc(r.ticketCode)+'</b> — '+esc(r.reason)+'</div><button onclick="adminAct(\\'resolve_report\\',{reportCode:\\''+esc(r.ticketCode)+'\\'})">Resolver</button></div>').join('') || '<div class="sub">Nenhuma denúncia aberta 🎉</div>';
      root.innerHTML =
        '<div class="card"><h2>⚡ Controle Rápido do Grupo</h2><div class="grid">'+
          '<button onclick="adminAct(\\'close_group\\')">🔒 Fechar Grupo</button>'+
          '<button onclick="adminAct(\\'open_group\\')">🔓 Abrir Grupo</button>'+
          '<button class="'+(c.botEnabled?'primary':'danger')+'" onclick="adminAct(\\'toggle_bot\\')">'+(c.botEnabled?'🟢 Bot Ativo (Pausar)':'🔴 Bot Pausado (Ativar)')+'</button>'+
          '<button onclick="adminAct(\\'toggle_ai\\')">🤖 IA: '+(c.aiEnabled?'ON':'OFF')+'</button>'+
          '<button onclick="adminAct(\\'toggle_night\\')">🌙 Noturno: '+(c.nightModeEnabled?'ON':'OFF')+'</button>'+
          '<button onclick="adminAct(\\'cycle_antilink\\')">🔗 Anti-Link: '+c.antiLinkMode+'</button>'+
          '<button onclick="adminAct(\\'toggle_captcha\\')">🛡️ Captcha: '+(c.entryCaptcha?.enabled?'ON':'OFF')+'</button>'+
          '<button onclick="adminAct(\\'toggle_antiscam\\')">🕵️ Anti-Scam: '+(c.antiScam?.enabled?'ON':'OFF')+'</button>'+
        '</div></div>'+
        '<div class="card"><h2>🚨 Denúncias Abertas</h2>'+reps+'</div>'+
        (data.isOwner ? '<div class="card"><h2>🛑 Emergência Global</h2><button class="danger" style="width:100%" onclick="adminAct(\\'trigger_global_panic\\',{value:'+(!data.globalKillSwitchActive)+'})">'+(data.globalKillSwitchActive?'✅ Desativar Pânico Geral (Religar Todos)':'🚨 ATIVAR PÂNICO GERAL (Desligar TODOS os Grupos)')+'</button></div>' : '');
    } else {
      const m = data.member;
      const styles = (data.stickerModels||[]).map(s=>'<div class="row"><span><b>!s '+s.aliases[0]+'</b> — '+s.label+'</span><span class="sub">'+s.shortTag+'</span></div>').join('');
      root.innerHTML =
        '<div class="card"><h2>👤 Meu Perfil</h2>'+
          '<div class="row"><span>Mensagens</span><b>'+m.messageCount+'</b></div>'+
          '<div class="row"><span>Advertências</span><b>'+m.warnsCount+'</b></div>'+
          '<div class="row"><span>Trust Score</span><b>'+m.trustScore+'/100 ('+m.trustBadge+')</b></div>'+
        '</div>'+
        '<div class="card"><h2>🎨 Modelos de Figurinha</h2>'+styles+'</div>'+
        '<div class="card"><h2>🚨 Reportar Problema aos Admins</h2><textarea id="repReason" placeholder="Descreva o problema ou spam encontrado..."></textarea><div style="margin-top:8px"><button class="primary" style="width:100%" onclick="submitReport()">Enviar Denúncia Privada à Equipe</button></div></div>';
    }
  }catch(e){showToast(e.message,false);}
}
load();
</script>
</body>
</html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(html);
  }

  public async getSession(req: Request, res: Response): Promise<void> {
    const claims = extractMiniAppClaims(req);
    const row = await groupsRepository.findGroupById(claims.tenantId, claims.groupId);
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    let cfgRaw: any = {};
    try {
      cfgRaw = JSON.parse(row.config_json || '{}');
    } catch {}
    const config = mergeGroupConfig(cfgRaw);

    if (claims.role === 'ADMIN') {
      const [openReports, killState] = await Promise.all([
        reportsRepository.listReports({ tenantId: claims.tenantId, groupJid: row.group_jid, status: 'OPEN', limit: 15 }),
        botSafetyGuardService.getKillSwitchState(claims.tenantId),
      ]);
      res.json({
        success: true,
        role: 'ADMIN',
        isOwner: claims.isOwner,
        globalKillSwitchActive: Boolean(killState.active),
        group: {
          id: row.id,
          name: row.name,
          participantsCount: Number(row.participants_count || 0),
          botIsAdmin: Boolean(row.bot_is_admin),
          isLocked: Boolean(row.is_locked),
          config: {
            botEnabled: config.botEnabled,
            aiEnabled: config.aiEnabled,
            nightModeEnabled: config.nightModeEnabled,
            antiLinkMode: config.antiLinkMode,
            entryCaptcha: config.entryCaptcha,
            antiScam: config.antiScam,
          },
        },
        openReports,
      });
      return;
    }

    const [stats, trustScore] = await Promise.all([
      groupsRepository.getMemberProfileStats(claims.tenantId, row.group_jid, claims.senderJid),
      trustScoreService.getTrustScore(claims.tenantId, row.group_jid, claims.senderJid),
    ]);
    const badge = trustScoreService.getTrustBadge(trustScore);

    res.json({
      success: true,
      role: 'MEMBER',
      group: {
        id: row.id,
        name: row.name,
        description: row.description || '',
      },
      member: {
        name: claims.senderName,
        messageCount: stats.messageCount,
        warnsCount: stats.warnsCount,
        presentationStatus: stats.presentationStatus,
        trustScore,
        trustBadge: `${badge.emoji} ${badge.label}`,
      },
      stickerModels: STICKER_MODEL_CATALOG.map((m) => ({
        id: m.id,
        label: m.label,
        shortTag: m.shortTag,
        aliases: m.aliases,
      })),
    });
  }

  public async executeAdminAction(req: Request, res: Response): Promise<void> {
    const claims = extractMiniAppClaims(req);
    if (claims.role !== 'ADMIN') {
      throw new ForbiddenError('Ação exclusiva para administradores do grupo.');
    }

    const row = await groupsRepository.findGroupById(claims.tenantId, claims.groupId);
    if (!row) throw new NotFoundError('Grupo não encontrado.');
    let cfgRaw: any = {};
    try {
      cfgRaw = JSON.parse(row.config_json || '{}');
    } catch {}
    const cfg = mergeGroupConfig(cfgRaw);
    const action = String(req.body?.action || '');

    let message = 'Ação executada com sucesso.';
    if (action === 'open_group' || action === 'close_group') {
      const conn = sessionManager.resolveSocketForGroup(claims.tenantId, row.group_jid, row.assigned_instance_id);
      if (!conn) throw new ValidationError('Nenhum chip conectado no momento.');
      const setting = action === 'close_group' ? 'announcement' : 'not_announcement';
      await conn.sock.groupSettingUpdate(row.group_jid, setting);
      await groupsRepository.updateGroupLockState(row.id, action === 'close_group' ? 'closed' : 'open', action === 'close_group');
      message = action === 'close_group' ? '🔒 Grupo fechado apenas para admins.' : '🔓 Grupo aberto para todos.';
    } else if (action === 'toggle_bot') {
      cfg.botEnabled = req.body?.value !== undefined ? Boolean(req.body.value) : !cfg.botEnabled;
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
      message = cfg.botEnabled ? '🟢 Bot ativado neste grupo.' : '🔴 Bot pausado neste grupo.';
    } else if (action === 'toggle_ai') {
      cfg.aiEnabled = !cfg.aiEnabled;
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
      message = `🤖 IA ${cfg.aiEnabled ? 'ativada' : 'desativada'} neste grupo.`;
    } else if (action === 'toggle_night') {
      cfg.nightModeEnabled = !cfg.nightModeEnabled;
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
      message = `🌙 Modo Noturno ${cfg.nightModeEnabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'cycle_antilink') {
      const seq: Array<typeof cfg.antiLinkMode> = ['off', 'whatsapp_groups_only', 'block_all'];
      cfg.antiLinkMode = seq[(seq.indexOf(cfg.antiLinkMode) + 1) % seq.length];
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
      message = `🔗 Anti-Link alterado para ${cfg.antiLinkMode}.`;
    } else if (action === 'toggle_captcha') {
      cfg.entryCaptcha = { ...(cfg.entryCaptcha || { enabled: false, mode: 'math', timeoutSeconds: 180, actionOnFail: 'warn_only' }), enabled: !cfg.entryCaptcha?.enabled };
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
      message = `🛡️ Captcha Anti-Bot ${cfg.entryCaptcha.enabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'toggle_antiscam') {
      cfg.antiScam = { ...(cfg.antiScam || { enabled: false, minTrustScoreForLinks: 45, blockShorteners: true, penalty: 'delete_warn' }), enabled: !cfg.antiScam?.enabled };
      await groupsRepository.updateGroupConfigJson(claims.tenantId, row.id, JSON.stringify(cfg));
      message = `🕵️ Anti-Scam ${cfg.antiScam.enabled ? 'ativado' : 'desativado'}.`;
    } else if (action === 'trigger_global_panic') {
      if (!claims.isOwner) throw new ForbiddenError('Apenas o Dono pode acionar o Pânico Geral.');
      const nextActive = Boolean(req.body?.value);
      await botSafetyGuardService.setGlobalKillSwitch({
        tenantId: claims.tenantId,
        active: nextActive,
        actorName: claims.senderName,
        reason: req.body?.reason || 'Acionado via Mini-App Web Admin',
        channel: 'whatsapp',
      });
      message = nextActive ? '🚨 Kill Switch Global ATIVADO!' : '✅ Kill Switch Global DESATIVADO!';
    } else if (action === 'resolve_report') {
      const code = String(req.body?.reportCode || '').trim();
      if (!code) throw new ValidationError('Informe o código do ticket.');
      const resolved = await reportsService.resolveReport({
        tenantId: claims.tenantId,
        codeOrId: code,
        status: 'RESOLVED',
        resolvedBy: claims.senderName,
      });
      if (!resolved) throw new NotFoundError('Denúncia não encontrada.');
      message = `✅ Denúncia ${resolved.ticketCode} marcada como resolvida.`;
    }

    await logService
      .record({
        tenantId: claims.tenantId,
        category: 'group_ops',
        severity: 'action',
        groupJid: row.group_jid,
        groupName: row.name,
        actorJid: claims.senderJid,
        actorName: claims.senderName,
        title: `Mini-App Admin executou "${action}" em "${row.name}"`,
        actionTaken: `miniapp_${action}`,
      })
      .catch(() => {});

    res.json({ success: true, message });
  }

  public async executeMemberAction(req: Request, res: Response): Promise<void> {
    const claims = extractMiniAppClaims(req);
    const row = await groupsRepository.findGroupById(claims.tenantId, claims.groupId);
    if (!row) throw new NotFoundError('Grupo não encontrado.');

    if (req.body?.action === 'submit_report') {
      const report = await reportsRepository.createReport({
        tenantId: claims.tenantId,
        groupJid: row.group_jid,
        groupName: row.name,
        reporterJid: claims.senderJid,
        reporterName: claims.senderName,
        reason: String(req.body.reason || '').trim(),
      });
      res.json({
        success: true,
        ticketCode: report.ticketCode,
        message: `✅ Denúncia registrada (${report.ticketCode}) e enviada à equipe do grupo.`,
      });
      return;
    }

    throw new ValidationError('Ação de membro não suportada.');
  }
}

export const miniAppController = new MiniAppController();
