import type { Request, Response } from 'express';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { growthPostsRepository } from '../repositories/growthPostsRepository.js';
import { linkTrackerService } from '../services/posts/linkTrackerService.js';
import { formatClonerRuleDto, offerClonerService, rewriteOfferMessageAffiliates } from '../services/posts/offerClonerService.js';

class GrowthPostsController {
  public async redirectTrackedLink(req: Request, res: Response): Promise<void> {
    const code = String(req.params.code || '').trim();
    const ipRaw = String(req.headers['x-forwarded-for'] || req.ip || 'anon').split(',')[0].trim();
    const resolved = await linkTrackerService.recordClickAndResolve(
      code,
      ipRaw,
      String(req.headers['user-agent'] || '')
    );
    if (!resolved) {
      res.status(404).send('Link rastreado não encontrado ou expirado.');
      return;
    }
    res.redirect(302, resolved.targetUrl);
  }

  public async getLinkAnalytics(req: Request, res: Response): Promise<void> {
    const analytics = await linkTrackerService.getAnalytics(req.effectiveTenantId!);
    res.json({ success: true, analytics });
  }

  public async createTrackedLink(req: Request, res: Response): Promise<void> {
    const link = await linkTrackerService.createTrackedLink({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    res.status(201).json({ success: true, link });
  }

  public async deleteTrackedLink(req: Request, res: Response): Promise<void> {
    const ok = await growthPostsRepository.deleteTrackedLink(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Link rastreado não encontrado.');
    res.json({ success: true });
  }

  public async listClonerRules(req: Request, res: Response): Promise<void> {
    const rows = await growthPostsRepository.listClonerRules(req.effectiveTenantId!);
    res.json({ success: true, rules: rows.map(formatClonerRuleDto) });
  }

  public async createClonerRule(req: Request, res: Response): Promise<void> {
    const id = await growthPostsRepository.createClonerRule({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    const rows = await growthPostsRepository.listClonerRules(req.effectiveTenantId!);
    const created = rows.find((r) => r.id === id);
    res.status(201).json({ success: true, rule: created ? formatClonerRuleDto(created) : { id } });
  }

  public async updateClonerRule(req: Request, res: Response): Promise<void> {
    const ok = await growthPostsRepository.updateClonerRule(
      req.effectiveTenantId!,
      String(req.params.id),
      req.body
    );
    if (!ok) throw new NotFoundError('Regra do Cloner não encontrada.');
    res.json({ success: true });
  }

  public async deleteClonerRule(req: Request, res: Response): Promise<void> {
    const ok = await growthPostsRepository.deleteClonerRule(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Regra do Cloner não encontrada.');
    res.json({ success: true });
  }

  public async testRewriteOffer(req: Request, res: Response): Promise<void> {
    const out = rewriteOfferMessageAffiliates(req.body.sampleText, req.body.affiliateTags || {});
    res.json({
      success: true,
      ...out,
      rewrittenText: out.text,
      replacedCount: out.replacedUrls,
    });
  }

  public async publishStatus(req: Request, res: Response): Promise<void> {
    const out = await offerClonerService.publishToWhatsAppStatus({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    res.json({ success: true, ...out });
  }
}

export const growthPostsController = new GrowthPostsController();
