import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';

export interface AuthTokenPayload {
  sub: string; // user id
  role: 'user' | 'admin' | 'rider';
  /** Fingerprint of the account's password hash at sign-in time */
  pv: string;
}

/** See AuthTokenPayload.pv */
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

/** Issues a session token for this user from what's in the database right now */
export async function issueSessionToken(userId: string): Promise<string> {
  const result = await pool.query(`SELECT role, password_hash FROM users WHERE id = $1`, [userId]);
  const row = result.rows[0];
  if (!row) throw new Error('Cannot issue a session for a missing user.');
  return signToken({ sub: String(userId), role: row.role, pv: passwordFingerprint(row.password_hash) });
}

// A real session token never carries a `purpose` claim
export function verifyToken(token: string): AuthTokenPayload {
  const payload = jwt.verify(token, getSecret()) as AuthTokenPayload & { purpose?: string };
  if (payload.purpose) {
    throw new Error('This token cannot be used for authentication.');
  }
  return payload;
}

// Issued after a correct email+password when the account has 2FA enabled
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

// Issued once a customer proves control of the email on their order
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

// Emailed to an account's address to prove the person signed in actually owns that inbox before past guest orders placed under it are attached to the account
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
