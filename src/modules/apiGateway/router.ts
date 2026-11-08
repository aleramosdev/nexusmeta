import { Router } from 'express';
import { requireApiKey } from '../../middlewares/apiKeyAuth.js';
import { whatsapp } from '../../services/whatsapp.js';
import { automation } from '../../services/automation.js';
import { storage } from '../../services/storage.js';
import { InstancePoolService } from '../../services/instancePool.js';
import type { WhatsAppGroupTarget } from '../../types/index.js';

export const apiGatewayRouter = Router();

// Endpoint do esquema OpenAPI 3.1
apiGatewayRouter.get('/openapi.json', (req, res) => {
    res.json({
        openapi: '3.1.0',
        info: {
            title: 'BotWhatsApp Inbound API Gateway',
            version: '1.0.0',
            description: 'API Gateway nativa de alto desempenho para automacao e integracao externa com WhatsApp, protegida por chaves de API criptografadas e controle de taxa.',
        },
        servers: [
            {
                url: '/api/v1',
                description: 'Servidor Local / Gateway Principal',
            },
        ],
        components: {
            securitySchemes: {
                ApiKeyAuth: {
                    type: 'apiKey',
                    in: 'header',
                    name: 'X-API-Key',
                    description: 'Chave de API gerada no painel administrativo',
                },
                BearerAuth: {
                    type: 'http',
                    scheme: 'bearer',
                    description: 'Token Bearer com a chave de API',
                },
            },
        },
        security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
        paths: {
            '/inbound/status': {
                get: {
                    summary: 'Verificar status da conexao e fila',
                    description: 'Retorna a saude do socket do WhatsApp, o numero conectado e informacoes da fila de disparos.',
                    responses: {
                        '200': {
                            description: 'Status retornado com sucesso',
                        },
                        '401': {
                            description: 'Nao autorizado (chave ausente ou invalida)',
                        },
                    },
                },
            },
            '/inbound/send': {
                post: {
                    summary: 'Enviar mensagem para numero ou grupo',
                    description: 'Envia mensagem diretamente respeitando simulacao de digitacao e intervalos de seguranca.',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['to', 'message'],
                                    properties: {
                                        to: {
                                            type: 'string',
                                            example: '5522981555004 ou 120363045678901234@g.us',
                                            description: 'Numero com DDI ou ID completo de grupo do WhatsApp',
                                        },
                                        message: {
                                            type: 'string',
                                            example: 'Ola! Sua solicitacao foi confirmada com sucesso.',
                                        },
                                        simulateTyping: {
                                            type: 'boolean',
                                            default: true,
                                            description: 'Simular presenca digitando antes de entregar a mensagem',
                                        },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        '200': {
                            description: 'Mensagem enviada com sucesso',
                        },
                        '400': {
                            description: 'Parametros invalidos',
                        },
                    },
                },
            },
            '/inbound/campaign': {
                post: {
                    summary: 'Acionar campanha ou lista de grupos',
                    description: 'Adiciona itens a fila de postagem segura com protecao anti-ban e variacoes por IA.',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['promotionId'],
                                    properties: {
                                        promotionId: {
                                            type: 'string',
                                            description: 'ID do conteudo cadastrado no painel',
                                        },
                                        groupIds: {
                                            type: 'array',
                                            items: { type: 'string' },
                                            description: 'Lista opcional de IDs de grupos especificos',
                                        },
                                        listId: {
                                            type: 'string',
                                            description: 'ID da lista de horarios/segmentacao',
                                        },
                                    },
                                },
                            },
                        },
                    },
                    responses: {
                        '200': {
                            description: 'Campanha enfileirada com sucesso',
                        },
                    },
                },
            },
        },
    });
});

// Documentacao visual Swagger UI interativa
apiGatewayRouter.get('/docs', (req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`
<!DOCTYPE html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8">
    <title>Documentacao OpenAPI - BotWhatsApp Gateway</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui.css" />
    <style>
      body { margin: 0; padding: 0; background: #0f172a; font-family: sans-serif; }
      .swagger-ui .topbar { display: none; }
      .swagger-ui { background: #ffffff; border-radius: 16px; margin: 24px auto; max-width: 1400px; padding: 20px; box-shadow: 0 10px 25px rgba(0,0,0,0.3); }
      .swagger-ui .info h2 { color: #0f172a; font-weight: 800; }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5.11.0/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => {
        window.ui = SwaggerUIBundle({
          url: '/api/v1/openapi.json',
          dom_id: '#swagger-ui',
          deepLinking: true,
          presets: [
            SwaggerUIBundle.presets.apis,
            SwaggerUIBundle.SwaggerUIStandalonePreset
          ],
          layout: "BaseLayout"
        });
      };
    </script>
  </body>
</html>
    `);
});

