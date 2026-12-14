import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { pool, withTransaction } from '../db.js';
import { linkGuestOrders, offerGuestOrderLink } from '../lib/guestOrders.js';
import { issueSessionToken, signTwoFactorPendingToken, verifyTwoFactorPendingToken } from '../lib/auth.js';
import { authenticate } from '../middleware/auth.js';
import { loginLimiter, loginAccountLimiter, twoFactorAccountLimiter, signupLimiter, forgotPasswordLimiter, forgotPasswordLookupLimiter, twoFactorVerifyLimiter, twoFactorCodeLimiter, usernameCheckLimiter, googleAuthLimiter } from '../middleware/rateLimit.js';
import { HttpError } from '../lib/httpError.js';
import { assertEmailAccountCapacity } from '../lib/accountLimits.js';
import { getAppUrl } from '../lib/appUrl.js';
import { generateUserId, isUserIdCollision } from '../lib/userId.js';
import { sendWelcomeEmail, sendPasswordResetEmail, sendTwoFactorCodeEmail } from '../lib/brevo.js';

const router = Router();

// Leave GOOGLE_CLIENT_ID unset to disable "Sign in with Google" entirely
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

const USER_COLUMNS = `id, name, username, email, phone_number AS "phoneNumber", address, role, profile_image AS "profileImage", is_active AS "isActive", two_factor_enabled AS "twoFactorEnabled", created_at AS "registrationDate", balance`;

// Public-facing handle
const usernameSchema = z.string().trim().toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(20, 'Username must be at most 20 characters')
  .regex(/^[a-z0-9_]+$/, 'Username can only contain lowercase letters, numbers, and underscores');

/** Partially hides an email for the forgot-password "we'll send it to j***e@g****.com" preview */
function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  const domainParts = domain.split('.');
  const maskedLocal = local.length <= 2 ? `${local[0]}*` : `${local.slice(0, 2)}${'*'.repeat(local.length - 2)}`;
  const firstLabel = domainParts[0];
  const maskedFirstLabel = firstLabel.length <= 1 ? '*' : `${firstLabel[0]}${'*'.repeat(firstLabel.length - 1)}`;
  return `${maskedLocal}@${maskedFirstLabel}.${domainParts.slice(1).join('.')}`;
}

/** Generates a 6-digit numeric code, stores its SHA-256 hash with a 10-minute expiry, and emails the raw code */
async function issueTwoFactorCode(userId: string, email: string, name: string): Promise<void> {
  const code = crypto.randomInt(100000, 1000000).toString();
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  await pool.query(
    `INSERT INTO two_factor_codes (user_id, code_hash, expires_at) VALUES ($1, $2, now() + interval '10 minutes')`,
    [userId, codeHash]
  );
  sendTwoFactorCodeEmail(email, name, code); // fire-and-forget, same pattern as the other auth emails
}

/** Instagram-style "taken? here are some free ones" suggestions */
function generateUsernameSuggestions(base: string): string[] {
  const year = new Date().getFullYear();
  const randomDigits = () => crypto.randomInt(10, 1000).toString();
  const candidates = [
    `${base}${randomDigits()}`,
    `${base}_${randomDigits()}`,
    `the_${base}`,
    `real_${base}`,
    `${base}_official`,
    `${base}${year}`,
    `its_${base}`,
    `${base}${randomDigits()}`,
  ];
  return [...new Set(candidates)];
}

router.get('/check-username', usernameCheckLimiter, async (req, res, next) => {
  const parsed = usernameSchema.safeParse(req.query.username);
  if (!parsed.success) {
    return res.status(400).json({ available: false, error: parsed.error.issues[0].message });
  }
  const username = parsed.data;

  try {
    const existing = await pool.query(`SELECT 1 FROM users WHERE username = $1`, [username]);
    if (existing.rowCount === 0) {
      return res.json({ available: true });
    }

    const candidates = generateUsernameSuggestions(username);
    const taken = await pool.query(`SELECT username FROM users WHERE username = ANY($1)`, [candidates]);
    const takenSet = new Set(taken.rows.map((r) => r.username));
    const suggestions = candidates.filter((c) => !takenSet.has(c)).slice(0, 4);
    return res.json({ available: false, error: 'This username already exists.', suggestions });
  } catch (err) {
    return next(err);
  }
});

const signupSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required'),
  username: usernameSchema,
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  phoneNumber: z.string().trim().optional(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

router.post('/signup', signupLimiter, async (req, res, next) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { fullName, username, email, phoneNumber, password } = parsed.data;

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    let user;
    for (let attempt = 0; ; attempt++) {
      try {
        user = await withTransaction(async (client) => {
          await assertEmailAccountCapacity(client, email);
          const result = await client.query(
            `INSERT INTO users (id, name, username, email, phone_number, password_hash, role)
             VALUES ($1, $2, $3, $4, $5, $6, 'user')
             RETURNING ${USER_COLUMNS}`,
            [generateUserId(), fullName, username, email, phoneNumber ?? null, passwordHash]
          );
          return result.rows[0];
        });
        break;
      } catch (err) {
        if (isUserIdCollision(err) && attempt < 4) continue; // vanishingly rare
        throw err;
      }
    }
    const token = await issueSessionToken(user.id);
    // The address hasn't been proven yet
    void offerGuestOrderLink(user);
    sendWelcomeEmail(user.email, user.name); // fire-and-forget - signup shouldn't fail if the email does
    return res.status(201).json({ user, token });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err && typeof err === 'object' && 'code' in err && err.code === '23505') {
      const suggestions = generateUsernameSuggestions(username);
      const taken = await pool.query(`SELECT username FROM users WHERE username = ANY($1)`, [suggestions]);
      const takenSet = new Set(taken.rows.map((r) => r.username));
      return res.status(409).json({
        error: 'This username already exists.',
        suggestions: suggestions.filter((s) => !takenSet.has(s)).slice(0, 4),
      });
    }
    return next(err);
  }
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
});

router.post('/login', loginLimiter, loginAccountLimiter, async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const { password } = parsed.data;
  const identifier = parsed.data.identifier.toLowerCase();
  const isEmail = identifier.includes('@');

  try {
    // A username is globally unique, so this always returns at most one row
    const result = await pool.query(
      `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE ${isEmail ? 'email' : 'username'} = $1`,
      [identifier]
    );

    const matches = [];
    for (const row of result.rows) {
      // A Google-only account has no password_hash to check against
      if (row.password_hash && (await bcrypt.compare(password, row.password_hash))) matches.push(row);
    }

    if (matches.length === 0) {
      return res.status(401).json({ error: 'Invalid email/username or password.' });
    }
    if (matches.length > 1) {
      // Two-plus sibling accounts on this email happen to share this exact password
      return res.status(409).json({ error: 'More than one account matches. Please sign in with your username instead.' });
    }
    const row = matches[0];

    if (!row.isActive) {
      return res.status(403).json({ error: 'Unable to login, please contact KuISOKO for help.' });
    }

    // Correct password, but not signed in yet
    if (row.twoFactorEnabled || row.role === 'admin') {
      await issueTwoFactorCode(row.id, row.email, row.name);
      const pendingToken = signTwoFactorPendingToken(String(row.id));
      return res.json({ requiresTwoFactor: true, pendingToken, email: row.email });
    }

    const { password_hash, ...user } = row;
    const token = await issueSessionToken(user.id);
    return res.json({ user, token });
  } catch (err) {
    return next(err);
  }
});

const googleAuthSchema = z.object({
  // The ID token Google's Identity Services button hands back to the frontend
  credential: z.string().min(1, 'Missing Google credential.'),
});

