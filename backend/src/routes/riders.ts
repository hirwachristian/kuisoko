import { Router } from 'express';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { authenticate, requireRider, requireAdmin } from '../middleware/auth.js';
import { riderLocationLimiter, riderReportLimiter } from '../middleware/rateLimit.js';
import { HttpError } from '../lib/httpError.js';
import { distanceMeters } from '../lib/geo.js';
import { sendDeliveryArrivingEmail } from '../lib/brevo.js';
import { getOrGeocodeDeliveryLocation, fetchOrderById } from './orders.js';

const MAX_VERIFY_ATTEMPTS = 5;
// Close enough to count as "at the address"
const ARRIVAL_THRESHOLD_METERS = 200;

const router = Router();

const locationSchema = z.object({
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
});

// GET /api/riders - admin overview: every rider, where they are, what they're carrying
router.get('/', authenticate, requireAdmin, async (_req, res, next) => {
  try {
    const ridersResult = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone_number AS "phoneNumber", u.profile_image AS "profileImage",
              u.is_active AS "isActive", u.last_active_at AS "lastActiveAt",
              rl.lat, rl.lng, rl.updated_at AS "locationUpdatedAt", COALESCE(rl.sharing_active, false) AS "isSharing",
              (SELECT count(*)::int FROM orders o WHERE o.rider_id = u.id AND o.status = 'Delivered'
                 AND (o.delivery_confirmed_at AT TIME ZONE 'Africa/Kigali') >= date_trunc('day', now() AT TIME ZONE 'Africa/Kigali')) AS "deliveredToday",
              (SELECT count(*)::int FROM orders o WHERE o.rider_id = u.id AND o.status = 'Delivered') AS "deliveredTotal",
              (SELECT count(*)::int FROM enquiries e WHERE e.email = u.email AND e.subject LIKE 'Delivery problem%' AND e.is_unread) AS "openReports"
       FROM users u LEFT JOIN rider_locations rl ON rl.rider_id = u.id
       WHERE u.role = 'rider'
       ORDER BY u.name`
    );
    const deliveriesResult = await pool.query(
      `SELECT id, rider_id AS "riderId", 'KS-' || order_number AS "orderNumber", customer_name AS "customerName",
              delivery_district AS "district", rider_accepted_at AS "acceptedAt", arrival_notified_at AS "arrivedAt"
       FROM orders WHERE status = 'Shipped' AND rider_id IS NOT NULL
       ORDER BY order_date`
    );
    const riders = ridersResult.rows.map(({ lat, lng, locationUpdatedAt, ...rider }) => ({
      ...rider,
      location: lat != null ? { lat, lng, updatedAt: locationUpdatedAt } : null,
      deliveries: deliveriesResult.rows
        .filter((d) => d.riderId === rider.id)
        .map(({ riderId, ...d }) => d),
    }));
    return res.json({ riders });
  } catch (err) {
    return next(err);
  }
});

// POST /api/riders/me/location
router.post('/me/location', authenticate, requireRider, riderLocationLimiter, async (req, res, next) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  try {
    await pool.query(
      `INSERT INTO rider_locations (rider_id, lat, lng, updated_at, sharing_active) VALUES ($1, $2, $3, now(), true)
       ON CONFLICT (rider_id) DO UPDATE SET lat = $2, lng = $3, updated_at = now(), sharing_active = true`,
      [req.authUser!.id, parsed.data.lat, parsed.data.lng]
    );
    await pool.query(
      `UPDATE orders SET rider_stop_alert_at = NULL, rider_stop_alert_unread = false
       WHERE rider_id = $1 AND status = 'Shipped' AND rider_stop_alert_at IS NOT NULL`,
      [req.authUser!.id]
    );

    // Real proximity check against the rider's actual live position and the delivery address's real coordinates
    const activeOrder = await pool.query(
      `SELECT id, delivery_lat AS "deliveryLat", delivery_lng AS "deliveryLng",
              customer_email AS "customerEmail", customer_name AS "customerName", 'KS-' || order_number AS "orderNumber"
       FROM orders
       WHERE rider_id = $1 AND status = 'Shipped' AND rider_accepted_at IS NOT NULL
             AND arrival_notified_at IS NULL AND delivery_lat IS NOT NULL AND delivery_lng IS NOT NULL`,
      [req.authUser!.id]
    );
    if (activeOrder.rowCount! > 0) {
      const order = activeOrder.rows[0];
      const distance = distanceMeters(
        { lat: parsed.data.lat, lng: parsed.data.lng },
        { lat: order.deliveryLat, lng: order.deliveryLng }
      );
      if (distance <= ARRIVAL_THRESHOLD_METERS) {
        await pool.query(`UPDATE orders SET arrival_notified_at = now() WHERE id = $1`, [order.id]);
        if (order.customerEmail) {
          sendDeliveryArrivingEmail(order.customerEmail, order.customerName, order.orderNumber);
        }
      }
    }

    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});

// POST /api/riders/me/stop-sharing
router.post('/me/stop-sharing', authenticate, requireRider, async (req, res, next) => {
  try {
    await pool.query(`UPDATE rider_locations SET sharing_active = false WHERE rider_id = $1`, [req.authUser!.id]);
    await pool.query(
      `UPDATE orders SET rider_stop_alert_at = now(), rider_stop_alert_unread = true
       WHERE rider_id = $1 AND status = 'Shipped'`,
      [req.authUser!.id]
    );
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});

// GET /api/riders/me/orders
router.get('/me/orders', authenticate, requireRider, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, 'KS-' || order_number AS "orderNumber", customer_name AS "customerName",
              delivery_phone_number AS "deliveryPhoneNumber", delivery_street_address AS "deliveryStreetAddress",
              delivery_city_town AS "deliveryCityTown", delivery_district AS "deliveryDistrict",
              delivery_country AS "deliveryCountry", delivery_additional_info AS "deliveryAdditionalInfo",
              delivery_lat AS "deliveryLat", delivery_lng AS "deliveryLng", delivery_geocoded_at AS "deliveryGeocodedAt",
              rider_accepted_at AS "acceptedAt"
       FROM orders WHERE rider_id = $1 AND status = 'Shipped' ORDER BY order_date`,
      [req.authUser!.id]
    );
    // What's in each parcel, so the rider can check they picked up the right one (no prices)
    const ids = result.rows.map((row) => row.id);
    const itemsResult = ids.length
      ? await pool.query(
          `SELECT order_id AS "orderId", product_name AS "name", image, quantity,
                  selected_color AS "selectedColor", selected_size AS "selectedSize"
           FROM order_items WHERE order_id = ANY($1) ORDER BY product_name`,
          [ids]
        )
      : { rows: [] as { orderId: string }[] };
    const orders = await Promise.all(result.rows.map(async (row) => {
      const { deliveryLat, deliveryLng, deliveryGeocodedAt, deliveryCountry, ...rest } = row;
      const destination = await getOrGeocodeDeliveryLocation({ ...row, id: row.id });
      const items = itemsResult.rows
        .filter((item) => item.orderId === row.id)
        .map(({ orderId, ...item }) => item);
      return { ...rest, destination, items };
    }));
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

// POST /api/riders/me/orders/:id/accept
router.post('/me/orders/:id/accept', authenticate, requireRider, async (req, res, next) => {
  try {
    const orderCheck = await pool.query(
      `SELECT rider_id AS "riderId", previous_rider_id AS "previousRiderId", status FROM orders WHERE id = $1`,
      [req.params.id]
    );
    if (orderCheck.rowCount === 0) return res.status(404).json({ error: 'Order not found.' });
    const order = orderCheck.rows[0];
    if (order.riderId !== req.authUser!.id || order.status !== 'Shipped') {
      // A clearer message for the specific case of "you used to have this, it's someone else's now" rather than a generic not-found
      if (order.previousRiderId === req.authUser!.id) {
        return res.status(409).json({ error: 'This delivery has been transferred to another rider.' });
      }
      return res.status(404).json({ error: 'Order not found.' });
    }
    const activeCheck = await pool.query(
      `SELECT id FROM orders WHERE rider_id = $1 AND status = 'Shipped' AND rider_accepted_at IS NOT NULL`,
      [req.authUser!.id]
    );
    if (activeCheck.rowCount! > 0 && activeCheck.rows[0].id !== req.params.id) {
      return res.status(409).json({ error: 'You already have an active delivery - complete it before accepting another.' });
    }
    await pool.query(`UPDATE orders SET rider_accepted_at = now() WHERE id = $1`, [req.params.id]);
    return res.json({ success: true });
  } catch (err) {
    return next(err);
  }
});

const verifyDeliverySchema = z.object({ code: z.string().trim().min(1) });

// POST /api/riders/me/orders/:id/verify-delivery
router.post('/me/orders/:id/verify-delivery', authenticate, requireRider, async (req, res, next) => {
  const parsed = verifyDeliverySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  try {
    const orderCheck = await pool.query(
      `SELECT rider_id AS "riderId", status, rider_accepted_at AS "acceptedAt",
              delivery_verification_code AS "code", delivery_verify_attempts AS "attempts"
       FROM orders WHERE id = $1`,
      [req.params.id]
    );
    if (orderCheck.rowCount === 0) return res.status(404).json({ error: 'Order not found.' });
    const order = orderCheck.rows[0];
    if (order.riderId !== req.authUser!.id || order.status !== 'Shipped' || !order.acceptedAt) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (order.attempts >= MAX_VERIFY_ATTEMPTS) {
      return res.status(429).json({ error: 'Too many incorrect attempts - ask the store to confirm this delivery.' });
    }
    if (parsed.data.code !== order.code) {
      await pool.query(`UPDATE orders SET delivery_verify_attempts = delivery_verify_attempts + 1 WHERE id = $1`, [req.params.id]);
      return res.status(400).json({ error: 'Incorrect code.' });
    }
    await withTransaction(async (client) => {
      await client.query(
        `UPDATE orders SET status = 'Delivered', delivery_confirmed_at = now(), delivery_confirmed_unread = true WHERE id = $1`,
        [req.params.id]
      );
      await client.query(
        `INSERT INTO order_tracking_events (order_id, status, description) VALUES ($1, 'Delivered', 'Delivery confirmed by rider')`,
        [req.params.id]
      );
    });
    return res.json({ order: await fetchOrderById(req.params.id) });
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

// GET /api/riders/me/history
const REPORT_REASONS = {
  customer_unreachable: 'Customer not answering',
  wrong_address: 'Wrong or unclear address',
  customer_refused: 'Customer refused the order',
  package_issue: 'Problem with the package',
  other: 'Other',
} as const;

const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [keyof typeof REPORT_REASONS, ...(keyof typeof REPORT_REASONS)[]]),
  note: z.string().trim().max(500).optional(),
});

// POST /api/riders/me/orders/:id/report
// Lands in the admin Enquiries inbox, where admins already get an unread badge and can reply by email
router.post('/me/orders/:id/report', authenticate, requireRider, riderReportLimiter, async (req, res, next) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0].message });
  }
  try {
    const orderResult = await pool.query(
      `SELECT 'KS-' || o.order_number AS "orderNumber", o.customer_name AS "customerName",
              o.delivery_phone_number AS "phone", o.delivery_street_address AS "street",
              o.delivery_city_town AS "city", o.delivery_district AS "district",
              u.name AS "riderName", u.email AS "riderEmail"
       FROM orders o JOIN users u ON u.id = o.rider_id
       WHERE o.id = $1 AND o.rider_id = $2 AND o.status = 'Shipped'`,
      [req.params.id, req.authUser!.id]
    );
    const order = orderResult.rows[0];
    if (!order) return res.status(404).json({ error: 'This delivery is not assigned to you.' });

    const reason = REPORT_REASONS[parsed.data.reason];
    const message = [
      `Rider ${order.riderName} reported a problem with order ${order.orderNumber}.`,
      '',
      `Reason: ${reason}`,
      parsed.data.note ? `Note: ${parsed.data.note}` : null,
      '',
      `Customer: ${order.customerName} (${order.phone})`,
      `Address: ${[order.street, order.city, order.district].filter(Boolean).join(', ')}`,
    ].filter((line) => line !== null).join('\n');

    await pool.query(
      `INSERT INTO enquiries (name, email, subject, message) VALUES ($1, $2, $3, $4)`,
      [`Rider · ${order.riderName}`, order.riderEmail, `Delivery problem · ${order.orderNumber} · ${reason}`, message]
    );
    return res.status(201).json({ message: 'Reported. The KuISOKO team has been notified.' });
  } catch (err) {
    return next(err);
  }
});

