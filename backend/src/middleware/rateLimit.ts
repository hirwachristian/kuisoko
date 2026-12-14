import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import jwt from 'jsonwebtoken';

/** Login: only failed attempts count (skipSuccessfulRequests) - protects against brute-forcing
 * a password without penalizing a legitimate user who logs in repeatedly across devices. */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many login attempts. Please try again in a few minutes.' },
});

/** Signup: caps how many accounts one address can create in an hour, regardless of outcome. */
export const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many accounts created from this address. Please try again later.' },
});

/** Sign in with Google: there's no password to brute-force here (the credential is a Google-signed
 * token verified server-side), but this still caps how many verification calls one IP can trigger,
 * so a malformed/garbage-token flood can't hammer Google's tokeninfo endpoint through this route. */
export const googleAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Forgot-password: caps how many reset emails one address can trigger in an hour - the
 * endpoint's response is identical whether or not the email exists, so this is the only
 * real defense against using it to spam an arbitrary inbox. */
export const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again later.' },
});

/** Email-change requests: caps how many verification emails one signed-in account can trigger
 * in an hour - this endpoint is authenticated (unlike forgot-password) but a new email address
 * could still be typo'd or malicious, so it shouldn't be usable to spam an arbitrary inbox. */
export const emailChangeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many email change requests. Please try again later.' },
});

/** Contact form submissions: public and unauthenticated, so this is the only defense against
 * using it to spam the admin inbox or flood an arbitrary "from" address with replies. */
export const enquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many messages sent. Please try again later.' },
});

/** 2FA code verification: only failed attempts count - a 6-digit code is just 1,000,000
 * combinations, so without this an attacker holding a valid pending-login token could brute-force
 * it in well under the code's 10-minute expiry. */
export const twoFactorVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** 2FA code sending (login codes, resends, and starting 2FA setup): caps how many codes one
 * account can trigger in an hour, the same reasoning as forgotPasswordLimiter/emailChangeLimiter. */
export const twoFactorCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification codes requested. Please try again later.' },
});

/** Category translation suggestions: calls a third-party free API per request, so this caps how
 * often one admin session can request suggestions - generous enough for normal category editing,
 * not for scripting bulk translation of unrelated text through this endpoint. */
export const translateSuggestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many translation requests. Please try again later.' },
});

/** Search-by-photo: public and unauthenticated, and each request decodes/hashes an uploaded
 * image - real CPU work with no login required to trigger it, so this caps how often one IP can
 * call it rather than leaving it wide open to being hammered. */
export const imageSearchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many image searches. Please try again in a few minutes.' },
});

/** WhatsApp-checkout verification code sending: public and unauthenticated (guest checkout),
 * same reasoning as forgotPasswordLimiter - caps how many codes one IP can trigger to an
 * arbitrary email address in an hour. */
export const checkoutVerificationCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification codes requested. Please try again later.' },
});

/** WhatsApp-checkout code verification: only failed attempts count, same reasoning as
 * twoFactorVerifyLimiter - a 6-digit code is brute-forceable well within its 10-minute expiry
 * without this. */
export const checkoutVerificationVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Forgot-password username lookup: public and unauthenticated, and reveals whether a username
 * exists plus a masked preview of its email - a tighter cap than the plain signup availability
 * check (usernameCheckLimiter) since this one leaks more per request. */
export const forgotPasswordLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Username availability check: public, unauthenticated, and called live while someone types in
 * the signup form (debounced client-side) - generous enough for normal typing but capped so it
 * can't be used to enumerate usernames at scale. */
export const usernameCheckLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many checks. Please slow down.' },
});

/** Rider location pings: authenticated but frequent by design (driven by the rider's phone while
 * "sharing" is on) - caps a runaway client (a stuck retry loop, a mis-set interval) without
 * punishing normal "ping every few seconds while delivering" use. */
export const riderLocationLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many location updates. Please slow down.' },
});

