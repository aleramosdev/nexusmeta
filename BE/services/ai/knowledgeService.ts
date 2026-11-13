import { v4 as uuidv4 } from 'uuid';
import { exec, query } from '../../../BD/connection.js';

export interface KnowledgeDoc {
  id: string;
  tenantId: string;
  groupJid: string | null;
  title: string;
  content: string;
  charCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const PT_STOPWORDS = new Set([
  'para', 'como', 'mais', 'muito', 'sobre', 'essa', 'esse', 'isso', 'aqui', 'voce',
  'voces', 'tambem', 'pelo', 'pela', 'com', 'que', 'dos', 'das', 'uma', 'uns', 'umas',
  'nao', 'sim', 'qual', 'quais', 'onde', 'quando', 'porque', 'por', 'entre', 'grupo',
]);

export function tokenizePtBr(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !PT_STOPWORDS.has(w));
}

export function scoreChunkRelevance(queryTokens: string[], chunkText: string, isGroupSpecific: boolean): number {
  const chunkTokens = tokenizePtBr(chunkText);
  if (!chunkTokens.length || !queryTokens.length) return isGroupSpecific ? 0.5 : 0.1;
  const freq = new Map<string, number>();
  for (const tok of chunkTokens) {
    freq.set(tok, (freq.get(tok) || 0) + 1);
  }
  let score = isGroupSpecific ? 1.5 : 0;
  for (const qt of queryTokens) {
    const exact = freq.get(qt) || 0;
    if (exact > 0) {
      score += Math.min(4, exact) * 2.2;
      continue;
    }
    for (const [ct, cnt] of freq.entries()) {
      if (ct.startsWith(qt) || qt.startsWith(ct)) {
        score += Math.min(2, cnt) * 1.1;
        break;
      }
    }
  }
  return score;
}

class KnowledgeService {
  public async listDocs(tenantId: string): Promise<KnowledgeDoc[]> {
    const rows = await query<any>(
      `SELECT * FROM ai_knowledge_docs WHERE tenant_id = ? ORDER BY updated_at DESC`,
      [tenantId]
    );
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenant_id,
      groupJid: r.group_jid || null,
      title: r.title,
      content: r.content,
      charCount: Number(r.char_count || 0),
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  public async createDoc(params: {
    tenantId: string;
    groupJid?: string | null;
    title: string;
    content: string;
    isActive?: boolean;
  }): Promise<KnowledgeDoc> {
    const id = uuidv4();
    const cleanTitle = params.title.trim().slice(0, 175) || 'Documento sem título';
    const cleanContent = params.content.trim();
    await exec(
      `INSERT INTO ai_knowledge_docs (id, tenant_id, group_jid, title, content, char_count, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        params.tenantId,
        params.groupJid ? params.groupJid.trim() : null,
        cleanTitle,
        cleanContent,
        cleanContent.length,
        params.isActive !== false,
      ]
    );
    const docs = await this.listDocs(params.tenantId);
    return docs.find((d) => d.id === id)!;
  }

  public async updateDoc(
    tenantId: string,
    id: string,
    patch: { title?: string; content?: string; groupJid?: string | null; isActive?: boolean }
  ): Promise<void> {
    const sets: string[] = [];
    const vals: any[] = [];
    if (patch.title !== undefined) {
      sets.push('title = ?');
      vals.push(patch.title.trim().slice(0, 175));
    }
    if (patch.content !== undefined) {
      const clean = patch.content.trim();
      sets.push('content = ?', 'char_count = ?');
      vals.push(clean, clean.length);
    }
    if (patch.groupJid !== undefined) {
      sets.push('group_jid = ?');
      vals.push(patch.groupJid ? patch.groupJid.trim() : null);
    }
    if (patch.isActive !== undefined) {
      sets.push('is_active = ?');
      vals.push(Boolean(patch.isActive));
    }
    if (!sets.length) return;
    vals.push(id, tenantId);
    await exec(`UPDATE ai_knowledge_docs SET ${sets.join(', ')} WHERE id = ? AND tenant_id = ?`, vals);
  }

  public async deleteDoc(tenantId: string, id: string): Promise<void> {
    await exec(`DELETE FROM ai_knowledge_docs WHERE id = ? AND tenant_id = ?`, [id, tenantId]);
  }

  public async retrieveRelevantContext(
    tenantId: string,
    groupJid: string | null,
    queryText: string,
    maxChars = 2200
  ): Promise<string> {
    const rows = await query<any>(
      `SELECT id, group_jid, title, content
       FROM ai_knowledge_docs
       WHERE tenant_id = ? AND is_active = TRUE AND (group_jid IS NULL OR group_jid = ?)`,
      [tenantId, groupJid || '']
    ).catch(() => []);

    if (!rows.length) return '';

    const qTokens = tokenizePtBr(queryText);
    const candidates: Array<{ title: string; chunk: string; score: number }> = [];

    for (const row of rows) {
      const isSpecific = Boolean(groupJid && row.group_jid === groupJid);
      const paragraphs = String(row.content || '')
        .split(/\n{2,}|(?<=[\.\!\?])\s+(?=[A-ZÁÉÍÓÚÀÂÊÔÃÕÇ])/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      // Agrupa em blocos de ~450 chars mantendo contexto inteiro
      let currentBlock = '';
      for (const p of paragraphs) {
        if ((currentBlock + '\n' + p).length > 520 && currentBlock) {
          candidates.push({
            title: row.title,
            chunk: currentBlock,
            score: scoreChunkRelevance(qTokens, `${row.title} ${currentBlock}`, isSpecific),
          });
          currentBlock = p;
        } else {
          currentBlock = currentBlock ? `${currentBlock}\n${p}` : p;
        }
      }
      if (currentBlock) {
        candidates.push({
          title: row.title,
          chunk: currentBlock,
          score: scoreChunkRelevance(qTokens, `${row.title} ${currentBlock}`, isSpecific),
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const selected: string[] = [];
    let totalLen = 0;
    for (const item of candidates) {
      const formatted = `[Fonte: ${item.title}]\n${item.chunk}`;
      if (totalLen + formatted.length > maxChars) continue;
      selected.push(formatted);
      totalLen += formatted.length;
      if (selected.length >= 4) break;
    }
    return selected.join('\n\n');
  }
}

export const knowledgeService = new KnowledgeService();
