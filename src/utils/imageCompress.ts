/**
 * Client-side image & small-video encoder for permanent Cloud Firestore storage.
 * Compresses images to crisp WebP/JPEG data URLs safely under Firestore's 1MB document limit
 * so uploaded banners, QR codes, products, and offers never disappear on server restarts.
 */
export async function compressMediaForCloud(
  file: File,
  options: { maxDim?: number; maxChars?: number; preserveCrisp?: boolean } = {}
): Promise<{ dataUrl: string; mediaType: 'image' | 'video' }> {
  const maxDim = options.maxDim ?? 960;
  const maxChars = options.maxChars ?? 360000;
  const isVideo =
    file.type.startsWith('video/') ||
    /\.(mp4|webm|mov|m4v|3gp|mkv)$/i.test(file.name);

  if (isVideo) {
    if (file.size > 340 * 1024) {
      throw new Error(
        'Short video must be under 340 KB for permanent cloud storage, or paste an HTTPS video URL.'
      );
    }
    const dataUrl = await readAsDataUrl(file);
    return { dataUrl, mediaType: 'video' };
  }

  const rawDataUrl = await readAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  let width = img.naturalWidth || img.width || maxDim;
  let height = img.naturalHeight || img.height || maxDim;

  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.max(1, Math.round(width * ratio));
    height = Math.max(1, Math.round(height * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawDataUrl.slice(0, maxChars), mediaType: 'image' };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const mime = options.preserveCrisp ? 'image/png' : 'image/jpeg';
  if (options.preserveCrisp) {
    const pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length <= maxChars) {
      return { dataUrl: pngUrl, mediaType: 'image' };
    }
  }

  let quality = 0.86;
  let result = canvas.toDataURL(mime === 'image/png' ? 'image/jpeg' : mime, quality);
  while (result.length > maxChars && quality > 0.4) {
    quality -= 0.1;
    result = canvas.toDataURL('image/jpeg', quality);
  }

  if (result.length > maxChars) {
    const scale = 0.65;
    canvas.width = Math.max(120, Math.round(width * scale));
    canvas.height = Math.max(120, Math.round(height * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    result = canvas.toDataURL('image/jpeg', 0.72);
  }

  return { dataUrl: result, mediaType: 'image' };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = src;
  });
}
