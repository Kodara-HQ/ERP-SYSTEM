import sharp from 'sharp';

/**
 * Smaller copies of website photos. Originals are kept as uploaded; a visitor's browser asks for the width
 * it needs (?w=640) and gets a WebP at that size, usually a tenth of the original's bytes.
 * Results are kept in memory so each size is only made once per API restart.
 */
export const variantWidths = [320, 640, 960, 1280, 1920] as const;

const resizable = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_CACHE_BYTES = 64 * 1024 * 1024;
const cache = new Map<string, { content: Buffer; contentType: string }>();
let cachedBytes = 0;

/** The allowed width closest above the requested one, or null to send the original. */
export function pickWidth(requested: unknown): number | null {
  const width = Number(requested);
  if (!Number.isFinite(width) || width <= 0) return null;
  return variantWidths.find((allowed) => allowed >= width) ?? variantWidths[variantWidths.length - 1];
}

export async function imageVariant(
  key: string,
  original: { content: Buffer; contentType: string },
  width: number,
  acceptsWebp: boolean,
): Promise<{ content: Buffer; contentType: string }> {
  if (!resizable.has(original.contentType)) return original;
  const format = acceptsWebp ? 'webp' : 'jpeg';
  const cacheKey = `${key}:${width}:${format}`;
  const hit = cache.get(cacheKey);
  if (hit) {
    cache.delete(cacheKey);
    cache.set(cacheKey, hit);
    return hit;
  }
  const pipeline = sharp(original.content, { failOn: 'error' }).rotate().resize({ width, withoutEnlargement: true });
  const content = format === 'webp'
    ? await pipeline.webp({ quality: 72, effort: 4 }).toBuffer()
    : await pipeline.jpeg({ quality: 76, mozjpeg: true }).toBuffer();
  // Never send something bigger than the original.
  const result = content.length < original.content.length ? { content, contentType: `image/${format}` } : original;
  cache.set(cacheKey, result);
  cachedBytes += result.content.length;
  for (const [oldKey, entry] of cache) {
    if (cachedBytes <= MAX_CACHE_BYTES) break;
    cache.delete(oldKey);
    cachedBytes -= entry.content.length;
  }
  return result;
}
