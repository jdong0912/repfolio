import { check, newId } from './model.js';

export const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export async function verifyPhoto(blob) {
  check(blob.size > 0 && blob.size <= 10 * 1024 * 1024, '单张图片需在 10 MB 以内');
  const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const format = Object.keys(types).find((k) => types[k] === blob.type);
  const magic = String.fromCharCode(...bytes);
  check(
    (format === 'jpg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) ||
      (format === 'png' && magic.startsWith('\x89PNG\r\n\x1a\n')) ||
      (format === 'webp' && magic.startsWith('RIFF') && magic.slice(8) === 'WEBP'),
    '请选择 JPEG、PNG 或 WebP 图片'
  );
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    let width, height;
    try {
      await image.decode();
      width = image.naturalWidth;
      height = image.naturalHeight;
    } catch (e) {
      // A browser may reject detached Image decoding transiently under load.
      // A second, full decode is still mandatory before accepting the bytes.
      if (e?.name !== 'EncodingError' || typeof createImageBitmap !== 'function') throw e;
      const bitmap = await createImageBitmap(blob);
      try {
        width = bitmap.width;
        height = bitmap.height;
      } finally {
        bitmap.close();
      }
    }
    check(width > 0 && height > 0 && width * height <= 32000000);
  } catch {
    throw new Error('图片损坏或分辨率过高');
  } finally {
    URL.revokeObjectURL(url);
  }
  return format;
}

export async function photoSelection(file) {
  const ext = await verifyPhoto(file);
  return { key: 'media/' + newId() + '.' + ext, file };
}

export function photoURLs() {
  const urls = new Map();
  return {
    get(file) {
      if (!file) return '';
      if (!urls.has(file)) urls.set(file, URL.createObjectURL(file));
      return urls.get(file);
    },
    release() {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    },
  };
}
