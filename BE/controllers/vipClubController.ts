import type { Request, Response } from 'express';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { vipClubRepository } from '../repositories/vipClubRepository.js';
import { formatVipPlanDto, formatVipSubDto, normalizePhoneDigits, vipClubService } from '../services/billing/vipClubService.js';
import { escapeHtml } from '../services/security/urlSafety.js';

class VipClubController {
  public async listPlans(req: Request, res: Response): Promise<void> {
    const data = await vipClubService.listPlansWithStats(req.effectiveTenantId!);
    res.json({ success: true, ...data });
  }

  public async createPlan(req: Request, res: Response): Promise<void> {
    const plan = await vipClubService.createPlan(req.effectiveTenantId!, req.body);
    res.status(201).json({ success: true, plan });
  }

  public async updatePlan(req: Request, res: Response): Promise<void> {
    const ok = await vipClubRepository.updatePlan(req.effectiveTenantId!, String(req.params.id), req.body);
    if (!ok) throw new NotFoundError('Plano VIP não encontrado.');
    const row = await vipClubRepository.findPlanById(req.effectiveTenantId!, String(req.params.id));
    res.json({ success: true, plan: row ? formatVipPlanDto(row) : null });
  }

  public async deletePlan(req: Request, res: Response): Promise<void> {
    const ok = await vipClubRepository.deletePlan(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Plano VIP não encontrado.');
    res.json({ success: true });
  }

  public async listSubscriptions(req: Request, res: Response): Promise<void> {
    const rows = await vipClubRepository.listSubscriptions(
      req.effectiveTenantId!,
      req.query.status ? String(req.query.status) : 'ALL',
      Number(req.query.limit || 120)
    );
    res.json({ success: true, subscriptions: rows.map(formatVipSubDto) });
  }

  public async grantManualVip(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const plan = await vipClubRepository.findPlanById(tenantId, String(req.body.vipPlanId));
    if (!plan) throw new NotFoundError('Plano VIP não encontrado.');
    const phone = normalizePhoneDigits(req.body.memberPhone);
    const subId = await vipClubRepository.createPendingSubscription({
      tenantId,
      vipPlanId: plan.id,
      memberPhone: phone,
      memberJid: `${phone}@s.whatsapp.net`,
      memberName: String(req.body.memberName || phone).trim(),
      amountPaid: Number(plan.price),
    });
    const result = await vipClubService.activateSubscription({
      tenantId,
      subscriptionId: subId,
      daysOverride: req.body.days ? Number(req.body.days) : undefined,
      actorName: req.user?.username || 'Administrador',
    });
    res.json({ success: true, ...result });
  }

  public async activateSubscription(req: Request, res: Response): Promise<void> {
    const result = await vipClubService.activateSubscription({
      tenantId: req.effectiveTenantId!,
      subscriptionId: String(req.params.id),
      daysOverride: req.body?.days ? Number(req.body.days) : undefined,
      actorName: req.user?.username || 'Administrador',
    });
    res.json({ success: true, ...result });
  }

  public async cancelSubscription(req: Request, res: Response): Promise<void> {
    const sub = await vipClubRepository.findSubscriptionById(req.effectiveTenantId!, String(req.params.id));
    if (!sub) throw new NotFoundError('Assinatura VIP não encontrada.');
    await vipClubRepository.setSubscriptionStatus(req.effectiveTenantId!, sub.id, 'CANCELLED');
    res.json({ success: true });
  }

  public async renderPublicCheckoutPage(req: Request, res: Response): Promise<void> {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const row = await vipClubRepository.findPublicPlanBySlug(slug);
    if (!row) {
      res
        .status(404)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Clube VIP Indisponível</title><style>body{font-family:system-ui,sans-serif;background:#090d16;color:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px}.box{max-width:420px;background:#111827;border:1px solid #1f2937;border-radius:18px;padding:24px;text-align:center}</style></head><body><div class="box"><h1>Clube VIP não encontrado</h1><p>Este link de assinatura foi encerrado ou não existe.</p></div></body></html>`);
      return;
    }

    const plan = formatVipPlanDto(row);
    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapeHtml(plan.name)} — Acesso VIP</title>
<style>
  *{box-sizing:border-box}body{margin:0;background:#090d16;color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;padding:20px;display:flex;justify-content:center;align-items:center;min-height:100vh}
  .card{width:100%;max-width:460px;background:#111827;border:1px solid #1f2937;border-radius:20px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  .badge{display:inline-block;padding:4px 10px;border-radius:999px;background:#10b98122;color:#34d399;border:1px solid #10b98155;font-size:11px;font-weight:700}
  h1{font-size:22px;margin:10px 0 6px}.desc{font-size:13px;color:#94a3b8;line-height:1.5;margin-bottom:16px}
  .price{font-size:30px;font-weight:900;color:#10b981;margin:8px 0 18px}.price small{font-size:13px;color:#94a3b8;font-weight:500}
  label{display:block;font-size:12px;color:#cbd5e1;margin:10px 0 4px;font-weight:600}
  input{width:100%;padding:11px 12px;border-radius:12px;border:1px solid #334155;background:#090d16;color:#f8fafc;font-size:14px}
  button{margin-top:16px;width:100%;padding:13px;border:none;border-radius:12px;background:#10b981;color:#042f2e;font-size:14px;font-weight:800;cursor:pointer}
  button:disabled{opacity:.6}.pix{margin-top:18px;padding:16px;border-radius:14px;background:#0b1324;border:1px solid #10b98155;text-align:center;display:none}
  .pix img{width:200px;height:200px;border-radius:12px;background:#fff;padding:6px;margin:10px auto;display:block}
  textarea{width:100%;margin-top:8px;padding:8px;border-radius:10px;background:#090d16;color:#e2e8f0;border:1px solid #334155;font-family:monospace;font-size:11px;min-height:66px}
  .err{margin-top:10px;color:#fda4af;font-size:12px;display:none}
</style></head>
<body>
  <div class="card">
    <span class="badge">🌟 CLUBE VIP AUTOMÁTICO · NEXUSWA</span>
    <h1>${escapeHtml(plan.name)}</h1>
    <div class="desc">${escapeHtml(plan.description || 'Acesso VIP exclusivo com liberação automática no WhatsApp após o pagamento PIX.')}</div>
    <div class="price">R$ ${plan.price.toFixed(2).replace('.', ',')} <small>/ ${plan.durationDays} dias</small></div>
    <form id="f">
      <label>Seu Nome</label>
      <input id="name" required placeholder="Ex: João Silva"/>
      <label>Seu WhatsApp (com DDD)</label>
      <input id="phone" required placeholder="Ex: 11999998888"/>
      <label>E-mail (opcional para recibo)</label>
      <input id="email" type="email" placeholder="seu@email.com"/>
      <button id="btn" type="submit">Gerar PIX Instantâneo</button>
    </form>
    <div id="err" class="err"></div>
    <div id="pix" class="pix">
      <div style="font-weight:700;color:#34d399">PIX gerado! Pague para liberar automaticamente no WhatsApp</div>
      <img id="qr" alt="QR Code PIX"/>
      <textarea id="code" readonly></textarea>
      <button type="button" onclick="navigator.clipboard.writeText(document.getElementById('code').value);this.textContent='Código PIX Copiado!'">Copiar PIX Copia e Cola</button>
    </div>
  </div>
<script>
document.getElementById('f').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btn');
  const err = document.getElementById('err');
  err.style.display='none'; btn.disabled=true; btn.textContent='Gerando PIX...';
  try {
    const r = await fetch('/vip/' + ${JSON.stringify(plan.slug)} + '/checkout', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        memberName: document.getElementById('name').value,
        memberPhone: document.getElementById('phone').value,
        memberEmail: document.getElementById('email').value
      })
    });
    const d = await r.json();
    if (!r.ok || !d.success) throw new Error(d.error || 'Erro ao gerar PIX.');
    const pix = d.pix;
    document.getElementById('code').value = pix.qrCode || '';
    const img = document.getElementById('qr');
    if (pix.qrCodeBase64) {
      img.src = pix.qrCodeBase64.startsWith('data:') ? pix.qrCodeBase64 : 'data:image/png;base64,' + pix.qrCodeBase64;
      img.style.display = 'block';
    } else { img.style.display = 'none'; }
    document.getElementById('pix').style.display = 'block';
    btn.textContent = 'PIX Gerado!';
  } catch (ex) {
    err.textContent = ex.message; err.style.display='block';
    btn.disabled=false; btn.textContent='Gerar PIX Instantâneo';
  }
});
</script>
</body></html>`;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  public async publicCheckout(req: Request, res: Response): Promise<void> {
    const result = await vipClubService.startPublicCheckout({
      slug: String(req.params.slug || '').trim().toLowerCase(),
      memberName: req.body.memberName,
      memberPhone: req.body.memberPhone,
      memberEmail: req.body.memberEmail || undefined,
    });
    res.json({ success: true, ...result });
  }
}

export const vipClubController = new VipClubController();
