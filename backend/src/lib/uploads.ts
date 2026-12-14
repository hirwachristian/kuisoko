import path from 'node:path';
import fs from 'node:fs/promises';

export const UPLOADS_DIR = path.join(import.meta.dirname, '..', '..', 'uploads');

export async function ensureUploadsDir() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

/** Deletes a previously uploaded file given its public URL (e.g. http://host/uploads/xyz.jpg). Ignores URLs we didn't serve, and missing files. */
export async function deleteUploadedFile(url: string | null | undefined) {
  if (!url) return;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return; // not a URL we recognize
  }
  if (!pathname.startsWith('/uploads/')) return;

  const filename = path.basename(pathname);
  const filePath = path.join(UPLOADS_DIR, filename);
  // Guard against path traversal collapsing outside the uploads directory
  if (path.dirname(filePath) !== UPLOADS_DIR) return;

  try {
    await fs.unlink(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
}

/** True for a URL this server handed out from POST /api/uploads: http(s) and pointing at one file
 * directly under /uploads/. Used where customers attach a link that other people will open
 * (chat attachments, profile photos), so those fields can't carry phishing links or scripts. */
export function isOwnUploadUrl(value: string, expectedHost?: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.username || url.password) return false;
  // POST /api/uploads builds the URL from the request's Host, so a genuine one names this server.
  if (expectedHost && url.host !== expectedHost) return false;
  return /^\/uploads\/[A-Za-z0-9._-]+$/.test(url.pathname);
}

/** True for a plain http(s) URL (no javascript:, data:, etc.). */
export function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}
