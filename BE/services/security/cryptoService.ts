import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { secretsManager } from '../../config/secretsManager.js';

const PREFIX = 'enc:v1:';
const PREFIX_V2 = 'enc:v2:';

// Cache em memória da chave derivada para evitar derivação repetitiva sob alta carga
const derivedKeyCache = new Map<string, Buffer>();

function getDerivedKey(version: 'v1' | 'v2' = 'v2'): Buffer {
  const cacheKey = `${version}:${crypto.createHash('sha256').update(env.encryptionSecret).digest('hex')}`;
  const cached = derivedKeyCache.get(cacheKey);
  if (cached) return cached;

  const derived =
    version === 'v2'
      ? secretsManager.deriveKeyV2('master')
      : crypto.scryptSync(env.encryptionSecret, 'nexuswa_crypto_salt_v1', 32);
  if (derivedKeyCache.size > 16) derivedKeyCache.clear();
  derivedKeyCache.set(cacheKey, derived);
  return derived;
}

class CryptoService {
  public encrypt(plaintext: string | null | undefined): string | null {
    const val = String(plaintext || '').trim();
    if (!val) return null;
    if (val.startsWith(PREFIX_V2)) return val;
    if (val.startsWith(PREFIX)) {
      const dec = this.decrypt(val);
      if (dec) return this.encrypt(dec);
      return val;
    }

    const key = getDerivedKey('v2');
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(val, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX_V2}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
  }

  public rotateCiphertextToV2(stored: string | null | undefined): string | null {
    const val = String(stored || '').trim();
    if (!val) return null;
    if (val.startsWith(PREFIX_V2)) return val;
    const plain = this.decrypt(val);
    return plain ? this.encrypt(plain) : null;
  }

  public decrypt(stored: string | null | undefined): string {
    const val = String(stored || '').trim();
    if (!val) return '';
    const isV1 = val.startsWith(PREFIX);
    const isV2 = val.startsWith(PREFIX_V2);
    if (!isV1 && !isV2) {
      // Compatibilidade retroativa com chaves legadas antes da criptografia
      return val;
    }
    try {
      const sliceLen = isV2 ? PREFIX_V2.length : PREFIX.length;
      const parts = val.slice(sliceLen).split(':');
      if (parts.length !== 3) return '';
      const [ivB64, tagB64, dataB64] = parts;
      const key = getDerivedKey(isV2 ? 'v2' : 'v1');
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

  public randomBase64Url(bytes = 32): string {
    return crypto.randomBytes(bytes).toString('base64url');
  }

  public computePkceS256(codeVerifier: string): string {
    return crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  }

  public generatePkcePair(): { codeVerifier: string; codeChallenge: string; method: 'S256' } {
    const codeVerifier = this.randomBase64Url(48);
    const codeChallenge = this.computePkceS256(codeVerifier);
    return { codeVerifier, codeChallenge, method: 'S256' };
  }
}

export const cryptoService = new CryptoService();
