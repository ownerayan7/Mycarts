import jsQR from 'jsqr';

export interface DecodedUpiQr {
  decoded: boolean;
  rawText: string;
  upiId: string;
  payeeName: string;
  merchantCode: string;
}

function parseUpiPayload(raw: string): DecodedUpiQr | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Standard UPI URI: upi://pay?pa=...&pn=...&mc=...
  if (/^upi:\/\//i.test(trimmed) || /pa=[^&\s]+/i.test(trimmed)) {
    const queryIndex = trimmed.indexOf('?');
    const queryStr = queryIndex >= 0 ? trimmed.slice(queryIndex + 1) : trimmed;
    const params = new URLSearchParams(queryStr);
    const upiId = (params.get('pa') || '').trim();
    const payeeName = (params.get('pn') || '').trim();
    const merchantCode = (params.get('mc') || '').trim();
    if (upiId) {
      return {
        decoded: true,
        rawText: trimmed,
        upiId,
        payeeName,
        merchantCode,
      };
    }
  }

  // Fallback if QR only contains plain VPA like name@okicici
  if (/^[a-zA-Z0-9.\-_]{2,}@[a-zA-Z0-9]{2,}$/.test(trimmed)) {
    return {
      decoded: true,
      rawText: trimmed,
      upiId: trimmed,
      payeeName: '',
      merchantCode: '',
    };
  }

  return null;
}

function scanCanvasRegion(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): DecodedUpiQr | null {
  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const code = jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (code?.data) {
      return parseUpiPayload(code.data);
    }
  } catch {
    // ignore canvas read errors
  }
  return null;
}

/**
 * Decodes a PhonePe / Google Pay / Paytm / BHIM QR scanner image in-browser
 * and extracts the UPI ID (pa), Payee Name (pn), and Merchant Code (mc).
 */
export async function decodeUpiQrFromFile(file: File): Promise<DecodedUpiQr | null> {
  if (typeof window === 'undefined' || !file) return null;
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    // Attempt 1: Full image scaled to reasonable max dimension
    const scales = [1, 800 / Math.max(img.width, img.height, 1), 450 / Math.max(img.width, img.height, 1)];
    for (const scale of scales) {
      const w = Math.max(64, Math.round(img.width * Math.min(scale, 1.5)));
      const h = Math.max(64, Math.round(img.height * Math.min(scale, 1.5)));
      canvas.width = w;
      canvas.height = h;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const parsed = scanCanvasRegion(ctx, w, h);
      if (parsed) return parsed;
    }

    // Attempt 2: Center crop (helpful for PhonePe / GPay full-screen QR screenshots)
    const cropSize = Math.round(Math.min(img.width, img.height) * 0.72);
    if (cropSize > 80) {
      const sx = Math.round((img.width - cropSize) / 2);
      const sy = Math.round((img.height - cropSize) / 2);
      canvas.width = 600;
      canvas.height = 600;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 600, 600);
      ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, 600, 600);
      const parsed = scanCanvasRegion(ctx, 600, 600);
      if (parsed) return parsed;
    }

    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
