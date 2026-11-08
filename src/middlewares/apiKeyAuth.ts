import type { Request, Response, NextFunction } from 'express';
import { ApiKeyService } from '../services/apiKeyService.js';
import type { ApiKeyItem } from '../types/index.js';

declare global {
    namespace Express {
        interface Request {
            apiKeyItem?: ApiKeyItem;
        }
    }
}

export function requireApiKey(requiredPermission?: string) {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
        const headerKey = req.header('X-API-Key') || req.header('x-api-key');
        const authHeader = req.header('Authorization');

        let rawKey = headerKey;
        if (!rawKey && authHeader?.startsWith('Bearer ')) {
            rawKey = authHeader.substring(7).trim();
        }

        if (!rawKey) {
            res.status(401).json({
                error: 'Unauthorized',
                message: 'Chave de API ausente. Forneca o header X-API-Key ou Authorization: Bearer <key>',
            });
            return;
        }

        try {
            const keyItem = await ApiKeyService.validateKey(rawKey);
            if (!keyItem) {
                res.status(401).json({
                    error: 'Unauthorized',
                    message: 'Chave de API invalida ou revogada.',
                });
                return;
            }

            if (requiredPermission && !keyItem.permissions.includes(requiredPermission) && !keyItem.permissions.includes('*')) {
                res.status(403).json({
                    error: 'Forbidden',
                    message: `Chave de API sem permissao para esta operacao. Requer: ${requiredPermission}`,
                });
                return;
            }

            req.apiKeyItem = keyItem;
            next();
        } catch (error: any) {
            res.status(500).json({
                error: 'Internal Server Error',
                message: error?.message || 'Falha ao validar chave de API.',
            });
        }
    };
}
