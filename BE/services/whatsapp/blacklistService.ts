import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { GroupConfig } from '../../types/index.js';
import { universalHashService } from '../security/universalHashService.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';

export interface BlacklistCheckResult {
  blocked: boolean;
  whitelisted: boolean;
  reason?: string;
  entryType?: 'PHONE' | 'DDI_BLOCK' | 'DDD_BLOCK' | 'GROUP_INTL_BLOCK' | 'WHITELIST_EXCEPTION';
  resolvedPhone?: string | null;
}

class BlacklistService {
  public normalizeDigits(value: string): string {
    return (value || '').replace(/\D/g, '');
  }

  public extractBrazilianDdd(phoneOrDigits: string | null | undefined): string | null {
    return universalHashService.extractBrazilianDdd(phoneOrDigits || '');
  }

  public async checkMember(params: {
    tenantId: string;
    groupJid: string;
    communityId: string | null;
    memberJid: string;
    groupConfig: GroupConfig;
  }): Promise<BlacklistCheckResult> {
    const { tenantId, groupJid, communityId, memberJid, groupConfig } = params;

    const identity = await jidResolver.resolve(tenantId, memberJid);
    const digits = identity.phoneNumber || cleanJidDigits(memberJid);
    const lid = identity.lid || (memberJid.includes('@lid') ? memberJid.split(':')[0] : null);
    const realPhone = identity.phoneNumber || (memberJid.includes('@s.whatsapp.net') ? digits : null);
    const targetCheckDigits = realPhone || digits;

    const rows = await query<any>(
      `SELECT * FROM blacklist_entries WHERE tenant_id = ?`,
      [tenantId]
    );

    const matchingScope = (row: any) => {
      if (row.scope === 'GLOBAL') return groupConfig.enforceGlobalBlacklist !== false;
      if (row.scope === 'COMMUNITY') return Boolean(communityId && row.target_scope_id === communityId);
      if (row.scope === 'GROUP') return row.target_scope_id === groupJid;
      return false;
    };

    // 1. Checa Whitelist Local primeiro (Prioridade Maxima sobre DDD/DDI/Blacklist)
    for (const row of rows) {
      if (row.entry_type !== 'WHITELIST_EXCEPTION') continue;
      if (!matchingScope(row) && row.scope !== 'GLOBAL') continue;
      const whiteDigits = this.normalizeDigits(row.phone_or_ddi);
      if (
        (digits && whiteDigits && (digits === whiteDigits || digits.endsWith(whiteDigits) || whiteDigits.endsWith(digits))) ||
        (lid && row.lid && row.lid === lid)
      ) {
        return {
          blocked: false,
          whitelisted: true,
          entryType: 'WHITELIST_EXCEPTION',
          resolvedPhone: identity.phoneNumber,
        };
      }
    }

    // 1b. Consulta Base Universal (Whitelist Universal tambem tem prioridade maxima sobre DDD/DDI)
    const univ =
      groupConfig.enforceGlobalBlacklist !== false
        ? await universalHashService.checkUniversalPhoneOrDdi(targetCheckDigits)
        : { blocked: false, whitelisted: false };

    if (univ.whitelisted) {
      return {
        blocked: false,
        whitelisted: true,
        entryType: 'WHITELIST_EXCEPTION',
        resolvedPhone: targetCheckDigits,
      };
    }

    // 2. Checa Blacklist direta por numero ou LID
    for (const row of rows) {
      if (row.entry_type !== 'PHONE') continue;
      if (!matchingScope(row)) continue;
      const banDigits = this.normalizeDigits(row.phone_or_ddi);
      if (
        (digits && banDigits && (digits === banDigits || (digits.length >= 8 && banDigits.length >= 8 && (digits.endsWith(banDigits) || banDigits.endsWith(digits))))) ||
        (lid && row.lid && row.lid === lid)
      ) {
        return {
          blocked: true,
          whitelisted: false,
          entryType: 'PHONE',
          reason: row.reason || 'Número presente na Lista Negra.',
          resolvedPhone: identity.phoneNumber,
        };
      }
    }

    // 3. Checa Bloqueio por DDD brasileiro (2 digitos apos +55)
    const brDdd = this.extractBrazilianDdd(targetCheckDigits);
    if (brDdd) {
      for (const row of rows) {
        if (row.entry_type !== 'DDD_BLOCK') continue;
        if (!matchingScope(row)) continue;
        const blockedDdd = this.normalizeDigits(row.ddd_code || row.phone_or_ddi).slice(0, 2);
        if (blockedDdd && blockedDdd === brDdd) {
          return {
            blocked: true,
            whitelisted: false,
            entryType: 'DDD_BLOCK',
            reason: row.reason || `DDD brasileiro (${brDdd}) bloqueado pela política de segurança.`,
            resolvedPhone: targetCheckDigits,
          };
        }
      }
    }

    // 4. Checa Bloqueio por DDI / Numeros Internacionais (quando numero real e conhecido)
    if (realPhone && realPhone.length >= 10) {
      for (const row of rows) {
        if (row.entry_type !== 'DDI_BLOCK') continue;
        if (!matchingScope(row)) continue;
        const ddi = this.normalizeDigits(row.phone_or_ddi);
        if (ddi && realPhone.startsWith(ddi)) {
          return {
            blocked: true,
            whitelisted: false,
            entryType: 'DDI_BLOCK',
            reason: row.reason || `DDI internacional +${ddi} bloqueado pela segurança.`,
            resolvedPhone: realPhone,
          };
        }
      }

      if (Array.isArray(groupConfig.blockedDdis) && groupConfig.blockedDdis.length > 0) {
        for (const rawDdi of groupConfig.blockedDdis) {
          const ddi = this.normalizeDigits(rawDdi);
          if (ddi && realPhone.startsWith(ddi)) {
            return {
              blocked: true,
              whitelisted: false,
              entryType: 'DDI_BLOCK',
              reason: `DDI +${ddi} bloqueado nas regras deste grupo.`,
              resolvedPhone: realPhone,
            };
          }
        }
      }

      if (groupConfig.blockInternationalNumbers) {
        const isBrazil = realPhone.startsWith('55') && realPhone.length >= 12 && realPhone.length <= 13;
        if (!isBrazil) {
          return {
            blocked: true,
            whitelisted: false,
            entryType: 'GROUP_INTL_BLOCK',
            reason: `Número internacional (+${realPhone.slice(0, 3)}...) não autorizado neste grupo (bloqueio DDI ativo sem exceção na Whitelist).`,
            resolvedPhone: realPhone,
          };
        }
      }
    }

    // 5. Checa bloqueios da Base Universal (PHONE -> DDD -> DDI)
    if (univ.blocked) {
      return {
        blocked: true,
        whitelisted: false,
        entryType: univ.matchType === 'DDD' ? 'DDD_BLOCK' : univ.matchType === 'DDI' ? 'DDI_BLOCK' : 'PHONE',
        reason: univ.reason || 'Bloqueado pela Base Universal.',
        resolvedPhone: targetCheckDigits,
      };
    }

    return { blocked: false, whitelisted: false, resolvedPhone: identity.phoneNumber };
  }

