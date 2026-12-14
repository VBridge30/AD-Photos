// Browser-side image resize: one JPEG at most 2400px on the long side (never upscaled) and a 600px thumbnail.
async function encode(bmp: ImageBitmap, max: number, quality: number) {
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); // transparent PNG/WebP/GIF areas become white instead of black
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, w, h);
  const blob: Blob = await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), 'image/jpeg', quality));
  c.width = c.height = 0;
  return { blob, w, h };
}

export async function resizeForUpload(file: File) {
  const isHeic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch {
    if (!isHeic) throw new Error(`this browser cannot open ${file.type || file.name.split('.').pop()} files; convert to JPEG first`);
    // Chrome and Firefox cannot decode HEIC: convert it in the browser (loaded only when needed).
    const { heicTo } = await import('heic-to');
    const jpg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.95 });
    bmp = await createImageBitmap(jpg, { imageOrientation: 'from-image' });
  }
  try {
    const full = await encode(bmp, 2400, 0.85);
    const thumb = await encode(bmp, 600, 0.8);
    return { full: full.blob, thumb: thumb.blob, width: full.w, height: full.h };
  } finally { bmp.close(); }
}