// POST /api/auth/google
router.post('/google', googleAuthLimiter, async (req, res, next) => {
  if (!googleClient || !GOOGLE_CLIENT_ID) {
    return res.status(503).json({ error: 'Sign in with Google is not available right now.' });
  }
  const parsed = googleAuthSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  try {
    const ticket = await googleClient.verifyIdToken({ idToken: parsed.data.credential, audience: GOOGLE_CLIENT_ID });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email || !payload.email_verified) {
      return res.status(401).json({ error: 'Could not verify your Google account.' });
    }
    const googleId = payload.sub;
    const email = payload.email.toLowerCase();

    const existing = await pool.query(`SELECT ${USER_COLUMNS} FROM users WHERE google_id = $1`, [googleId]);
    if (existing.rows[0]) {
      const user = existing.rows[0];
      if (!user.isActive) {
        return res.status(403).json({ error: 'Unable to login, please contact KuISOKO for help.' });
      }
      const token = await issueSessionToken(user.id);
      // Google vouches for `email`; the account's stored address may have changed since, so only link when they still agree
      if (user.email?.toLowerCase() === email) await linkGuestOrders(user.id, user.email).catch((err) => console.error('Could not link guest orders:', err));
      return res.json({ user, token });
    }

    // First time this Google account has signed in here
    const name = payload.name?.trim() || email.split('@')[0];
    const usernameBase = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20).padEnd(3, '0') || 'user';

    let user;
    for (let attempt = 0; ; attempt++) {
      const username = attempt === 0 ? usernameBase : `${usernameBase.slice(0, 14)}${crypto.randomInt(100, 10000)}`;
      try {
        user = await withTransaction(async (client) => {
          await assertEmailAccountCapacity(client, email);
          const result = await client.query(
            `INSERT INTO users (id, name, username, email, password_hash, role, profile_image, google_id)
             VALUES ($1, $2, $3, $4, NULL, 'user', $5, $6)
             RETURNING ${USER_COLUMNS}`,
            [generateUserId(), name, username, email, payload.picture ?? null, googleId]
          );
          return result.rows[0];
        });
        break;
      } catch (err) {
        // Username or generated userId collided with an existing row
        if (err && typeof err === 'object' && 'code' in err && (err.code === '23505' || isUserIdCollision(err)) && attempt < 5) continue;
        throw err;
      }
    }
    const token = await issueSessionToken(user.id);
    await linkGuestOrders(user.id, user.email).catch((err) => console.error('Could not link guest orders:', err)); // Google verified this email
    sendWelcomeEmail(user.email, user.name); // fire-and-forget, same as /signup
    return res.status(201).json({ user, token });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

const twoFactorVerifySchema = z.object({
  pendingToken: z.string().min(1),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.'),
});

// POST /api/auth/2fa/verify
router.post('/2fa/verify', twoFactorVerifyLimiter, twoFactorAccountLimiter, async (req, res, next) => {
  const parsed = twoFactorVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }

  let userId: string;
  try {
    userId = verifyTwoFactorPendingToken(parsed.data.pendingToken);
  } catch {
    return res.status(401).json({ error: 'This sign-in attempt has expired. Please sign in again.' });
  }

  const codeHash = crypto.createHash('sha256').update(parsed.data.code).digest('hex');
  try {
    const user = await withTransaction(async (client) => {
      const codeResult = await client.query(
        `SELECT id FROM two_factor_codes
         WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL AND expires_at > now()
         FOR UPDATE`,
        [userId, codeHash]
      );
      if (codeResult.rowCount === 0) {
        throw new HttpError(401, 'Invalid or expired code.');
      }
      await client.query(`UPDATE two_factor_codes SET used_at = now() WHERE id = $1`, [codeResult.rows[0].id]);
      // First successful code for an admin who hadn't opted in yet
      await client.query(
        `UPDATE users SET two_factor_enabled = true WHERE id = $1 AND role = 'admin' AND two_factor_enabled = false`,
        [userId]
      );

      const userResult = await client.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [userId]);
      return userResult.rows[0];
    });
    const token = await issueSessionToken(user.id);
    // The code just entered was emailed to this account's address, so the inbox is proven
    await linkGuestOrders(user.id, user.email).catch((err) => console.error('Could not link guest orders:', err));
    return res.json({ user, token });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

const twoFactorPendingSchema = z.object({ pendingToken: z.string().min(1) });

// POST /api/auth/2fa/resend
router.post('/2fa/resend', twoFactorCodeLimiter, async (req, res, next) => {
  const parsed = twoFactorPendingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'A valid pending login is required.' });
  }
  let userId: string;
  try {
    userId = verifyTwoFactorPendingToken(parsed.data.pendingToken);
  } catch {
    return res.status(401).json({ error: 'This sign-in attempt has expired. Please sign in again.' });
  }

  try {
    const userResult = await pool.query(`SELECT id, name, email FROM users WHERE id = $1`, [userId]);
    const user = userResult.rows[0];
    if (!user) return res.status(401).json({ error: 'Account not found.' });
    await pool.query(`UPDATE two_factor_codes SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`, [user.id]);
    await issueTwoFactorCode(user.id, user.email, user.name);
    return res.json({ message: 'A new code has been sent to your email.' });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/2fa/enable/start
router.post('/2fa/enable/start', authenticate, twoFactorCodeLimiter, async (req, res, next) => {
  try {
    const userResult = await pool.query(`SELECT id, name, email FROM users WHERE id = $1`, [req.authUser!.id]);
    const user = userResult.rows[0];
    if (!user) return res.status(404).json({ error: 'User not found.' });
    await issueTwoFactorCode(user.id, user.email, user.name);
    return res.json({ message: 'A verification code has been sent to your email.' });
  } catch (err) {
    return next(err);
  }
});

const twoFactorEnableConfirmSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.') });

// POST /api/auth/2fa/enable/confirm
router.post('/2fa/enable/confirm', authenticate, async (req, res, next) => {
  const parsed = twoFactorEnableConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const codeHash = crypto.createHash('sha256').update(parsed.data.code).digest('hex');
  try {
    const user = await withTransaction(async (client) => {
      const codeResult = await client.query(
        `SELECT id FROM two_factor_codes
         WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL AND expires_at > now()
         FOR UPDATE`,
        [req.authUser!.id, codeHash]
      );
      if (codeResult.rowCount === 0) {
        throw new HttpError(400, 'Invalid or expired code.');
      }
      await client.query(`UPDATE two_factor_codes SET used_at = now() WHERE id = $1`, [codeResult.rows[0].id]);
      const userResult = await client.query(
        `UPDATE users SET two_factor_enabled = true WHERE id = $1 RETURNING ${USER_COLUMNS}`,
        [req.authUser!.id]
      );
      return userResult.rows[0];
    });
    return res.json({ user, message: 'Two-factor authentication is now enabled.' });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

const twoFactorDisableSchema = z.object({ password: z.string().min(1, 'Password is required') });

// POST /api/auth/2fa/disable
router.post('/2fa/disable', authenticate, async (req, res, next) => {
  if (req.authUser!.role === 'admin') {
    return res.status(403).json({ error: 'Two-factor authentication is required for admin accounts and cannot be disabled.' });
  }
  const parsed = twoFactorDisableSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  try {
    const result = await pool.query(`SELECT password_hash FROM users WHERE id = $1`, [req.authUser!.id]);
    const row = result.rows[0];
    // A Google-only account has no password_hash to check against
    if (!row || !row.password_hash || !(await bcrypt.compare(parsed.data.password, row.password_hash))) {
      return res.status(403).json({ error: 'Incorrect password.' });
    }
    const userResult = await pool.query(
      `UPDATE users SET two_factor_enabled = false WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [req.authUser!.id]
    );
    return res.json({ user: userResult.rows[0], message: 'Two-factor authentication has been disabled.' });
  } catch (err) {
    return next(err);
  }
});

const forgotPasswordSchema = z.object({
  username: usernameSchema,
});

// POST /api/auth/forgot-password
router.post('/forgot-password', forgotPasswordLookupLimiter, async (req, res, next) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  try {
    const result = await pool.query(`SELECT email FROM users WHERE username = $1`, [parsed.data.username]);
    const user = result.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'No account found with that username.' });
    }
    return res.json({ maskedEmail: maskEmail(user.email) });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/forgot-password/confirm
router.post('/forgot-password/confirm', forgotPasswordLimiter, async (req, res, next) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  try {
    const userResult = await pool.query(`SELECT id, name, email FROM users WHERE username = $1`, [parsed.data.username]);
    const user = userResult.rows[0];
    if (!user) {
      return res.status(404).json({ error: 'No account found with that username.' });
    }
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')`,
      [user.id, tokenHash]
    );
    const resetUrl = `${getAppUrl()}/reset-password?token=${rawToken}`;
    sendPasswordResetEmail(user.email, user.name, resetUrl); // fire-and-forget
    return res.json({ message: 'A password reset link has been sent to your email.' });
  } catch (err) {
    return next(err);
  }
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res, next) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');

  try {
    await withTransaction(async (client) => {
      const tokenResult = await client.query(
        `SELECT id, user_id AS "userId" FROM password_reset_tokens
         WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
         FOR UPDATE`,
        [tokenHash]
      );
      const tokenRow = tokenResult.rows[0];
      if (!tokenRow) {
        throw new HttpError(400, 'This password reset link is invalid or has expired.');
      }

      const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
      await client.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [passwordHash, tokenRow.userId]);
      await client.query(`UPDATE password_reset_tokens SET used_at = now() WHERE id = $1`, [tokenRow.id]);
      // Invalidate any other outstanding reset links for this account
      await client.query(
        `UPDATE password_reset_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL`,
        [tokenRow.userId]
      );
    });
    return res.json({ message: 'Your password has been reset. You can now sign in with your new password.' });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/me', authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT ${USER_COLUMNS} FROM users WHERE id = $1`,
      [req.authUser!.id]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'User not found.' });
    return res.json({ user: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

export default router;
