import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './baseRepository.js';

export interface OmnichannelChannelRow {
  id: string;
  tenant_id: string;
  platform: 'telegram' | 'discord';
  name: string;
  credentials_enc: string;
  webhook_secret: string | null;
  status: string;
  metadata_json: string | null;
  created_at: string;
  updated_at: string;
}

export interface OmnichannelBridgeRow {
  id: string;
  tenant_id: string;
  name: string;
  wa_group_jid: string;
  wa_group_name: string | null;
  remote_channel_id: string;
  remote_chat_id: string;
  direction: 'wa_to_remote' | 'remote_to_wa' | 'bidirectional';
  bridge_media: number | boolean;
  bridge_staff_alerts: number | boolean;
  is_active: number | boolean;
  forwarded_count: number;
  last_forwarded_at: string | null;
  created_at: string;
  platform?: 'telegram' | 'discord';
  channel_name?: string;
}

class OmnichannelRepository extends BaseRepository {
  public async listChannels(tenantId: string): Promise<OmnichannelChannelRow[]> {
    return await this.findAll<OmnichannelChannelRow>(
      `SELECT * FROM omnichannel_channels WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );
  }

  public async findChannelById(id: string, tenantId?: string): Promise<OmnichannelChannelRow | null> {
    if (tenantId) {
      return await this.findOne<OmnichannelChannelRow>(
        `SELECT * FROM omnichannel_channels WHERE id = ? AND tenant_id = ? LIMIT 1`,
        [id, tenantId]
      );
    }
    return await this.findOne<OmnichannelChannelRow>(
      `SELECT * FROM omnichannel_channels WHERE id = ? LIMIT 1`,
      [id]
    );
  }

  public async createChannel(params: {
    tenantId: string;
    platform: 'telegram' | 'discord';
    name: string;
    credentialsEnc: string;
    webhookSecret: string | null;
    metadataJson?: string | null;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO omnichannel_channels (
        id, tenant_id, platform, name, credentials_enc, webhook_secret, status, metadata_json
      ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        id,
        params.tenantId,
        params.platform,
        params.name,
        params.credentialsEnc,
        params.webhookSecret,
        params.metadataJson || '{}',
      ]
    );
    return id;
  }

  public async deleteChannel(tenantId: string, id: string): Promise<boolean> {
    await this.run(`DELETE FROM omnichannel_bridges WHERE tenant_id = ? AND remote_channel_id = ?`, [tenantId, id]);
    const res = await this.run(`DELETE FROM omnichannel_channels WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }

  public async listBridges(tenantId: string): Promise<OmnichannelBridgeRow[]> {
    return await this.findAll<OmnichannelBridgeRow>(
      `SELECT b.*, c.platform, c.name AS channel_name
       FROM omnichannel_bridges b
       LEFT JOIN omnichannel_channels c ON c.id = b.remote_channel_id
       WHERE b.tenant_id = ?
       ORDER BY b.created_at DESC`,
      [tenantId]
    );
  }

  public async findActiveBridgesForWaGroup(tenantId: string, waGroupJid: string): Promise<OmnichannelBridgeRow[]> {
    return await this.findAll<OmnichannelBridgeRow>(
      `SELECT b.*, c.platform, c.name AS channel_name
       FROM omnichannel_bridges b
       INNER JOIN omnichannel_channels c ON c.id = b.remote_channel_id
       WHERE b.tenant_id = ? AND b.wa_group_jid = ? AND b.is_active = 1
         AND b.direction IN ('wa_to_remote', 'bidirectional')`,
      [tenantId, waGroupJid]
    );
  }

  public async findActiveStaffAlertBridges(tenantId: string, waGroupJid?: string | null): Promise<OmnichannelBridgeRow[]> {
    if (waGroupJid) {
      return await this.findAll<OmnichannelBridgeRow>(
        `SELECT b.*, c.platform, c.name AS channel_name
         FROM omnichannel_bridges b
         INNER JOIN omnichannel_channels c ON c.id = b.remote_channel_id
         WHERE b.tenant_id = ? AND b.is_active = 1 AND b.bridge_staff_alerts = 1
           AND (b.wa_group_jid = ? OR b.wa_group_jid = '*')`,
        [tenantId, waGroupJid]
      );
    }
    return await this.findAll<OmnichannelBridgeRow>(
      `SELECT b.*, c.platform, c.name AS channel_name
       FROM omnichannel_bridges b
       INNER JOIN omnichannel_channels c ON c.id = b.remote_channel_id
       WHERE b.tenant_id = ? AND b.is_active = 1 AND b.bridge_staff_alerts = 1`,
      [tenantId]
    );
  }

  public async findActiveBridgesForRemoteChat(channelId: string, remoteChatId: string): Promise<OmnichannelBridgeRow[]> {
    return await this.findAll<OmnichannelBridgeRow>(
      `SELECT b.*, c.platform, c.name AS channel_name
       FROM omnichannel_bridges b
       INNER JOIN omnichannel_channels c ON c.id = b.remote_channel_id
       WHERE b.remote_channel_id = ? AND b.remote_chat_id = ? AND b.is_active = 1
         AND b.direction IN ('remote_to_wa', 'bidirectional')`,
      [channelId, remoteChatId]
    );
  }

  public async createBridge(params: {
    tenantId: string;
    name: string;
    waGroupJid: string;
    waGroupName?: string | null;
    remoteChannelId: string;
    remoteChatId: string;
    direction: 'wa_to_remote' | 'remote_to_wa' | 'bidirectional';
    bridgeMedia: boolean;
    bridgeStaffAlerts: boolean;
  }): Promise<string> {
    const id = uuidv4();
    await this.run(
      `INSERT INTO omnichannel_bridges (
        id, tenant_id, name, wa_group_jid, wa_group_name, remote_channel_id, remote_chat_id,
        direction, bridge_media, bridge_staff_alerts, is_active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        params.tenantId,
        params.name,
        params.waGroupJid,
        params.waGroupName || null,
        params.remoteChannelId,
        params.remoteChatId,
        params.direction,
        params.bridgeMedia ? 1 : 0,
        params.bridgeStaffAlerts ? 1 : 0,
      ]
    );
    return id;
  }

  public async toggleBridge(tenantId: string, id: string, isActive: boolean): Promise<boolean> {
    const res = await this.run(
      `UPDATE omnichannel_bridges SET is_active = ? WHERE id = ? AND tenant_id = ?`,
      [isActive ? 1 : 0, id, tenantId]
    );
    return res.affectedRows > 0;
  }

  public async touchBridgeForwarded(id: string): Promise<void> {
    await this.run(
      `UPDATE omnichannel_bridges SET forwarded_count = forwarded_count + 1, last_forwarded_at = ? WHERE id = ?`,
      [this.nowUtc(), id]
    );
  }

  public async deleteBridge(tenantId: string, id: string): Promise<boolean> {
    const res = await this.run(`DELETE FROM omnichannel_bridges WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return res.affectedRows > 0;
  }
}

export const omnichannelRepository = new OmnichannelRepository();
