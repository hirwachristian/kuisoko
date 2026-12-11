

import React, { useState } from 'react';
import { X, ShoppingCart, User, BellOff, Star, Mail, Trash2, CheckCheck, MapPinOff, PackageCheck, AlertTriangle, RotateCcw, ChevronRight, ListChecks } from 'lucide-react';
import { motion } from 'motion/react';
import { useAppContext } from '../context/AppContext';
import { useNavigate } from 'react-router-dom';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { SegmentedControl, cx } from './admin/ui';

interface NotificationPanelProps {
  onClose: () => void;
}

// Per-type color, mirroring the pattern already used for the dashboard's stat cards - the icon
// badge color is the primary visual cue for what kind of notification this is, at a glance.
const NOTIFICATION_STYLES = {
  order: { icon: ShoppingCart, bg: 'bg-emerald-100 dark:bg-emerald-950', text: 'text-emerald-700 dark:text-emerald-400' },
  user: { icon: User, bg: 'bg-purple-100 dark:bg-purple-950', text: 'text-purple-700 dark:text-purple-400' },
  review: { icon: Star, bg: 'bg-amber-100 dark:bg-amber-950', text: 'text-amber-700 dark:text-amber-400' },
  subscriber: { icon: Mail, bg: 'bg-blue-100 dark:bg-blue-950', text: 'text-blue-700 dark:text-blue-400' },
  'rider-stopped': { icon: MapPinOff, bg: 'bg-rose-100 dark:bg-rose-950', text: 'text-rose-700 dark:text-rose-400' },
  'delivered': { icon: PackageCheck, bg: 'bg-emerald-100 dark:bg-emerald-950', text: 'text-emerald-700 dark:text-emerald-400' },
  'low-stock': { icon: AlertTriangle, bg: 'bg-orange-100 dark:bg-orange-950', text: 'text-orange-700 dark:text-orange-400' },
  'return-request': { icon: RotateCcw, bg: 'bg-purple-100 dark:bg-purple-950', text: 'text-purple-700 dark:text-purple-400' },
} as const;

const LOW_STOCK_THRESHOLD = 10;