// Endpoint: Status do Gateway
apiGatewayRouter.get('/inbound/status', requireApiKey('read_status'), async (req, res) => {
    try {
        const waStatus = whatsapp.getStatus();
        const queueProgress = automation.getProgress();
        const targets = storage.getTargets();
        const instances = await InstancePoolService.listInstances();

        res.json({
            gatewayStatus: 'online',
            authenticatedAs: req.apiKeyItem?.name,
            timestamp: new Date().toISOString(),
            whatsapp: {
                status: waStatus.status,
                phone: waStatus.userPhone,
                name: waStatus.userName,
            },
            instancesSummary: {
                total: instances.length,
                connected: instances.filter(i => i.status === 'connected').length,
            },
            queue: {
                status: queueProgress.status,
                total: queueProgress.totalQueue,
                processed: queueProgress.processedCount,
            },
            targetsCount: targets.length,
        });
    } catch (error: any) {
        res.status(500).json({ error: error?.message || 'Falha ao consultar status.' });
    }
});

// Endpoint: Envio de mensagem individual ou em grupo
apiGatewayRouter.post('/inbound/send', requireApiKey('send_message'), async (req, res) => {
    try {
        const { to, message, simulateTyping } = req.body;

        if (!to || typeof to !== 'string') {
            res.status(400).json({ error: 'Campo "to" e obrigatorio (numero ou ID de grupo).' });
            return;
        }

        if (!message || typeof message !== 'string') {
            res.status(400).json({ error: 'Campo "message" e obrigatorio.' });
            return;
        }

        let targetJid = to.trim();
        if (!targetJid.includes('@')) {
            // Limpa caracteres especiais e formata como s.whatsapp.net
            const cleanNumber = targetJid.replace(/\D/g, '');
            targetJid = `${cleanNumber}@s.whatsapp.net`;
        }

        const sendResult = await whatsapp.sendTextMessage(targetJid, message.trim());

        res.json({
            success: true,
            recipient: targetJid,
            timestamp: new Date().toISOString(),
            details: sendResult,
        });
    } catch (error: any) {
        res.status(500).json({
            error: error?.message || 'Falha ao despachar mensagem pelo socket do WhatsApp.',
        });
    }
});

// Endpoint: Acionar Campanha
apiGatewayRouter.post('/inbound/campaign', requireApiKey('queue_campaign'), async (req, res) => {
    try {
        const { promotionId, groupIds, listId } = req.body;

        if (!promotionId) {
            res.status(400).json({ error: 'Campo "promotionId" e obrigatorio.' });
            return;
        }

        const promotions = storage.getPromotions();
        const promo = promotions.find(p => p.id === promotionId);
        if (!promo) {
            res.status(404).json({ error: 'Conteudo de divulgacao nao encontrado.' });
            return;
        }

        let targets = storage.getTargets();

        if (groupIds && Array.isArray(groupIds) && groupIds.length > 0) {
            targets = targets.filter((t: WhatsAppGroupTarget) => groupIds.includes(t.id));
        } else if (listId) {
            const lists = storage.getScheduleLists();
            const list = lists.find(l => l.id === listId);
            if (list) {
                targets = targets.filter((t: WhatsAppGroupTarget) => list.groupIds.includes(t.id));
            }
        }

        const targetIds = targets.map((t: WhatsAppGroupTarget) => t.id);
        await automation.buildQueue(targetIds, listId);
        automation.startQueue();

        res.json({
            success: true,
            message: `Campanha iniciada com sucesso para ${targets.length} grupos alvo.`,
            promotionTitle: promo.title,
            targetsCount: targets.length,
        });
    } catch (error: any) {
        res.status(500).json({ error: error?.message || 'Falha ao enfileirar campanha.' });
    }
});
