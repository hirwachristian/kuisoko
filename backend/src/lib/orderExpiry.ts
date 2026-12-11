import { pool, withTransaction } from '../db.js';
import { restoreOrderStock } from '../routes/orders.js';
import { checkAndNotifyRestock } from '../routes/products.js';
import { captureError } from './monitoring.js';
import { sendOrderExpiredEmail } from './brevo.js';
import { sendPushToUser } from './pushNotifications.js';
import { getAppUrl } from './appUrl.js';

// Stock is reserved the moment an order is placed (see insertOrder), not when it's paid. For a
// mobile-money order that the customer abandons - closes the tab, ignores or declines the phone
// prompt - that reservation would otherwise hold the units forever, showing real stock as sold out.
// This job cancels such orders after a grace period and releases their stock.
//
// Only mobile-money orders are expired: their payment is a prompt the customer either approves in
// minutes or never. Manual methods (bank transfer, cash on delivery, ...) are legitimately unpaid
// for days until an admin confirms them, so they're never touched. Wallet orders are paid inside
// the checkout transaction itself, so they're never unpaid.

const TIMEOUT_MINUTES = Number(process.env.ORDER_PAYMENT_TIMEOUT_MINUTES) || 30;
// A payment prompt that was sent recently may still be approved - don't cancel an order out from
// under a customer who is looking at the prompt on their phone right now.
const RECENT_PROMPT_MINUTES = 15;
const RUN_EVERY_MS = 5 * 60 * 1000;
// Only tell the customer about an expiry if the order is recent. The first run after deploy clears
// the whole backlog of long-abandoned orders - emailing someone about an order from months ago
// would only confuse them, so those are cancelled silently.
const NOTIFY_IF_YOUNGER_THAN_HOURS = 24;

// Same name match the checkout page uses to decide it should send a MoMo/Paypack prompt
// (frontend/pages/CartCheckout.tsx isMomoMethodName / isPaypackMethodName).
const MOBILE_MONEY_METHOD_REGEX = 'momo|mobile money|mtn|paypack|airtel';

const ELIGIBLE = `
  o.status = 'Pending'
  AND o.payment_status IN ('unpaid', 'failed')
  AND o.payment_method ~* '${MOBILE_MONEY_METHOD_REGEX}'
  AND o.created_at < now() - make_interval(mins => $1)
  AND NOT EXISTS (
    SELECT 1 FROM momo_transactions t
    WHERE t.order_id = o.id AND t.status = 'PENDING' AND t.created_at > now() - make_interval(mins => $2)
  )
  AND NOT EXISTS (
    SELECT 1 FROM paypack_transactions t
    WHERE t.order_id = o.id AND t.status = 'PENDING' AND t.created_at > now() - make_interval(mins => $2)
  )`;

export async function expireUnpaidOrders(): Promise<number> {
  const candidates = await pool.query<{ id: string }>(
    `SELECT o.id FROM orders o WHERE ${ELIGIBLE} ORDER BY o.created_at LIMIT 200`,
    [TIMEOUT_MINUTES, RECENT_PROMPT_MINUTES]
  );

  let expired = 0;
  for (const { id } of candidates.rows) {
    try {
      const result = await withTransaction(async (client) => {
        // Re-check under a row lock: a payment may have landed, or an admin may have moved the
        // order on, between the scan above and now.
        const locked = await client.query<{
          orderNumber: string;
          userId: string | null;
          email: string | null;
          name: string;
          recent: boolean;
        }>(
          `SELECT 'KS-' || o.order_number AS "orderNumber", o.user_id AS "userId", o.customer_email AS email,
                  o.customer_name AS name,
                  o.created_at > now() - make_interval(hours => ${NOTIFY_IF_YOUNGER_THAN_HOURS}) AS recent
           FROM orders o WHERE o.id = $3 AND ${ELIGIBLE} FOR UPDATE OF o`,
          [TIMEOUT_MINUTES, RECENT_PROMPT_MINUTES, id]
        );
        if (locked.rowCount === 0) return null;

        await client.query(`UPDATE orders SET status = 'Cancelled' WHERE id = $1`, [id]);
        await client.query(
          `INSERT INTO order_tracking_events (order_id, status, description) VALUES ($1, 'Cancelled', $2)`,
          [id, `Cancelled automatically: payment was not received within ${TIMEOUT_MINUTES} minutes`]
        );
        await restoreOrderStock(client, id);

        const items = await client.query<{ product_id: string }>(
          `SELECT DISTINCT product_id FROM order_items WHERE order_id = $1 AND product_id IS NOT NULL`,
          [id]
        );
        return { order: locked.rows[0], productIds: items.rows.map((r) => r.product_id) };
      });
      if (result) {
        expired++;
        for (const productId of result.productIds) checkAndNotifyRestock(productId);
        notifyCustomer(id, result.order);
      }
    } catch (err) {
      captureError(err);
    }
  }
  return expired;
}

// Best-effort, after commit - a failed email or push must never undo the cancellation.
function notifyCustomer(
  orderId: string,
  order: { orderNumber: string; userId: string | null; email: string | null; name: string; recent: boolean }
) {
  if (!order.recent) return;
  if (order.email) {
    void sendOrderExpiredEmail(order.email, order.name, order.orderNumber, TIMEOUT_MINUTES, getAppUrl());
  }
  if (order.userId) {
    sendPushToUser(
      order.userId,
      'Order cancelled',
      `Payment for order #${order.orderNumber} wasn't received in time, so it was cancelled. You can order again anytime.`,
      { orderId, type: 'order-status' }
    );
  }
}

export function scheduleOrderExpiry() {
  const run = async () => {
    try {
      const n = await expireUnpaidOrders();
      if (n > 0) console.log(`[order-expiry] Cancelled ${n} unpaid mobile-money order(s), stock released`);
    } catch (err) {
      captureError(err);
    }
  };
  setInterval(() => void run(), RUN_EVERY_MS);
  void run();
  console.log(`[order-expiry] Unpaid mobile-money orders expire after ${TIMEOUT_MINUTES} min (checked every 5 min)`);
}

// A payment prompt approved just after its order expired: the money is real, so the payment is
// still recorded, but the order's stock was already released. Surface it so an admin can either
// refund the customer or restore the order by hand.
export function warnPaidAfterCancel(orderId: string, provider: string) {
  const msg = `[order-expiry] ${provider} payment succeeded for order ${orderId}, which was already Cancelled - refund or restore it manually`;
  console.warn(msg);
  captureError(new Error(msg));
}
