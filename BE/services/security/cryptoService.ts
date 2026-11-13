import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const PREFIX = 'enc:v1:';

function getDerivedKey(): Buffer {
  return crypto.scryptSync(env.encryptionSecret, 'nexuswa_crypto_salt_v1', 32);
}

class CryptoService {
  public encrypt(plaintext: string | null | undefined): string | null {
    const val = String(plaintext || '').trim();
    if (!val) return null;
    if (val.startsWith(PREFIX)) return val;

    const key = getDerivedKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  public decrypt(stored: string | null | undefined): string {
    const val = String(stored || '').trim();
    if (!val) return '';
    if (!val.startsWith(PREFIX)) {
      // Compatibilidade retroativa com chaves legadas antes da criptografia
      return val;
    }
    try {
      const parts = val.slice(PREFIX.length).split(':');
      if (parts.length !== 3) return '';
      const [ivB64, tagB64, dataB64] = parts;
      const key = getDerivedKey();
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
      decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
      const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      return '';
    }
  }

  public sha256(value: string | Buffer): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  public hmacSha256(secret: string, payload: string): string {
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }

  public timingSafeEqualHex(a: string, b: string): boolean {
    try {
      const bufA = Buffer.from(a, 'utf8');
      const bufB = Buffer.from(b, 'utf8');
      if (bufA.length !== bufB.length) return false;
      return crypto.timingSafeEqual(bufA, bufB);
    } catch {
      return false;
    }
  }

  public maskKey(raw: string): string {
    const clean = (raw || '').trim();
    if (!clean) return '';
    if (clean.length <= 10) return `${clean.slice(0, 2)}****`;
    return `${clean.slice(0, 6)}...${clean.slice(-4)}`;
  }

  public generateToken(prefix = 'nxw', bytes = 24): string {
    return `${prefix}_${crypto.randomBytes(bytes).toString('hex')}`;
  }
}

export const cryptoService = new CryptoService();
