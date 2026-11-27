import type { Request, Response } from 'express';
import { NotFoundError } from '../middlewares/http.middleware.js';
import { ADMIN_CROSS_GROUP_SCOPE, nexusMindRepository } from '../repositories/nexusMindRepository.js';
import {
  formatGroupMemoryDto,
  formatGroupMomentDto,
  formatPersonProfileDto,
  nexusMindService,
} from '../services/ai/nexusMindService.js';
import { voiceTtsService } from '../services/ai/voiceTtsService.js';

class NexusMindController {
  public async getBrainOverview(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const groupJid = req.query.groupJid ? String(req.query.groupJid).trim() : '';
    const limit = Number(req.query.limit || 40);

    const [stats, adminProfiles, groupMemories, groupPeople, moments] = await Promise.all([
      nexusMindRepository.getBrainOverviewStats(tenantId),
      nexusMindRepository.listPersonProfiles(tenantId, ADMIN_CROSS_GROUP_SCOPE, 30),
      groupJid ? nexusMindRepository.listGroupMemories(tenantId, groupJid, limit) : Promise.resolve([]),
      groupJid ? nexusMindRepository.listPersonProfiles(tenantId, groupJid, limit) : Promise.resolve([]),
      groupJid ? nexusMindRepository.listGroupMoments(tenantId, groupJid, 25) : Promise.resolve([]),
    ]);

    res.json({
      success: true,
      stats,
      adminCrossProfiles: adminProfiles.map(formatPersonProfileDto),
      groupMemories: groupMemories.map(formatGroupMemoryDto),
      groupPeople: groupPeople.map(formatPersonProfileDto),
      moments: moments.map(formatGroupMomentDto),
    });
  }

  public async createMemory(req: Request, res: Response): Promise<void> {
    const id = await nexusMindRepository.upsertGroupMemory({
      tenantId: req.effectiveTenantId!,
      groupJid: req.body.groupJid,
      memoryType: req.body.memoryType,
      contentKey: req.body.contentKey,
      contentValue: req.body.contentValue,
      sourceMemberName: req.user?.username || 'Painel',
      isPinned: Boolean(req.body.isPinned),
    });
    res.status(201).json({ success: true, id });
  }

  public async pinMemory(req: Request, res: Response): Promise<void> {
    const ok = await nexusMindRepository.pinGroupMemory(
      req.effectiveTenantId!,
      String(req.params.id),
      Boolean(req.body.isPinned)
    );
    if (!ok) throw new NotFoundError('Memória não encontrada.');
    res.json({ success: true });
  }

  public async deleteMemory(req: Request, res: Response): Promise<void> {
    const ok = await nexusMindRepository.deleteGroupMemory(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Memória não encontrada.');
    res.json({ success: true });
  }

  public async deletePersonProfile(req: Request, res: Response): Promise<void> {
    const ok = await nexusMindRepository.deletePersonProfile(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Perfil não encontrado.');
    res.json({ success: true });
  }

  public async createMoment(req: Request, res: Response): Promise<void> {
    const moment = await nexusMindRepository.createGroupMoment({
      tenantId: req.effectiveTenantId!,
      ...req.body,
    });
    res.status(201).json({ success: true, moment: formatGroupMomentDto(moment) });
  }

  public async deleteMoment(req: Request, res: Response): Promise<void> {
    const ok = await nexusMindRepository.deleteGroupMoment(req.effectiveTenantId!, String(req.params.id));
    if (!ok) throw new NotFoundError('Momento não encontrado.');
    res.json({ success: true });
  }

  public async generateMeme(req: Request, res: Response): Promise<void> {
    const result = await nexusMindService.generateGroupMeme({
      tenantId: req.effectiveTenantId!,
      groupJid: req.body.groupJid,
      groupName: req.body.groupName || 'Grupo',
      topic: req.body.topic,
      authorName: req.body.authorName || req.user?.username || 'NexusMind',
      renderSticker: req.body.renderSticker !== false,
    });
    res.json({
      success: true,
      moment: formatGroupMomentDto(result.moment),
      topText: result.topText,
      bottomText: result.bottomText,
      caption: result.caption,
      stickerBase64: result.stickerBase64,
    });
  }

  public async simulateLocalBrain(req: Request, res: Response): Promise<void> {
    const tenantId = req.effectiveTenantId!;
    const groupName = req.body.groupName || 'Grupo Simulação';
    const senderJid = req.body.senderJid || '5511999990000@s.whatsapp.net';
    const senderName = req.body.senderName || req.user?.username || 'Participante';
    const isSenderAdmin = Boolean(req.body.isSenderAdmin);

    const observed = await nexusMindService.observeGroupMessage({
      tenantId,
      groupJid: req.body.groupJid,
      groupName,
      senderJid,
      senderName,
      isSenderAdmin,
      text: req.body.messageText,
      autoCaptureMoments: true,
      adminCrossGroupMemory: true,
    });

    const reply = await nexusMindService.generateInternalBrainReply({
      tenantId,
      groupJid: req.body.groupJid,
      groupName,
      senderJid,
      senderName,
      isSenderAdmin,
      messageText: req.body.messageText,
    });

    res.json({
      success: true,
      ...reply,
      learnedItems: observed.learnedItems,
      capturedMoment: observed.capturedMoment ? formatGroupMomentDto(observed.capturedMoment) : null,
    });
  }

  public async ragImportUrl(req: Request, res: Response): Promise<void> {
    const out = await nexusMindService.importKnowledgeFromUrl({
      tenantId: req.effectiveTenantId!,
      url: req.body.url,
      title: req.body.title,
      groupJid: req.body.groupJid || null,
    });
    res.status(201).json({
      success: true,
      ...out,
      title: out.doc.title,
      chars: out.extractedChars,
    });
  }

  public async ragImportFile(req: Request, res: Response): Promise<void> {
    const out = await nexusMindService.importKnowledgeFromFile({
      tenantId: req.effectiveTenantId!,
      filename: req.body.filename,
      contentBase64: req.body.contentBase64,
      groupJid: req.body.groupJid || null,
    });
    res.status(201).json({
      success: true,
      ...out,
      title: out.doc.title,
      chars: out.extractedChars,
    });
  }

  public async testVoiceTts(req: Request, res: Response): Promise<void> {
    const out = await voiceTtsService.synthesizeSpeech({
      tenantId: req.effectiveTenantId!,
      text: req.body.text,
      provider: req.body.provider,
      voiceName: req.body.voiceName,
      voiceStyle: req.body.voiceStyle,
    });
    res.json({
      success: true,
      providerUsed: out.providerUsed,
      voiceUsed: out.voiceUsed,
      seconds: out.seconds,
      mimeType: out.mimeType,
      audioDataUrl: `data:${out.mimeType};base64,${out.audioBuffer.toString('base64')}`,
    });
  }
}

export const nexusMindController = new NexusMindController();
