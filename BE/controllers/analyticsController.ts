import type { Request, Response } from 'express';
import { analyticsService } from '../services/audit/analyticsService.js';

class AnalyticsController {
  public async getExecutiveDashboard(req: Request, res: Response): Promise<void> {
    const dashboard = await analyticsService.getExecutiveDashboard(
      req.effectiveTenantId!,
      Number(req.query.days || 30),
      req.query.groupJid ? String(req.query.groupJid) : undefined
    );
    res.json({ success: true, dashboard });
  }

  public async sendWeeklyDigest(req: Request, res: Response): Promise<void> {
    const out = await analyticsService.dispatchWeeklyDigest(
      req.effectiveTenantId!,
      req.body?.targetGroupJid ? String(req.body.targetGroupJid) : undefined
    );
    res.json({ success: true, ...out });
  }
}

export const analyticsController = new AnalyticsController();
