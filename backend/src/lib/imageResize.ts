import path from 'node:path';
import fs from 'node:fs/promises';
import type { Request, Response, NextFunction } from 'express';
import sharp from 'sharp';
import { UPLOADS_DIR } from './uploads.js';

const CACHE_DIR = path.join(UPLOADS_DIR, '.resized');

// Snap any requested width to one of these so the cache can't be flooded with one-off sizes -
// covers everything from a grid thumbnail up to the full-size product gallery image.
const ALLOWED_WIDTHS = [160, 320, 384, 480, 640, 960, 1200];

let cacheDirReady: Promise<void> | null = null;
function ensureCacheDir() {
  cacheDirReady ??= fs.mkdir(CACHE_DIR, { recursive: true }).then(() => undefined);
  return cacheDirReady;
}

function snapWidth(requested: number): number {
  for (const w of ALLOWED_WIDTHS) {
    if (requested <= w) return w;
  }
  return ALLOWED_WIDTHS[ALLOWED_WIDTHS.length - 1];
}

/**
 * Serves resized WebP variants of uploaded images on demand (e.g. /uploads/foo.webp?w=320), so a
 * 188px product-card thumbnail doesn't download the same fixed 1200x1200 file as the full detail
 * view. Variants are generated once per (source, width) pair and cached to disk; falls through to
 * the following express.static handler whenever no variant applies, so the original is still
 * served as-is.
 */
export async function imageResizeMiddleware(req: Request, res: Response, next: NextFunction) {
  const requestedWidth = Number(req.query.w);
  if (!Number.isFinite(requestedWidth) || requestedWidth <= 0) {
    next();
    return;
  }

  const filename = path.basename(req.path);
  const sourcePath = path.join(UPLOADS_DIR, filename);
  // Guard against path traversal collapsing outside the uploads directory
  if (path.dirname(sourcePath) !== UPLOADS_DIR) {
    next();
    return;
  }

  const extension = path.extname(filename).toLowerCase();
  // Animated GIFs and already-small/vector formats don't benefit here, and resizing a multi-frame
  // GIF with sharp's default settings would collapse it to a single frame - leave those alone.
  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) {
    next();
    return;
  }

  const width = snapWidth(requestedWidth);
  const basename = path.basename(filename, extension);
  const cachePath = path.join(CACHE_DIR, `${basename}-w${width}.webp`);

  try {
    await fs.access(sourcePath);
  } catch {
    next(); // no such source file - let the static handler produce its normal 404
    return;
  }

  try {
    await fs.access(cachePath);
  } catch {
    await ensureCacheDir();
    try {
      await sharp(sourcePath)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(cachePath);
    } catch {
      next(); // source unreadable by sharp - fall back to serving the original
      return;
    }
  }

  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.type('webp');
  res.sendFile(cachePath);
}