const NotificationPanel: React.FC<NotificationPanelProps> = ({ onClose }) => {
  const {
    orders, allUsers, products, reviewNotifications, subscriberNotifications, returnRequestNotifications, getFormattedPrice,
    markAllNotificationsAsRead, hiddenNotificationIds, hideNotification, bulkHideNotifications,
    markUserAsRead, markOrderAsRead, markRiderStopAlertAsRead, markDeliveryConfirmedAsRead, markReviewAsRead, markSubscriberAsRead, markReturnRequestAsRead,
  } = useAppContext();
  const navigate = useNavigate();
  const [selectedNotifications, setSelectedNotifications] = useState<string[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);

  // This panel is `position: fixed`, but it renders as a descendant of AdminLayout's <main>,
  // which is itself a scrolling container (overflow-y-auto). iOS Safari has a long-standing bug
  // where a fixed element nested inside a scrolling ancestor doesn't reliably stay pinned to the
  // viewport - if the admin had scrolled the dashboard down before opening this, the panel (close
  // button included) can render shifted or partly off-screen. Locking scroll while it's open is
  // the same fix already used for the navbar menu and the shop's mobile filters drawer.
  useBodyScrollLock(true);

  // Arrival time as epoch ms (0 when unknown), used for newest-first ordering and day grouping.
  const at = (dateString?: string | null) => {
    if (!dateString) return 0;
    const t = new Date(dateString).getTime();
    return isNaN(t) ? 0 : t;
  };

  const toggleSelectNotification = (id: string) => {
    setSelectedNotifications(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const notifications = [
    ...orders.map(order => ({
      id: `order-${order.id}`,
      type: 'order' as const,
      title: 'New order received',
      body: `#${order.orderNumber || order.id} from ${order.customerName}. Total: ${getFormattedPrice(order.total)}`,
      time: at(order.date),
      actionLabel: 'View order',
      actionLink: '/admin/orders',
      unread: order.unread ?? true,
      onClick: () => markOrderAsRead(order.id)
    })),
    ...allUsers.map(user => ({
      id: `user-${user.id}`,
      type: 'user' as const,
      title: 'New customer sign-up',
      body: `${user.name} just joined Kuisoko.`,
      time: at(user.registrationDate),
      actionLabel: 'View user',
      actionLink: '/admin/users',
      unread: user.unread ?? true,
      onClick: () => markUserAsRead(user.id)
    })),
    ...reviewNotifications.map(review => ({
      id: `review-${review.id}`,
      type: 'review' as const,
      title: 'New product review',
      body: `${review.userName} rated "${review.productName}" ${review.rating}★${review.comment ? `: "${review.comment}"` : ''}`,
      time: at(review.date),
      actionLabel: 'View review',
      actionLink: `/product/${review.productId}`,
      unread: review.unread ?? true,
      onClick: () => markReviewAsRead(review.id)
    })),
    ...subscriberNotifications.map(subscriber => ({
      id: `subscriber-${subscriber.id}`,
      type: 'subscriber' as const,
      title: 'New newsletter subscriber',
      body: `${subscriber.email} joined the inner circle.`,
      time: at(subscriber.subscribedAt),
      actionLabel: 'Send announcement',
      actionLink: '/admin/settings/business-notifications',
      unread: subscriber.unread ?? true,
      onClick: () => markSubscriberAsRead(subscriber.id)
    })),
    ...orders.filter(order => order.riderStopAlertAt).map(order => ({
      id: `rider-stop-${order.id}`,
      type: 'rider-stopped' as const,
      title: order.riderName ? `${order.riderName} stopped sharing location` : 'Rider stopped sharing location',
      body: `${order.riderName || 'The rider'} stopped sharing their location for #${order.orderNumber || order.id} before it was delivered.`,
      time: at(order.riderStopAlertAt),
      actionLabel: 'View order',
      actionLink: '/admin/orders',
      unread: order.riderStopAlertUnread ?? false,
      onClick: () => markRiderStopAlertAsRead(order.id)
    })),
    ...orders.filter(order => order.deliveryConfirmedAt).map(order => ({
      id: `delivered-${order.id}`,
      type: 'delivered' as const,
      title: 'Order delivered',
      body: `#${order.orderNumber || order.id} for ${order.customerName} was delivered by ${order.riderName || 'the rider'}. Total: ${getFormattedPrice(order.total)}.`,
      time: at(order.deliveryConfirmedAt),
      actionLabel: 'View order',
      actionLink: '/admin/orders',
      unread: order.deliveryConfirmedUnread ?? false,
      onClick: () => markDeliveryConfirmedAsRead(order.id)
    })),
    // Composed live from current stock, not a stored event - there's nothing to "mark read" here,
    // it simply stops appearing once the admin restocks the product above the threshold (or
    // reappears if it dips low again later, even after being dismissed once - an accepted
    // limitation shared with how dismissal works for every other notification type here).
    ...products.filter(product => product.stock < LOW_STOCK_THRESHOLD).map(product => ({
      id: `low-stock-${product.id}`,
      type: 'low-stock' as const,
      title: product.stock <= 0 ? 'Out of stock' : 'Low stock',
      body: product.stock <= 0
        ? `"${product.name}" is out of stock.`
        : `"${product.name}" has only ${product.stock} left in stock.`,
      time: 0,
      actionLabel: 'Manage stock',
      actionLink: '/admin/products',
      unread: true,
      onClick: () => {}
    })),
    ...returnRequestNotifications.map(rr => ({
      id: `return-request-${rr.id}`,
      type: 'return-request' as const,
      title: rr.status === 'pending' ? 'New return request' : `Return request ${rr.status === 'approved' ? 'approved' : 'rejected'}`,
      body: `${rr.customerName} on #${rr.orderNumber}: "${rr.reason}"`,
      time: at(rr.requestedAt),
      actionLabel: 'View request',
      actionLink: '/admin/returns',
      unread: rr.unread,
      onClick: () => markReturnRequestAsRead(rr.id)
    }))
  ].filter(n => !hiddenNotificationIds.includes(n.id))
   // Newest first, by when each event actually happened.
   .sort((a, b) => b.time - a.time);


  type Notif = (typeof notifications)[number];

  const unreadCount = notifications.filter(n => n.unread).length;

  // Time-stamped events form the timeline; low-stock alerts are live state with no arrival time,
  // so they sit in their own section underneath instead of being mixed into the timeline.
  const timed = notifications.filter(n => n.type !== 'low-stock' && (!showUnreadOnly || n.unread));
  const stockAlerts = notifications.filter(n => n.type === 'low-stock');

  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = startOfToday.getTime() - 86_400_000;
  const startOfWeek = startOfToday.getTime() - 6 * 86_400_000;
  const groupLabel = (t: number) =>
    t >= startOfToday.getTime() ? 'Today'
      : t >= startOfYesterday ? 'Yesterday'
      : t >= startOfWeek ? 'This week'
      : t > 0 ? 'Earlier' : 'Undated';
  const groups: { label: string; items: Notif[] }[] = [];
  timed.forEach(n => {
    const label = groupLabel(n.time);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(n);
    else groups.push({ label, items: [n] });
  });

  /** "Just now", "5m ago", "3h ago", "Yesterday 14:05", "Mon 09:12", "12 Nov". */
  const timeLabel = (t: number) => {
    if (!t) return '';
    const d = new Date(t);
    const mins = Math.floor((Date.now() - t) / 60000);
    const hhmm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    if (t >= startOfToday.getTime()) return `${Math.floor(mins / 60)}h ago`;
    if (t >= startOfYesterday) return `Yesterday ${hhmm}`;
    if (t >= startOfWeek) return `${d.toLocaleDateString([], { weekday: 'short' })} ${hhmm}`;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  };

  const open = (n: Notif) => {
    n.onClick();
    navigate(n.actionLink);
    onClose();
  };

  const handleDeleteSelected = () => {
    bulkHideNotifications(selectedNotifications);
    setSelectedNotifications([]);
    setSelectMode(false);
  };

  const renderItem = (n: Notif) => {
    const style = NOTIFICATION_STYLES[n.type];
    const Icon = style.icon;
    const selected = selectedNotifications.includes(n.id);
    return (
      <li key={n.id} className="group relative">
        <div
          role="button"
          tabIndex={0}
          onClick={() => (selectMode ? toggleSelectNotification(n.id) : open(n))}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectMode ? toggleSelectNotification(n.id) : open(n); } }}
          className={cx(
            'flex gap-3 px-4 sm:px-5 py-3.5 cursor-pointer transition-colors outline-none focus-visible:bg-slate-50 dark:focus-visible:bg-slate-800/60',
            selected ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : n.unread ? 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
          )}
        >
          {n.unread && !selectMode && <span className="absolute left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-emerald-500" aria-label="Unread" />}
          {selectMode && (
            <input
              type="checkbox"
              checked={selected}
              onChange={() => toggleSelectNotification(n.id)}
              onClick={(e) => e.stopPropagation()}
              className="mt-2.5 shrink-0 h-4 w-4 rounded accent-emerald-600"
              aria-label={`Select: ${n.title}`}
            />
          )}
          <span className={cx('w-9 h-9 rounded-full flex items-center justify-center shrink-0', style.bg, style.text)}>
            <Icon size={16} />
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <p className={cx('text-sm truncate', n.unread ? 'font-semibold text-slate-900 dark:text-white' : 'font-medium text-slate-600 dark:text-slate-300')}>{n.title}</p>
              {n.time > 0 && (
                <time className={cx('text-[11px] whitespace-nowrap shrink-0 tabular-nums', n.unread ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-400')} title={new Date(n.time).toLocaleString()}>
                  {timeLabel(n.time)}
                </time>
              )}
            </div>
            <p className={cx('text-xs mt-0.5 line-clamp-2 leading-relaxed', n.unread ? 'text-slate-600 dark:text-slate-300' : 'text-slate-500 dark:text-slate-400')}>{n.body}</p>
            <span className="inline-flex items-center gap-0.5 mt-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 group-hover:underline">
              {n.actionLabel} <ChevronRight size={13} />
            </span>
          </div>
        </div>
        {!selectMode && (
          <button
            onClick={() => hideNotification(n.id)}
            className="absolute right-3 bottom-2.5 p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity"
            aria-label={`Dismiss: ${n.title}`}
            title="Dismiss"
          >
            <X size={14} />
          </button>
        )}
      </li>
    );
  };

  return (
    <>
      {/* Backdrop - click anywhere outside the panel to dismiss it */}
      <motion.div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px] z-40"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
      />

      {/* Sliding sidebar - enters from the right edge, exits back off-screen to the right */}
      <motion.div
        className="fixed inset-y-0 right-0 w-full sm:max-w-md bg-slate-50 dark:bg-slate-950 border-l border-slate-200 dark:border-slate-800 shadow-2xl z-50 flex flex-col"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'tween', duration: 0.3, ease: 'easeInOut' }}
        role="dialog"
        aria-label="Notifications"
      >
        {/* Header: title + close on their own row, so the close button is never squeezed out. */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex justify-between items-start gap-3 px-4 sm:px-5 pt-4">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Notifications</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {unreadCount > 0 ? `${unreadCount} unread · newest first` : 'You’re all caught up · newest first'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
              aria-label="Close notifications"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 flex-wrap">
            <SegmentedControl
              size="sm"
              value={showUnreadOnly ? 'unread' : 'all'}
              onChange={(v) => setShowUnreadOnly(v === 'unread')}
              options={[
                { value: 'all', label: 'All' },
                { value: 'unread', label: <>Unread{unreadCount ? <span className="ml-1 tabular-nums text-emerald-600 dark:text-emerald-400">{unreadCount}</span> : null}</> },
              ]}
            />
            <div className="flex items-center gap-1">
              {selectMode ? (
                <>
                  <button
                    onClick={handleDeleteSelected}
                    disabled={selectedNotifications.length === 0}
                    className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 transition-colors"
                  >
                    <Trash2 size={14} /> Dismiss {selectedNotifications.length || ''}
                  </button>
                  <button
                    onClick={() => { setSelectMode(false); setSelectedNotifications([]); }}
                    className="h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Done
                  </button>
                </>
              ) : (
                <>
                  {unreadCount > 0 && (
                    <button
                      onClick={markAllNotificationsAsRead}
                      className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
                    >
                      <CheckCheck size={14} /> Mark all read
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      onClick={() => setSelectMode(true)}
                      className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <ListChecks size={14} /> Select
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {timed.length === 0 && stockAlerts.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-400 mb-4">
              <BellOff size={24} />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{showUnreadOnly ? 'No unread notifications' : 'You’re all caught up'}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[240px]">New orders, returns, reviews and sign-ups will show up here as they happen.</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {groups.map(g => (
              <section key={g.label}>
                <h3 className="sticky top-0 z-10 px-4 sm:px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur">
                  {g.label}
                </h3>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
                  {g.items.map(renderItem)}
                </ul>
              </section>
            ))}
            {timed.length === 0 && showUnreadOnly && (
              <p className="px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">No unread notifications.</p>
            )}
            {stockAlerts.length > 0 && (
              <section>
                <h3 className="sticky top-0 z-10 px-4 sm:px-5 py-2 text-[11px] font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-400 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur flex items-center gap-1.5">
                  <AlertTriangle size={12} /> Stock alerts · {stockAlerts.length}
                </h3>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
                  {stockAlerts.map(renderItem)}
                </ul>
              </section>
            )}
          </div>
        )}

        {/* A labeled close bar pinned to the bottom - the small corner X has been reported as hard
            to find on some phones, so every viewer gets an unmissable, text-labeled way out. */}
        <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:hidden">
          <button
            onClick={onClose}
            className="w-full flex items-center justify-center gap-2 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-medium text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            <X size={16} /> Close
          </button>
        </div>
      </motion.div>
    </>
  );
};

export default NotificationPanel;
