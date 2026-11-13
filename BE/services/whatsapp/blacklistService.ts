import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';
import type { GroupConfig } from '../../types/index.js';
import { universalHashService } from '../security/universalHashService.js';
import { cleanJidDigits, jidResolver } from './jidResolver.js';

export interface BlacklistCheckResult {
  blocked: boolean;
  whitelisted: boolean;
  reason?: string;
  entryType?: 'PHONE' | 'DDI_BLOCK' | 'GROUP_INTL_BLOCK';
  resolvedPhone?: string | null;
}

class BlacklistService {
  public normalizeDigits(value: string): string {
    return (value || '').replace(/\D/g, '');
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

    const rows = await query<any>(
      `SELECT * FROM blacklist_entries WHERE tenant_id = ?`,
      [tenantId]
    );

    const matchingScope = (row: any) => {
      if (row.scope === 'GLOBAL') return groupConfig.enforceGlobalBlacklist!== false;
      if (row.scope === 'COMMUNITY') return Boolean(communityId && row.target_scope_id === communityId);
      if (row.scope === 'GROUP') return row.target_scope_id === groupJid;
      return false;
    };

    // 1. Checa Whitelist / Excecoes primeiro (sempre tem prioridade sobre bloqueios internacionais)
    for (const row of rows) {
      if (row.entry_type!== 'WHITELIST_EXCEPTION') continue;
      if (!matchingScope(row) && row.scope!== 'GLOBAL') continue;
      const whiteDigits = this.normalizeDigits(row.phone_or_ddi);
      if (
        (digits && whiteDigits && (digits === whiteDigits || digits.endsWith(whiteDigits) || whiteDigits.endsWith(digits))) ||
        (lid && row.lid && row.lid === lid)
      ) {
        return { blocked: false, whitelisted: true, resolvedPhone: identity.phoneNumber };
      }
    }

    // 2. Checa Blacklist direta por numero ou LID
    for (const row of rows) {
      if (row.entry_type!== 'PHONE') continue;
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

    // 3. Checa Bloqueio por DDI / Numeros Internacionais (quando numero real e conhecido)
    const realPhone = identity.phoneNumber || (memberJid.includes('@s.whatsapp.net') ? digits : null);
    if (realPhone && realPhone.length >= 10) {
      for (const row of rows) {
        if (row.entry_type!== 'DDI_BLOCK') continue;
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
    }

    // 4. Checa Base Universal compartilhada entre todos os usuarios (Numeros e DDIs)
    if (groupConfig.enforceGlobalBlacklist !== false) {
      const targetCheckDigits = realPhone || digits;
      const univ = await universalHashService.checkUniversalPhoneOrDdi(targetCheckDigits);
      if (univ.whitelisted) {
        return { blocked: false, whitelisted: true, resolvedPhone: targetCheckDigits };
      }
      if (univ.blocked) {
        return {
          blocked: true,
          whitelisted: false,
          entryType: 'PHONE',
          reason: univ.reason || 'Bloqueado pela Base Universal.',
          resolvedPhone: targetCheckDigits,
        };
      }
    }

    return { blocked: false, whitelisted: false, resolvedPhone: identity.phoneNumber };
  }

  public async addEntry(params: {
    tenantId: string;
    scope?: 'GLOBAL' | 'COMMUNITY' | 'GROUP';
    targetScopeId?: string | null;
    entryType: 'PHONE' | 'DDI_BLOCK' | 'WHITELIST_EXCEPTION';
    phoneOrDdi: string;
    lid?: string | null;
    reason?: string;
    addedBy?: string;
  }): Promise<{ id: string }> {
    const clean = this.normalizeDigits(params.phoneOrDdi);
    if (!clean &&!params.lid) {
      throw new Error('Informe um número de telefone ou código DDI válido.');
    }
    const id = uuidv4();
    await exec(
      `INSERT INTO blacklist_entries (
        id, tenant_id, scope, target_scope_id, entry_type, phone_or_ddi, lid, reason, added_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.scope || 'GLOBAL',
        params.targetScopeId || null,
        params.entryType,
        clean || params.phoneOrDdi,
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
      entryType?: 'PHONE' | 'DDI_BLOCK' | 'WHITELIST_EXCEPTION';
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
    const cleanPhone =
      updates.phoneOrDdi !== undefined ? this.normalizeDigits(updates.phoneOrDdi) || cur.phone_or_ddi : cur.phone_or_ddi;
    await exec(
      `UPDATE blacklist_entries
       SET scope = ?, target_scope_id = ?, entry_type = ?, phone_or_ddi = ?, reason = ?
       WHERE id = ? AND tenant_id = ?`,
      [
        updates.scope ?? cur.scope,
        updates.targetScopeId !== undefined ? updates.targetScopeId : cur.target_scope_id,
        updates.entryType ?? cur.entry_type,
        cleanPhone,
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
      lid: r.lid,
      reason: r.reason,
      addedBy: r.added_by,
      createdAt: r.created_at,
    }));
  }
}

export const blacklistService = new BlacklistService();
