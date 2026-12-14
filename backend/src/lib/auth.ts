import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';

export interface AuthTokenPayload {
  sub: string; // user id
  role: 'user' | 'admin' | 'rider';
  /** Fingerprint of the account's password hash at sign-in time. Changing or resetting the
   * password changes the hash, so every session issued before that stops matching and is
   * rejected by the auth middleware - that's how "sign out everywhere" happens without a
   * session table. Not secret and not reversible (a truncated SHA-256 of a bcrypt hash). */
  pv: string;
}

/** See AuthTokenPayload.pv. Google-only accounts have no password hash - they share a fixed
 * fingerprint until a password is set, which then invalidates their earlier sessions too. */
export function passwordFingerprint(passwordHash: string | null | undefined): string {
  return crypto.createHash('sha256').update(passwordHash ?? 'no-password').digest('hex').slice(0, 16);
}

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET environment variable is required');
  return secret;
}

export function signToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, getSecret(), { expiresIn: '7d' });
}

/** Issues a session token for this user from what's in the database right now (role and the
 * current password fingerprint) - never from anything the caller passes in. */
export async function issueSessionToken(userId: string): Promise<string> {
  const result = await pool.query(`SELECT role, password_hash FROM users WHERE id = $1`, [userId]);
  const row = result.rows[0];
  if (!row) throw new Error('Cannot issue a session for a missing user.');
  return signToken({ sub: String(userId), role: row.role, pv: passwordFingerprint(row.password_hash) });
}

// A real session token never carries a `purpose` claim - reject anything that does, so a
// short-lived 2FA-pending token (signed with the same secret, see below) can never be replayed
// as a normal Bearer token against an authenticated route while its 2FA step is still outstanding.
export function verifyToken(token: string): AuthTokenPayload {
  const payload = jwt.verify(token, getSecret()) as AuthTokenPayload & { purpose?: string };
  if (payload.purpose) {
    throw new Error('This token cannot be used for authentication.');
  }
  return payload;
}

// Issued after a correct email+password when the account has 2FA enabled - proves "you passed
// step one" without granting any actual access. Deliberately short-lived and narrow: it carries
// no role, can't be used with `authenticate` (verifyToken rejects any `purpose` claim above), and
// is only ever accepted by the /auth/2fa/* routes below, which re-derive the real session token
// only after the emailed code is also verified.
export function signTwoFactorPendingToken(userId: string): string {
  return jwt.sign({ sub: userId, purpose: '2fa-pending' }, getSecret(), { expiresIn: '10m' });
}

export function verifyTwoFactorPendingToken(token: string): string {
  const payload = jwt.verify(token, getSecret()) as { sub: string; purpose?: string };
  if (payload.purpose !== '2fa-pending') {
    throw new Error('Invalid token.');
  }
  return payload.sub;
}

// Issued once a customer proves control of the email on their order (via checkout_verification_codes)
// - required before a WhatsApp-method order can be placed, see routes/orders.ts. Same shape as the
// 2FA-pending token: short-lived, carries only what it's for, and is never valid as a session token.
export function signCheckoutVerificationToken(email: string): string {
  return jwt.sign({ email: email.toLowerCase(), purpose: 'checkout-verified' }, getSecret(), { expiresIn: '30m' });
}

export function verifyCheckoutVerificationToken(token: string): string {
  const payload = jwt.verify(token, getSecret()) as { email: string; purpose?: string };
  if (payload.purpose !== 'checkout-verified') {
    throw new Error('Invalid token.');
  }
  return payload.email;
}

// Emailed to an account's address to prove the person signed in actually owns that inbox before
// past guest orders placed under it are attached to the account (anyone can sign up with any
// email, so "the emails match" alone would let a stranger read someone else's orders). Bound to
// both the account and the address: if the account's email changes before the link is opened,
// the link stops working.
export function signGuestOrderLinkToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email: email.toLowerCase(), purpose: 'link-guest-orders' }, getSecret(), { expiresIn: '24h' });
}

export function verifyGuestOrderLinkToken(token: string): { userId: string; email: string } {
  const payload = jwt.verify(token, getSecret()) as { sub: string; email?: string; purpose?: string };
  if (payload.purpose !== 'link-guest-orders' || !payload.email) {
    throw new Error('Invalid token.');
  }
  return { userId: payload.sub, email: payload.email };
}
