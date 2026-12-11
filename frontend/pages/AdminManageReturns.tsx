import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, ChevronLeft, Check, X as XIcon, Mail, Phone, Package, Inbox, CheckCircle2, XCircle } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { apiFetch, ApiError } from '../api';
import { ReturnRequestNotification } from '../types';
import { getInitials } from '../utils';
import { PageHeader, PageBody, Card, Button, Badge, EmptyState, Tone, cx } from '../components/admin/ui';

const LIST_POLL_MS = 15000;

type Status = ReturnRequestNotification['status'];
type Tab = 'pending' | 'approved' | 'rejected' | 'all';

const STATUS_META: Record<Status, { label: string; tone: Tone }> = {
  pending: { label: 'Needs review', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
};

const TABS: { value: Tab; label: string }[] = [
  { value: 'pending', label: 'Needs review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'all', label: 'All' },
];

const fullDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** "5m ago", "3h ago", "2d ago", then a short date. */
const timeAgo = (iso: string) => {
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms)) return '';
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short' });
};

const AdminManageReturns: React.FC = () => {
  const { token, showToast, getFormattedPrice, orders } = useAppContext();
  const [requests, setRequests] = useState<ReturnRequestNotification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchRequests = async () => {
      try {
        const { returnRequests } = await apiFetch<{ returnRequests: ReturnRequestNotification[] }>('/returns', {}, token);
        if (!cancelled) setRequests(returnRequests);
      } catch (e) {
        console.error('Error fetching return requests:', e);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchRequests();
    const interval = setInterval(fetchRequests, LIST_POLL_MS);
    return () => { cancelled = true; clearInterval(interval); };
  }, [token]);

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { pending: 0, approved: 0, rejected: 0, all: requests.length };
    requests.forEach(r => { c[r.status] += 1; });
    return c;
  }, [requests]);

  const visible = useMemo(() => {
    const list = tab === 'all' ? requests : requests.filter(r => r.status === tab);
    return [...list].sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime());
  }, [requests, tab]);

  const handleSelect = async (id: string) => {
    setSelectedId(id);
    setRejectNote('');
    setShowRejectForm(false);
    const wasUnread = requests.find(r => r.id === id)?.unread;
    if (!wasUnread) return;
    setRequests(prev => prev.map(r => (r.id === id ? { ...r, unread: false } : r)));
    try {
      await apiFetch(`/returns/${id}/read`, { method: 'PATCH' }, token);
    } catch (e) {
      console.error('Error marking return request as read:', e);
    }
  };

  const selected = requests.find(r => r.id === selectedId) || null;
  const selectedOrder = selected ? orders.find(o => o.id === selected.orderId) : undefined;

  const handleApprove = async () => {
    if (!selectedId || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const { returnRequest } = await apiFetch<{ returnRequest: ReturnRequestNotification }>(`/returns/${selectedId}/approve`, { method: 'POST' }, token);
      setRequests(prev => prev.map(r => (r.id === selectedId ? returnRequest : r)));
      showToast('Return approved - order marked as Returned and stock restored.', 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not approve the return.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReject = async () => {
    const note = rejectNote.trim();
    if (!note || !selectedId || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const { returnRequest } = await apiFetch<{ returnRequest: ReturnRequestNotification }>(`/returns/${selectedId}/reject`, {
        method: 'POST',
        body: JSON.stringify({ note }),
      }, token);
      setRequests(prev => prev.map(r => (r.id === selectedId ? returnRequest : r)));
      setRejectNote('');
      setShowRejectForm(false);
      showToast('Return rejected.', 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not reject the return.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Returns"
        description={counts.pending
          ? `${counts.pending} request${counts.pending === 1 ? '' : 's'} waiting for your decision · approving marks the order Returned and puts its items back in stock`
          : 'Customers can ask to return Delivered orders. Approving marks the order Returned and puts its items back in stock.'}
      >
        <div className="-mb-5 flex gap-1 overflow-x-auto no-scrollbar">
          {TABS.map(t => {
            const active = tab === t.value;
            return (
              <button
                key={t.value}
                onClick={() => setTab(t.value)}
                className={cx(
                  'relative flex items-center gap-2 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {t.label}
                <span className={cx(
                  'min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums',
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : t.value === 'pending' && counts.pending > 0
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                )}>
                  {counts[t.value]}
                </span>
                {active && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-emerald-600" />}
              </button>
            );
          })}
        </div>
      </PageHeader>

      <PageBody>
        <Card className="overflow-hidden flex h-[calc(100vh_-_230px)] min-h-[520px]">
          {/* Request list */}
          <div className={cx(selectedId ? 'hidden md:flex' : 'flex', 'w-full md:w-80 lg:w-96 flex-col border-r border-slate-100 dark:border-slate-800 shrink-0')}>
            <div className="flex-1 overflow-y-auto">
              {isLoading ? (
                <div className="p-4 space-y-4" aria-label="Loading return requests">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800" />
                      <div className="flex-1 space-y-2"><div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800" /><div className="h-3 w-20 rounded bg-slate-100 dark:bg-slate-800" /></div>
                    </div>
                  ))}
                </div>
              ) : visible.length === 0 ? (
                <EmptyState
                  icon={tab === 'pending' ? CheckCircle2 : Inbox}
                  title={tab === 'pending' ? 'All caught up' : requests.length === 0 ? 'No return requests yet' : 'Nothing here'}
                  description={tab === 'pending'
                    ? 'No return requests are waiting for a decision.'
                    : requests.length === 0 ? 'When a customer asks to return a delivered order, it shows up here.' : 'No requests with this status.'}
                  action={tab !== 'all' && requests.length > 0 ? <Button size="sm" onClick={() => setTab('all')}>View all requests</Button> : undefined}
                />
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visible.map(r => {
                    const active = selectedId === r.id;
                    return (
                      <li key={r.id}>
                        <button
                          onClick={() => handleSelect(r.id)}
                          className={cx(
                            'relative w-full text-left px-4 py-3.5 flex gap-3 transition-colors',
                            active ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          )}
                        >
                          {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-emerald-600" />}
                          <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-xs font-semibold shrink-0">
                            {getInitials(r.customerName)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className={cx('text-sm truncate text-slate-900 dark:text-white', r.unread ? 'font-semibold' : 'font-medium')}>{r.customerName}</span>
                              <span className="text-xs text-slate-400 shrink-0">{timeAgo(r.requestedAt)}</span>
                            </span>
                            <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">#{r.orderNumber} · {getFormattedPrice(r.total)}</span>
                            <span className="flex items-center justify-between gap-2 mt-1.5">
                              <span className="text-xs text-slate-400 truncate">{r.reason}</span>
                              {r.unread
                                ? <span className="shrink-0 w-2 h-2 rounded-full bg-emerald-500" aria-label="Unread" />
                                : tab === 'all' && <Badge tone={STATUS_META[r.status].tone}>{STATUS_META[r.status].label}</Badge>}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Detail */}
          <div className={cx(selectedId ? 'flex' : 'hidden md:flex', 'flex-1 flex-col min-w-0')}>
            {!selected ? (
              <div className="flex-1 flex items-center justify-center bg-slate-50/50 dark:bg-slate-950/30">
                <EmptyState icon={RotateCcw} title="Select a request" description="Pick a return request on the left to read the reason and decide." />
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <button
                    onClick={() => setSelectedId(null)}
                    className="md:hidden -ml-1 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Back to return requests"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">Order #{selected.orderNumber}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">Return requested {fullDate(selected.requestedAt)}</p>
                  </div>
                  <Badge tone={STATUS_META[selected.status].tone} dot>{STATUS_META[selected.status].label}</Badge>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 bg-slate-50/50 dark:bg-slate-950/30">
                  {/* Customer */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold shrink-0">
                        {getInitials(selected.customerName)}
                      </span>
                      <span className="font-medium text-slate-900 dark:text-white truncate">{selected.customerName}</span>
                    </div>
                    {selected.customerEmail && (
                      <a href={`mailto:${selected.customerEmail}`} className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 truncate">
                        <Mail size={14} /> {selected.customerEmail}
                      </a>
                    )}
                    {selectedOrder?.deliveryAddress?.phoneNumber && (
                      <a href={`tel:${selectedOrder.deliveryAddress.phoneNumber}`} className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400">
                        <Phone size={14} /> {selectedOrder.deliveryAddress.phoneNumber}
                      </a>
                    )}
                  </div>

                  {/* Reason */}
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Customer's reason</p>
                    <blockquote className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 border-l-4 border-l-amber-400 rounded-xl p-4 text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
                      {selected.reason}
                    </blockquote>
                  </div>

                  {/* Order */}
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Order</p>
                    <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedOrder?.items?.length ? selectedOrder.items.map(item => (
                        <div key={item.id} className="flex items-center gap-3 p-3">
                          {item.selectedImage || item.images?.[0]
                            ? <img src={item.selectedImage || item.images[0]} alt="" className="w-11 h-11 rounded-lg object-cover bg-slate-100 dark:bg-slate-800 shrink-0" />
                            : <span className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0"><Package size={18} /></span>}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{item.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Qty {item.quantity}{[item.selectedColor, item.selectedSize].filter(Boolean).length ? ` · ${[item.selectedColor, item.selectedSize].filter(Boolean).join(' / ')}` : ''}
                            </p>
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-300 tabular-nums">{getFormattedPrice(item.price * item.quantity)}</p>
                        </div>
                      )) : (
                        <p className="p-3 text-sm text-slate-500 dark:text-slate-400">Order #{selected.orderNumber}</p>
                      )}
                      <div className="flex items-center justify-between p-3 text-sm">
                        <span className="text-slate-500 dark:text-slate-400">Order total</span>
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{getFormattedPrice(selected.total)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Outcome */}
                  {selected.status === 'approved' && (
                    <div className="flex gap-3 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-sm text-emerald-800 dark:text-emerald-200">
                      <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
                      <p>Approved{selected.resolvedAt ? ` ${fullDate(selected.resolvedAt)}` : ''}. The order is marked Returned and its items are back in stock.</p>
                    </div>
                  )}
                  {selected.status === 'rejected' && (
                    <div className="flex gap-3 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-4 text-sm text-rose-800 dark:text-rose-200">
                      <XCircle size={18} className="shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="font-medium">Rejected{selected.resolvedAt ? ` ${fullDate(selected.resolvedAt)}` : ''}</p>
                        {selected.adminNote && <p className="mt-1 whitespace-pre-wrap break-words">Message to the customer: “{selected.adminNote}”</p>}
                      </div>
                    </div>
                  )}
                </div>

                {selected.status === 'pending' && (
                  <div className="p-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
                    {showRejectForm ? (
                      <div className="space-y-3">
                        <label htmlFor="rejectNote" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                          Why are you rejecting it? <span className="font-normal text-slate-400">The customer will see this.</span>
                        </label>
                        <textarea
                          id="rejectNote"
                          rows={3}
                          value={rejectNote}
                          onChange={(e) => setRejectNote(e.target.value)}
                          placeholder="e.g. Returns are only accepted for damaged or wrong items."
                          disabled={isSubmitting}
                          autoFocus
                          className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-400 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-60 resize-none"
                        />
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" onClick={() => { setShowRejectForm(false); setRejectNote(''); }} disabled={isSubmitting}>Cancel</Button>
                          <Button variant="danger" icon={XIcon} onClick={handleReject} disabled={isSubmitting || !rejectNote.trim()}>Reject return</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <p className="text-xs text-slate-500 dark:text-slate-400 flex-1">
                          Approving marks the order Returned and restores stock for its items.
                        </p>
                        <div className="flex gap-2">
                          <Button className="flex-1 sm:flex-none" onClick={() => setShowRejectForm(true)} disabled={isSubmitting}>Reject…</Button>
                          <Button className="flex-1 sm:flex-none" variant="primary" icon={Check} onClick={handleApprove} disabled={isSubmitting}>
                            {isSubmitting ? 'Approving…' : 'Approve return'}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      </PageBody>
    </>
  );
};

export default AdminManageReturns;