/** MTN MoMo payment requests: public and unauthenticated (guest checkout) - each call triggers a
 * real approval prompt on whatever phone number is given, and nothing ties that number to the
 * caller. Without this, the endpoint could be used to repeatedly push payment prompts to a phone
 * number that was never asked for them. */
export const momoRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment requests. Please try again in a few minutes.' },
});

/** Paypack cashin requests: same reasoning as momoRequestLimiter above - public, unauthenticated,
 * and each call pushes a real payment prompt to whatever phone number is given. */
export const paypackRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment requests. Please try again in a few minutes.' },
});

/** Wallet top-up requests: authenticated, but same reasoning as momoRequestLimiter/
 * paypackRequestLimiter above - each call pushes a real payment prompt to whatever phone number
 * is given, which need not even be the account's own saved number. */
export const walletTopupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many top-up requests. Please try again in a few minutes.' },
});

/** Coupon validation: public and unauthenticated - the only thing standing between this and
 * brute-forcing short/guessable discount codes. */
export const couponValidateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Back-in-stock signups: public and unauthenticated - caps how many arbitrary email addresses
 * one IP can queue up for a future restock notification (those do eventually get a real email,
 * once the item restocks, so this is a delayed spam vector otherwise). */
export const restockNotifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

/** Group order creation/joining: guest checkout allowed, same reasoning as orderCreateLimiter -
 * bounds how fast one IP can spin up or join group-buy codes. */
export const groupOrderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again in a few minutes.' },
});

/** Placing an order: guest checkout allowed, and already gated behind email verification, but
 * that verification isn't single-use - this is the backstop against a script placing orders in a
 * tight loop once it has a verified token. Generous enough that a real customer placing a few
 * separate orders never notices it. */
export const orderCreateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many orders placed. Please try again in a few minutes.' },
});

/** "Find my guest orders" emails: keyed by account so one user can't use it to flood their own
 * inbox from many IPs, and by IP otherwise. */
export const guestOrderLinkLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.authUser ? `user:${req.authUser.id}` : ipKeyGenerator(req.ip ?? '')),
  message: { error: 'Too many requests. Please check your inbox or try again later.' },
});

// --- Per-account limits -------------------------------------------------------------------
// The limiters above count per IP, which a botnet or a pool of proxies gets around: each new
// address starts with a fresh allowance against the same account. These count per target
// account/email instead and sit alongside the IP limits, so guessing one person's password or
// code stays slow however many addresses it comes from. Only failures count, and the caps are
// loose enough that a stranger can't easily lock the real owner out.

function bodyField(req: { body?: unknown }, field: string): string {
  const value = (req.body as Record<string, unknown> | undefined)?.[field];
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

/** Failed logins per identifier (email or username). */
export const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${bodyField(req, 'identifier')}`,
  message: { error: 'Too many failed attempts for this account. Please try again in 15 minutes or reset your password.' },
});

/** Failed 2FA codes per account, read from the pending-login token. This only decodes the token
 * for the key; the route still verifies its signature. */
export const twoFactorAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const decoded = jwt.decode(bodyField(req, 'pendingToken') ? (req.body as { pendingToken: string }).pendingToken : '');
    const sub = decoded && typeof decoded === 'object' && decoded.sub ? decoded.sub : 'invalid';
    return `2fa:${sub}`;
  },
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Failed checkout-code checks per email: the code is 4 digits, so this is what keeps it from
 * being guessed by spreading attempts across many IPs. */
export const checkoutVerificationEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `checkout:${bodyField(req, 'email')}`,
  message: { error: 'Too many attempts for this email. Please request a new code in a few minutes.' },
});

/** Uploads per signed-in user (uploads are authenticated): stops one account filling storage. */
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  // Admins upload product photos in bulk, so they're exempt.
  skip: (req) => req.authUser?.role === 'admin',
  keyGenerator: (req) => (req.authUser ? `upload:${req.authUser.id}` : ipKeyGenerator(req.ip ?? '')),
  message: { error: 'Too many uploads. Please try again later.' },
});
