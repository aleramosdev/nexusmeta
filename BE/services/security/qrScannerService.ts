import jsQR from 'jsqr';
import sharp from 'sharp';

type JsQrCallable = (
  data: Uint8ClampedArray,
  width: number,
  height: number,
  providedOptions?: { inversionAttempts?: 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst' }
) => { data?: string } | null;

const resolveJsQr = (): JsQrCallable => ((jsQR as any)?.default ?? jsQR) as JsQrCallable;
const resolveSharp = (): typeof sharp => ((sharp as any)?.default ?? sharp) as typeof sharp;

function runJsQrOnRawRgba(data: Buffer, width: number, height: number): string | null {
  if (!data.length || width < 16 || height < 16) return null;
  const expected = width * height * 4;
  if (data.length < expected) return null;

  const jsQrFn = resolveJsQr();
  const clamped = new Uint8ClampedArray(data.buffer, data.byteOffset, expected);
  const decoded = jsQrFn(clamped, width, height, { inversionAttempts: 'attemptBoth' });
  const payload = decoded?.data ? String(decoded.data).trim() : '';
  return payload || null;
}

/**
 * Varredura QR offline em 3 passadas rápidas (0 tokens de IA):
 * 1) Imagem normalizada até 800px RGBA;
 * 2) Binarização de alto contraste (threshold 128) para QRs em fundo escuro/ruidoso;
 * 3) Crop central 72% com upscale e sharpen para códigos pequenos/borrados.
 */
export async function scanBufferForQrCode(buffer: Buffer): Promise<string | null> {
  if (!buffer || buffer.length < 32) return null;

  try {
    const sharpFn = resolveSharp();

    // Passada 1: Decodifica 1x (pega frame 0 caso seja WebP/GIF animado), auto-rotaciona e reduz a 800px
    const pass1 = await sharpFn(buffer, { failOn: 'none', pages: 1, page: 0 })
      .rotate()
      .resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height } = pass1.info;
    const hit1 = runJsQrOnRawRgba(pass1.data, width, height);
    if (hit1) return hit1;

    const rawSpec = { raw: { width, height, channels: 4 as const } };

    // Passada 2: Alto contraste binarizado reaproveitando os pixels ja decodificados
    const pass2 = await sharpFn(pass1.data, rawSpec)
      .grayscale()
      .threshold(128)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const hit2 = runJsQrOnRawRgba(pass2.data, pass2.info.width, pass2.info.height);
    if (hit2) return hit2;

    // Passada 3: Crop central 72% para QR codes embutidos em cards/flyers
    if (width >= 120 && height >= 120) {
      const cropW = Math.max(48, Math.floor(width * 0.72));
      const cropH = Math.max(48, Math.floor(height * 0.72));
      const left = Math.max(0, Math.floor((width - cropW) / 2));
      const top = Math.max(0, Math.floor((height - cropH) / 2));

      const pass3 = await sharpFn(pass1.data, rawSpec)
        .extract({ left, top, width: cropW, height: cropH })
        .resize({ width: 720, height: 720, fit: 'inside' })
        .normalise()
        .sharpen()
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      const hit3 = runJsQrOnRawRgba(pass3.data, pass3.info.width, pass3.info.height);
      if (hit3) return hit3;
    }

    return null;
  } catch {
    return null;
  }
}
