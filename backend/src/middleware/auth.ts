import type { RequestHandler } from 'express';
import { verifyToken, passwordFingerprint } from '../lib/auth.js';
import { pool } from '../db.js';

declare global {
  namespace Express {
    interface Request {
      authUser?: { id: string; role: 'user' | 'admin' | 'rider' };
    }
  }
}

function extractToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader?.startsWith('Bearer ')) return null;
  return authorizationHeader.slice(7);
}

// Throttle window for the presence update below
const PRESENCE_UPDATE_THROTTLE_INTERVAL = '60 seconds';

/** Fire-and-forget: marks an admin as recently active */
function markAdminActive(userId: string): void {
  pool.query(
    `UPDATE users SET last_active_at = now()
     WHERE id = $1 AND (last_active_at IS NULL OR last_active_at < now() - interval '${PRESENCE_UPDATE_THROTTLE_INTERVAL}')`,
    [userId]
  ).catch((err) => console.error('Could not update admin presence:', err));
}

/** Checks a token against the account as it is right now */
async function resolveSession(token: string): Promise<Express.Request['authUser'] | null> {
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return null;
  }
  // Tokens from before fingerprints existed carry no `pv`
  if (!payload.pv) return null;
  const result = await pool.query(`SELECT role, is_active AS "isActive", password_hash FROM users WHERE id = $1`, [payload.sub]);
  const row = result.rows[0];
  if (!row || row.isActive === false) return null;
  if (passwordFingerprint(row.password_hash) !== payload.pv) return null;
  return { id: payload.sub, role: row.role };
}

/** Requires a valid, still-current session; rejects the request otherwise */
export const authenticate: RequestHandler = async (req, res, next) => {
  const token = extractToken(req.headers.authorization);
  if (!token) return res.status(401).json({ error: 'Authentication required.' });
  try {
    const session = await resolveSession(token);
    if (!session) return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    req.authUser = session;
    if (session.role === 'admin') markAdminActive(session.id);
    next();
  } catch (err) {
    next(err);
  }
};

/** Attaches the user if a valid session is present, but never rejects */
export const optionalAuthenticate: RequestHandler = async (req, _res, next) => {
  const token = extractToken(req.headers.authorization);
  if (token) {
    try {
      const session = await resolveSession(token);
      if (session) req.authUser = session;
    } catch (err) {
      return next(err);
    }
  }
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) => {
  if (req.authUser?.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
};

export const requireRider: RequestHandler = (req, res, next) => {
  if (req.authUser?.role !== 'rider') {
    return res.status(403).json({ error: 'Rider access required.' });
  }
  next();
};

/** Blocks admin/rider accounts from customer-only actions */
export const requireCustomer: RequestHandler = (req, res, next) => {
  if (req.authUser && req.authUser.role !== 'user') {
    return res.status(403).json({ error: 'This action is only available to customer accounts.' });
  }
  next();
};
