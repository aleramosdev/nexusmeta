import type { Request, Response } from 'express';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { omnichannelRepository } from '../repositories/omnichannelRepository.js';
import {
  formatOmnichannelBridgeDto,
  formatOmnichannelChannelDto,
  omnichannelService,
} from '../services/omnichannel/omnichannelService.js';

class OmnichannelController {
  public async listOverview(req: Request, res: Response): Promise<void> {
    const [channels, bridges] = await Promise.all([
      omnichannelRepository.listChannels(req.effectiveTenantId!),
      omnichannelRepository.listBridges(req.effectiveTenantId!),
    ]);
    res.json({
      success: true,
      channels: channels.map(formatOmnichannelChannelDto),
      bridges: bridges.map(formatOmnichannelBridgeDto),
    });
  }

  public async createChannel(req: Request, res: Response): Promise<void> {
    const out = await omnichannelService.createChannel({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    res.status(201).json({ success: true, ...out });
  }

  public async deleteChannel(req: Request, res: Response): Promise<void> {
    const ok = await omnichannelRepository.deleteChannel(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Canal não encontrado.');
    res.json({ success: true });
  }

  public async createBridge(req: Request, res: Response): Promise<void> {
    const id = await omnichannelRepository.createBridge({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    const list = await omnichannelRepository.listBridges(req.effectiveTenantId!);
    const created = list.find((b) => b.id === id);
    res.status(201).json({ success: true, bridge: created ? formatOmnichannelBridgeDto(created) : { id } });
  }

  public async toggleBridge(req: Request, res: Response): Promise<void> {
    const ok = await omnichannelRepository.toggleBridge(
      req.effectiveTenantId!,
      String(req.params.id),
      Boolean(req.body.isActive)
    );
    if (!ok) throw new NotFoundError('Ponte não encontrada.');
    res.json({ success: true });
  }

  public async deleteBridge(req: Request, res: Response): Promise<void> {
    const ok = await omnichannelRepository.deleteBridge(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Ponte não encontrada.');
    res.json({ success: true });
  }

  public async testSend(req: Request, res: Response): Promise<void> {
    const out = await omnichannelService.sendToChannel({
      tenantId: req.effectiveTenantId!,
      channelId: req.body.channelId,
      chatId: req.body.chatId,
      text: req.body.text,
      embedTitle: 'Teste NexusWA Omnichannel',
    });
    res.json({ success: true, ...out });
  }

  public async telegramInboundWebhook(req: Request, res: Response): Promise<void> {
    const secret = String(req.headers['x-telegram-bot-api-secret-token'] || '').trim();
    const out = await omnichannelService.handleTelegramInboundWebhook({
      channelId: String(req.params.id),
      secretTokenHeader: secret,
      update: req.body || {},
    });
    res.json({ success: true, ...out });
  }
}

export const omnichannelController = new OmnichannelController();