  public async addEntry(params: {
    tenantId: string;
    scope?: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
    targetScopeId?: string | null;
    entryType: 'PHONE' | 'DDI_BLOCK' | 'DDD_BLOCK' | 'WHITELIST_EXCEPTION';
    phoneOrDdi: string;
    lid?: string | null;
    reason?: string;
    addedBy?: string;
  }): Promise<{ id: string }> {
    const cleanRaw = this.normalizeDigits(params.phoneOrDdi);
    let clean = cleanRaw;
    let dddCode: string | null = null;
    if (params.entryType === 'DDD_BLOCK') {
      clean = cleanRaw.slice(0, 2);
      if (!/^[1-9][0-9]$/.test(clean)) {
        throw new Error('Informe um DDD brasileiro válido com 2 dígitos (ex: 11, 21, 85).');
      }
      dddCode = clean;
    } else if (!clean && !params.lid) {
      throw new Error('Informe um número de telefone ou código DDI válido.');
    }
    const id = uuidv4();
    await exec(
      `INSERT INTO blacklist_entries (
        id, tenant_id, scope, target_scope_id, entry_type, phone_or_ddi, ddd_code, lid, reason, added_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.scope || 'GLOBAL',
        params.targetScopeId || null,
        params.entryType,
        clean || params.phoneOrDdi,
        dddCode,
        params.lid || null,
        params.reason || null,
        params.addedBy || 'Painel',
      ]
    );
    return { id };
  }

  public async updateEntry(
    tenantId: string,
    id: string,
    updates: {
      scope?: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
      targetScopeId?: string | null;
      entryType?: 'PHONE' | 'DDI_BLOCK' | 'DDD_BLOCK' | 'WHITELIST_EXCEPTION';
      phoneOrDdi?: string;
      reason?: string;
    }
  ): Promise<boolean> {
    const rows = await query<any>(`SELECT * FROM blacklist_entries WHERE id = ? AND tenant_id = ? LIMIT 1`, [
      id,
      tenantId,
    ]);
    if (!rows.length) return false;
    const cur = rows[0];
    const nextType = updates.entryType ?? cur.entry_type;
    let cleanPhone =
      updates.phoneOrDdi !== undefined ? this.normalizeDigits(updates.phoneOrDdi) || cur.phone_or_ddi : cur.phone_or_ddi;
    let dddCode = cur.ddd_code || null;
    if (nextType === 'DDD_BLOCK') {
      cleanPhone = this.normalizeDigits(String(cleanPhone)).slice(0, 2);
      if (!/^[1-9][0-9]$/.test(cleanPhone)) {
        throw new Error('Informe um DDD brasileiro válido com 2 dígitos (ex: 11, 21, 85).');
      }
      dddCode = cleanPhone;
    } else {
      dddCode = null;
    }
    await exec(
      `UPDATE blacklist_entries
       SET scope = ?, target_scope_id = ?, entry_type = ?, phone_or_ddi = ?, ddd_code = ?, reason = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        updates.scope ?? cur.scope,
        updates.targetScopeId !== undefined ? updates.targetScopeId : cur.target_scope_id,
        nextType,
        cleanPhone,
        dddCode,
        updates.reason !== undefined ? updates.reason : cur.reason,
        id,
        tenantId,
      ]
    );
    return true;
  }

  public async removeEntry(tenantId: string, id: string): Promise<boolean> {
    const res = await exec(`DELETE FROM blacklist_entries WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
    return Number(res?.affectedRows || 0) > 0;
  }

  public async listEntries(tenantId: string): Promise<any[]> {
    const rows = await query<any>(
      `SELECT * FROM blacklist_entries WHERE tenant_id = ? ORDER BY created_at DESC`,
      [tenantId]
    );
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      scope: r.scope,
      targetScopeId: r.target_scope_id,
      entryType: r.entry_type,
      phoneOrDdi: r.phone_or_ddi,
      dddCode: r.ddd_code || (r.entry_type === 'DDD_BLOCK' ? String(r.phone_or_ddi || '').slice(0, 2) : null),
      lid: r.lid,
      reason: r.reason,
      addedBy: r.added_by,
      createdAt: r.created_at,
    }));
  }
}

export const blacklistService = new BlacklistService();
