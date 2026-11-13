import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';

export interface ResolvedIdentity {
  originalJid: string;
  lid: string | null;
  phoneJid: string | null;
  phoneNumber: string | null;
  pvTargetJid: string;
  pushName: string | null;
}

export function cleanJidDigits(jid: string | null | undefined): string {
  if (!jid) return '';
  return String(jid).split(':')[0].split('@')[0].replace(/\D/g, '');
}

export function isLidJid(jid: string | null | undefined): boolean {
  return Boolean(jid && jid.includes('@lid'));
}

export function isPhoneJid(jid: string | null | undefined): boolean {
  return Boolean(jid && (jid.includes('@s.whatsapp.net') || jid.includes('@c.us')));
}

class JidResolver {
  private memCache = new Map<string, { phoneNumber: string | null; phoneJid: string | null; lid: string | null; pushName: string | null }>();

  public async recordMapping(params: {
    tenantId: string;
    lid?: string | null;
    phoneJid?: string | null;
    phoneNumber?: string | null;
    pushName?: string | null;
  }): Promise<void> {
    const { tenantId } = params;
    const rawLid = params.lid && isLidJid(params.lid) ? params.lid.split(':')[0] : null;
    let cleanPhone = params.phoneNumber ? params.phoneNumber.replace(/\D/g, '') : '';
    if (!cleanPhone && params.phoneJid && isPhoneJid(params.phoneJid)) {
      cleanPhone = cleanJidDigits(params.phoneJid);
    }
    const phoneJid = cleanPhone ? `${cleanPhone}@s.whatsapp.net` : null;
    const pushName = params.pushName ? params.pushName.slice(0, 170) : null;

    if (!rawLid &&!cleanPhone) return;

    if (rawLid) {
      this.memCache.set(`${tenantId}:${rawLid}`, {
        lid: rawLid,
        phoneJid,
        phoneNumber: cleanPhone || null,
        pushName,
      });
    }
    if (cleanPhone) {
      this.memCache.set(`${tenantId}:${cleanPhone}@s.whatsapp.net`, {
        lid: rawLid,
        phoneJid,
        phoneNumber: cleanPhone,
        pushName,
      });
    }

    if (rawLid) {
      try {
        await exec(
          `INSERT INTO jid_mappings (id, tenant_id, lid, phone_jid, phone_number, push_name)
           VALUES (?, ?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE
             phone_jid = COALESCE(VALUES(phone_jid), phone_jid),
             phone_number = COALESCE(VALUES(phone_number), phone_number),
             push_name = COALESCE(VALUES(push_name), push_name)`,
          [uuidv4(), tenantId, rawLid, phoneJid, cleanPhone || null, pushName]
        );
      } catch {}
    }
  }

  public async resolve(tenantId: string, jidOrPhone: string): Promise<ResolvedIdentity> {
    const raw = (jidOrPhone || '').trim();
    if (!raw) {
      return { originalJid: '', lid: null, phoneJid: null, phoneNumber: null, pvTargetJid: '', pushName: null };
    }

    if (isPhoneJid(raw) || /^\+?\d{10,15}$/.test(raw.replace(/\s+/g, ''))) {
      const digits = raw.includes('@') ? cleanJidDigits(raw) : raw.replace(/\D/g, '');
      const phoneJid = `${digits}@s.whatsapp.net`;
      const cached = this.memCache.get(`${tenantId}:${phoneJid}`);
      return {
        originalJid: raw,
        lid: cached?.lid || null,
        phoneJid,
        phoneNumber: digits,
        pvTargetJid: phoneJid,
        pushName: cached?.pushName || null,
      };
    }

    const normalizedLid = raw.split(':')[0];
    const cached = this.memCache.get(`${tenantId}:${normalizedLid}`);
    if (cached && cached.phoneNumber) {
      return {
        originalJid: raw,
        lid: normalizedLid,
        phoneJid: cached.phoneJid,
        phoneNumber: cached.phoneNumber,
        pvTargetJid: cached.phoneJid || normalizedLid,
        pushName: cached.pushName,
      };
    }

    try {
      const rows = await query<any>(
        `SELECT lid, phone_jid, phone_number, push_name FROM jid_mappings WHERE tenant_id = ? AND lid = ? LIMIT 1`,
        [tenantId, normalizedLid]
      );
      if (rows.length > 0 && rows[0].phone_number) {
        const entry = {
          lid: normalizedLid,
          phoneJid: rows[0].phone_jid || `${rows[0].phone_number}@s.whatsapp.net`,
          phoneNumber: rows[0].phone_number,
          pushName: rows[0].push_name || null,
        };
        this.memCache.set(`${tenantId}:${normalizedLid}`, entry);
        return {
          originalJid: raw,
          lid: entry.lid,
          phoneJid: entry.phoneJid,
          phoneNumber: entry.phoneNumber,
          pvTargetJid: entry.phoneJid || normalizedLid,
          pushName: entry.pushName,
        };
      }
    } catch {}

    return {
      originalJid: raw,
      lid: isLidJid(raw) ? normalizedLid : null,
      phoneJid: null,
      phoneNumber: null,
      pvTargetJid: normalizedLid,
      pushName: cached?.pushName || null,
    };
  }
}

export const jidResolver = new JidResolver();
