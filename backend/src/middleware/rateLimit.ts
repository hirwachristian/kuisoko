import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import jwt from 'jsonwebtoken';

/** Login: only failed attempts count */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 3,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many login attempts. Please try again in a few minutes.' },
});

/** Signup: caps how many accounts one address can create in an hour, regardless of outcome */
export const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many accounts created from this address. Please try again later.' },
});

/** Sign in with Google: there's no password to brute-force here */
export const googleAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Forgot-password: caps how many reset emails one address can trigger in an hour */
export const forgotPasswordLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset requests. Please try again later.' },
});

/** Email-change requests: caps how many verification emails one signed-in account can trigger in an hour */
export const emailChangeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many email change requests. Please try again later.' },
});

/** Contact form submissions: public and unauthenticated */
export const enquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many messages sent. Please try again later.' },
});

/** 2FA code verification: only failed attempts count */
export const twoFactorVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** 2FA code sending: caps how many codes one account can trigger in an hour */
export const twoFactorCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification codes requested. Please try again later.' },
});

/** Category translation suggestions: calls a third-party free API per request */
export const translateSuggestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many translation requests. Please try again later.' },
});

/** Search-by-photo: public and unauthenticated, and each request decodes/hashes an uploaded image */
export const imageSearchLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many image searches. Please try again in a few minutes.' },
});

/** WhatsApp-checkout verification code sending: public and unauthenticated, same reasoning as forgotPasswordLimiter */
export const checkoutVerificationCodeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many verification codes requested. Please try again later.' },
});

/** WhatsApp-checkout code verification: only failed attempts count, same reasoning as twoFactorVerifyLimiter */
export const checkoutVerificationVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Forgot-password username lookup */
export const forgotPasswordLookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Username availability check: public, unauthenticated, and called live while someone types in the signup form */
export const usernameCheckLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many checks. Please slow down.' },
});

/** Rider location pings: authenticated but frequent by design */
export const riderLocationLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many location updates. Please slow down.' },
});

/** MTN MoMo payment requests: public and unauthenticated */
export const momoRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment requests. Please try again in a few minutes.' },
});

/** Paypack cashin requests: same reasoning as momoRequestLimiter above */
export const paypackRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many payment requests. Please try again in a few minutes.' },
});

/** Wallet top-up requests: authenticated, but same reasoning as momoRequestLimiter/ paypackRequestLimiter above */
export const walletTopupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many top-up requests. Please try again in a few minutes.' },
});

/** Coupon validation: public and unauthenticated */
export const couponValidateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please try again in a few minutes.' },
});

/** Back-in-stock signups: public and unauthenticated */
export const restockNotifyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

/** Group order creation/joining: guest checkout allowed, same reasoning as orderCreateLimiter */
export const groupOrderLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again in a few minutes.' },
});

/** Placing an order: guest checkout allowed, and already gated behind email verification, but that verification isn't single-use */
export const orderCreateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many orders placed. Please try again in a few minutes.' },
});

/** "Find my guest orders" emails: keyed by account */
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

/** Failed logins per identifier */
export const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login:${bodyField(req, 'identifier')}`,
  message: { error: 'Too many failed attempts for this account. Please try again in 15 minutes or reset your password.' },
});

/** Failed 2FA codes per account, read from the pending-login token */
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

/** Failed checkout-code checks per email: the code is 4 digits */
export const checkoutVerificationEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `checkout:${bodyField(req, 'email')}`,
  message: { error: 'Too many attempts for this email. Please request a new code in a few minutes.' },
});

/** Uploads per signed-in user: stops one account filling storage */
export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  // Admins upload product photos in bulk, so they're exempt
  skip: (req) => req.authUser?.role === 'admin',
  keyGenerator: (req) => (req.authUser ? `upload:${req.authUser.id}` : ipKeyGenerator(req.ip ?? '')),
  message: { error: 'Too many uploads. Please try again later.' },
});

// Delivery problem reports from riders, per rider
export const riderReportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.authUser ? `rider-report:${req.authUser.id}` : ipKeyGenerator(req.ip ?? '')),
  message: { error: 'Too many reports. Please call the KuISOKO team instead.' },
});
