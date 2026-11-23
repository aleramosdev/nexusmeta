import fs from 'node:fs';
import path from 'node:path';

let cachedGoldConfig: any | null = null;
let cachedEmojisPool: string[] | null = null;

export function getGoldConfigs(): any {
  if (cachedGoldConfig) return cachedGoldConfig;
  try {
    const p = path.resolve(process.cwd(), 'BE/data/modules/goldconfigs.json');
    if (fs.existsSync(p)) {
      cachedGoldConfig = JSON.parse(fs.readFileSync(p, 'utf-8'));
      return cachedGoldConfig;
    }
  } catch {}
  cachedGoldConfig = {};
  return cachedGoldConfig;
}

const FALLBACK_EMOJI_POOL = ['🪙', '💎', '🏆', '⚡', '🔥', '👑', '🎯', '🚀', '🍀', '💰', '🐉', '🌟'];

export function isValidGoldEmoji(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 24) return false;
  if (trimmed.includes('[object') || trimmed.includes('undefined') || trimmed.includes('null')) return false;
  if (/^[a-zA-Z0-9_\s\-.,:;!?(){}\[\]"'\\\/]+$/.test(trimmed)) return false;
  return /\p{Extended_Pictographic}/u.test(trimmed);
}

function collectValidEmojis(node: unknown, out: Set<string>): void {
  if (typeof node === 'string') {
    const trimmed = node.trim();
    if (isValidGoldEmoji(trimmed)) out.add(trimmed);
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectValidEmojis(item, out);
    }
    return;
  }
  if (node && typeof node === 'object') {
    for (const val of Object.values(node as Record<string, unknown>)) {
      collectValidEmojis(val, out);
    }
  }
}

export function resetGoldConfigCache(): void {
  cachedGoldConfig = null;
  cachedEmojisPool = null;
}

export function getEmojiGoldPool(): string[] {
  if (cachedEmojisPool) return cachedEmojisPool;
  try {
    const p = path.resolve(process.cwd(), 'BE/data/modules/emojis.json');
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
      const collected = new Set<string>();
      collectValidEmojis(parsed, collected);
      if (collected.size > 0) {
        cachedEmojisPool = Array.from(collected);
      }
    }
  } catch {}
  if (!cachedEmojisPool?.length) {
    cachedEmojisPool = [...FALLBACK_EMOJI_POOL];
  }
  return cachedEmojisPool;
}
