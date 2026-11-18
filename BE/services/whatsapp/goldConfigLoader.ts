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

export function getEmojiGoldPool(): string[] {
  if (cachedEmojisPool) return cachedEmojisPool;
  try {
    const p = path.resolve(process.cwd(), 'BE/data/modules/emojis.json');
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
      if (Array.isArray(parsed)) {
        cachedEmojisPool = parsed.map(String).filter(Boolean);
      } else if (parsed && typeof parsed === 'object') {
        const collected: string[] = [];
        for (const v of Object.values(parsed)) {
          if (Array.isArray(v)) collected.push(...v.map(String).filter(Boolean));
        }
        if (collected.length) cachedEmojisPool = collected;
      }
    }
  } catch {}
  if (!cachedEmojisPool?.length) {
    cachedEmojisPool = ['🪙', '💎', '🏆', '⚡', '🔥', '👑', '🎯', '🚀', '🍀', '💰', '🐉', '🌟'];
  }
  return cachedEmojisPool;
}
