import jsQR from 'jsqr';
import sharp from 'sharp';

/**
 * Decodifica QR Codes escondidos dentro de imagens ou figurinhas WebP sem gastar tokens de IA.
 */
export async function scanBufferForQrCode(buffer: Buffer): Promise<string | null> {
  if (!buffer || buffer.length < 32 || buffer.length > 5 * 1024 * 1024) return null;
  try {
    const { data, info } = await sharp(buffer)
      .ensureAlpha()
      .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (!info.width || !info.height) return null;
    const clamped = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
    const decodeFn: any = (jsQR as any)?.default || jsQR;
    const decoded = decodeFn(clamped, info.width, info.height, { inversionAttempts: 'attemptBoth' });
    return decoded?.data ? decoded.data.trim() : null;
  } catch {
    return null;
  }
}
