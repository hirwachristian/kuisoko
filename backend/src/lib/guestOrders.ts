import type { PoolClient } from 'pg';
import { pool } from '../db.js';
import { getAppUrl } from './appUrl.js';
import { signGuestOrderLinkToken } from './auth.js';
import { sendGuestOrdersLinkEmail } from './brevo.js';

type Queryable = Pick<PoolClient, 'query'>;

/** Attaches past guest checkouts placed under this email (no account existed, so the order has no
 * user_id) to the account. Only call this once the account holder has PROVEN they own the inbox:
 * a Google-verified email, a clicked email-change link, or a clicked guest-orders link. Signing up
 * with an address proves nothing - anyone can type someone else's email. Returns how many linked. */
export async function linkGuestOrders(userId: string, email: string, db: Queryable = pool): Promise<number> {
  const result = await db.query(
    `UPDATE orders SET user_id = $1 WHERE user_id IS NULL AND lower(customer_email) = lower($2)`,
    [userId, email]
  );
  return result.rowCount ?? 0;
}

export async function countUnlinkedGuestOrders(email: string): Promise<number> {
  const result = await pool.query(
    `SELECT count(*)::int AS n FROM orders WHERE user_id IS NULL AND lower(customer_email) = lower($1)`,
    [email]
  );
  return result.rows[0]?.n ?? 0;
}

/** Emails the account's own address a one-click link that attaches its guest orders. Best-effort:
 * returns false when there's nothing to link or the email couldn't be sent. */
export async function offerGuestOrderLink(user: { id: string; email: string; name: string }): Promise<boolean> {
  try {
    if ((await countUnlinkedGuestOrders(user.email)) === 0) return false;
    const url = `${getAppUrl()}/link-guest-orders?token=${encodeURIComponent(signGuestOrderLinkToken(user.id, user.email))}`;
    return await sendGuestOrdersLinkEmail(user.email, user.name, url);
  } catch (err) {
    console.error('Could not offer guest-order linking:', err);
    return false;
  }
}
