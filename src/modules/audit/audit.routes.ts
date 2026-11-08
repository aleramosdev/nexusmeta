import { Router, Request, Response } from 'express';
import { requireAuth, requireAdmin } from '../../middlewares/auth.js';
import { query } from '../../database/connection.js';
import { getLocalAuditLogs } from '../../middlewares/security.js';

const router = Router();

router.use(requireAuth);
router.use(requireAdmin);

// Lista logs de auditoria e ameacas de intrusao (com contingencia local JSON caso MySQL esteja offline)
router.get('/', async (req: Request, res: Response) => {
    const limit = Math.min(parseInt((req.query.limit as string) || '50', 10) || 50, 200);
    try {
        const logs: any[] = await query(
            `SELECT id, event_type, username, user_id, ip_address, user_agent, details, created_at
             FROM security_audit_logs
             ORDER BY created_at DESC
             LIMIT ?`,
            [limit]
        );

        res.status(200).json(logs);
    } catch {
        const localLogs = getLocalAuditLogs(limit);
        res.status(200).json(localLogs);
    }
});

export default router;