router.get('/me/history', authenticate, requireRider, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, 'KS-' || order_number AS "orderNumber", customer_name AS "customerName",
              delivery_street_address AS "deliveryStreetAddress", delivery_city_town AS "deliveryCityTown",
              delivery_district AS "deliveryDistrict", delivery_confirmed_at AS "deliveredAt"
       FROM orders WHERE rider_id = $1 AND status = 'Delivered'
       ORDER BY COALESCE(delivery_confirmed_at, order_date) DESC LIMIT 50`,
      [req.authUser!.id]
    );
    return res.json({ orders: result.rows });
  } catch (err) {
    return next(err);
  }
});

// GET /api/riders/me/reassigned-notices
router.get('/me/reassigned-notices', authenticate, requireRider, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT o.id, 'KS-' || o.order_number AS "orderNumber", o.rider_reassigned_at AS "reassignedAt",
              u.name AS "newRiderName"
       FROM orders o LEFT JOIN users u ON u.id = o.rider_id
       WHERE o.previous_rider_id = $1 AND o.rider_reassigned_at > now() - interval '10 minutes'
       ORDER BY o.rider_reassigned_at DESC`,
      [req.authUser!.id]
    );
    return res.json({ notices: result.rows });
  } catch (err) {
    return next(err);
  }
});

export default router;
