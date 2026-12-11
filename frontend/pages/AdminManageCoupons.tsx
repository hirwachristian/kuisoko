import React, { useState, useEffect, useMemo } from 'react';
import { Ticket, Trash2, Plus, X, Copy, Check, CalendarClock, ShoppingBag, Users } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { apiFetch, ApiError } from '../api';
import { Coupon } from '../types';
import ConfirmationModal from '../components/ConfirmationModal';
import { PageHeader, PageBody, Card, Button, Badge, EmptyState, Tone, cx } from '../components/admin/ui';

type CouponState = 'active' | 'paused' | 'expired' | 'used-up';

const STATE_META: Record<CouponState, { label: string; tone: Tone }> = {
  active: { label: 'Active', tone: 'green' },
  paused: { label: 'Paused', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'red' },
  'used-up': { label: 'Used up', tone: 'amber' },
};

/** What a shopper would experience right now if they typed this code at checkout. */
const couponState = (c: Coupon): CouponState => {
  if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) return 'expired';
  if (c.usageLimit !== null && c.usageCount >= c.usageLimit) return 'used-up';
  if (!c.isActive) return 'paused';
  return 'active';
};

const FILTERS: { value: 'all' | CouponState; label: string }[] = [
  { value: 'all', label: 'All coupons' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'used-up', label: 'Used up' },
  { value: 'expired', label: 'Expired' },
];

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric' });

/** Human countdown for an upcoming expiry: "in 3 days", "today". */
const expiresIn = (iso: string) => {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 30) return `in ${days} days`;
  return null;
};

const inputClass =
  'w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 transition-colors';
const labelClass = 'block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5';
const hintClass = 'mt-1 text-xs text-slate-400';

const AdminManageCoupons: React.FC = () => {
  const { token, showToast, getFormattedPrice } = useAppContext();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | CouponState>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [discountValue, setDiscountValue] = useState('');
  const [minOrderAmount, setMinOrderAmount] = useState('');
  const [usageLimit, setUsageLimit] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [couponToDelete, setCouponToDelete] = useState<Coupon | null>(null);

  const fetchCoupons = async () => {
    try {
      const { coupons: fetched } = await apiFetch<{ coupons: Coupon[] }>('/coupons', {}, token);
      setCoupons(fetched);
    } catch (e) {
      console.error('Error fetching coupons:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    const c: Record<'all' | CouponState, number> = { all: coupons.length, active: 0, paused: 0, expired: 0, 'used-up': 0 };
    coupons.forEach(x => { c[couponState(x)] += 1; });
    return c;
  }, [coupons]);
  const totalRedemptions = useMemo(() => coupons.reduce((sum, c) => sum + Number(c.usageCount || 0), 0), [coupons]);
  const visibleCoupons = filter === 'all' ? coupons : coupons.filter(c => couponState(c) === filter);

  const resetForm = () => {
    setCode('');
    setDiscountType('percentage');
    setDiscountValue('');
    setMinOrderAmount('');
    setUsageLimit('');
    setExpiresAt('');
    setFormError(null);
  };

  const openForm = () => { resetForm(); setShowForm(true); };

  const handleCreate = async () => {
    setFormError(null);
    const value = parseFloat(discountValue);
    if (!code.trim()) return setFormError('Code is required.');
    if (isNaN(value) || value <= 0) return setFormError('Discount value must be greater than 0.');
    if (discountType === 'percentage' && value > 100) return setFormError('A percentage discount cannot exceed 100.');

    setIsCreating(true);
    try {
      const { coupon } = await apiFetch<{ coupon: Coupon }>('/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: code.trim(),
          discountType,
          discountValue: value,
          minOrderAmount: minOrderAmount ? parseFloat(minOrderAmount) : 0,
          usageLimit: usageLimit ? parseInt(usageLimit, 10) : null,
          // The picked day is the last day the code works: it expires at the end of that day, Kigali time.
          expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:59+02:00`).toISOString() : null,
        }),
      }, token);
      setCoupons(prev => [coupon, ...prev]);
      showToast(`Coupon "${coupon.code}" created.`, 'success');
      resetForm();
      setShowForm(false);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'Could not create coupon.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleToggleActive = async (coupon: Coupon) => {
    try {
      const { coupon: updated } = await apiFetch<{ coupon: Coupon }>(`/coupons/${coupon.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !coupon.isActive }),
      }, token);
      setCoupons(prev => prev.map(c => (c.id === coupon.id ? updated : c)));
      showToast(`Coupon "${coupon.code}" ${updated.isActive ? 'switched on' : 'paused'}.`, updated.isActive ? 'success' : 'info');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not update coupon.', 'error');
    }
  };

  const confirmDelete = async () => {
    const coupon = couponToDelete;
    setCouponToDelete(null);
    if (!coupon) return;
    try {
      await apiFetch(`/coupons/${coupon.id}`, { method: 'DELETE' }, token);
      setCoupons(prev => prev.filter(c => c.id !== coupon.id));
      showToast(`Coupon "${coupon.code}" deleted.`, 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not delete coupon.', 'error');
    }
  };

  const copyCode = async (coupon: Coupon) => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      setCopiedId(coupon.id);
      setTimeout(() => setCopiedId(id => (id === coupon.id ? null : id)), 1500);
    } catch {
      showToast('Could not copy the code.', 'error');
    }
  };

  const discountLabel = (type: 'percentage' | 'fixed', value: number) =>
    type === 'percentage' ? `${Number(value)}% off` : `${getFormattedPrice(Number(value))} off`;

  // Plain-language summary of the coupon being typed, shown under the form.
  const previewValue = parseFloat(discountValue);
  const previewText = !isNaN(previewValue) && previewValue > 0
    ? [
        `Shoppers get ${discountLabel(discountType, previewValue)}`,
        parseFloat(minOrderAmount) > 0 ? `on orders of ${getFormattedPrice(parseFloat(minOrderAmount))} or more` : 'on any order',
        usageLimit ? `· first ${parseInt(usageLimit, 10)} uses only` : '',
        expiresAt ? `· until ${shortDate(`${expiresAt}T12:00:00+02:00`)}` : '',
      ].filter(Boolean).join(' ')
    : null;

  return (
    <>
      <PageHeader
        title="Coupons"
        description={`${counts.active} active of ${counts.all} · used ${totalRedemptions} time${totalRedemptions === 1 ? '' : 's'} at checkout`}
        actions={<Button variant="primary" icon={Plus} onClick={openForm}>New coupon</Button>}
      >
        <div className="-mb-5 flex gap-1 overflow-x-auto no-scrollbar">
          {FILTERS.map(f => {
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={cx(
                  'relative flex items-center gap-2 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {f.label}
                <span className={cx(
                  'min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums',
                  active ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                )}>
                  {counts[f.value]}
                </span>
                {active && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-emerald-600" />}
              </button>
            );
          })}
        </div>
      </PageHeader>

      <PageBody>
        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i} className="h-48 animate-pulse"><span className="sr-only">Loading coupons</span></Card>
            ))}
          </div>
        ) : visibleCoupons.length === 0 ? (
          <Card>
            <EmptyState
              icon={Ticket}
              title={coupons.length === 0 ? 'No coupons yet' : 'No coupons in this view'}
              description={coupons.length === 0
                ? 'Create a promo code customers can enter at checkout, e.g. 10% off for new shoppers.'
                : 'Pick another tab to see the rest of your coupons.'}
              action={coupons.length === 0
                ? <Button variant="primary" icon={Plus} onClick={openForm}>New coupon</Button>
                : <Button size="sm" onClick={() => setFilter('all')}>Show all coupons</Button>}
            />
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleCoupons.map(coupon => {
              const state = couponState(coupon);
              const limit = coupon.usageLimit;
              const used = Number(coupon.usageCount || 0);
              const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
              const soon = coupon.expiresAt && state !== 'expired' ? expiresIn(coupon.expiresAt) : null;
              return (
                <Card key={coupon.id} className={cx('flex flex-col overflow-hidden', state !== 'active' && 'opacity-80')}>
                  {/* Ticket head: code + discount */}
                  <div className="p-5 pb-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        onClick={() => copyCode(coupon)}
                        className="group inline-flex items-center gap-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 px-2.5 h-8 font-mono text-sm font-semibold tracking-wider text-slate-900 dark:text-white hover:border-emerald-500 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 transition-colors"
                        title="Copy code"
                      >
                        <span className="truncate max-w-[180px]">{coupon.code}</span>
                        {copiedId === coupon.id
                          ? <Check size={14} className="text-emerald-600" />
                          : <Copy size={14} className="text-slate-400 group-hover:text-emerald-600" />}
                      </button>
                      <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                        {discountLabel(coupon.discountType, coupon.discountValue)}
                      </p>
                    </div>
                    <Badge tone={STATE_META[state].tone} dot>{STATE_META[state].label}</Badge>
                  </div>

                  {/* Perforation */}
                  <div className="relative h-0 border-t border-dashed border-slate-200 dark:border-slate-800">
                    <span className="absolute -left-2 -top-2 w-4 h-4 rounded-full bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800" />
                    <span className="absolute -right-2 -top-2 w-4 h-4 rounded-full bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800" />
                  </div>

                  <dl className="p-5 pt-4 flex flex-col gap-2.5 text-sm flex-1">
                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <ShoppingBag size={15} className="text-slate-400 shrink-0" />
                      <dt className="sr-only">Minimum order</dt>
                      <dd>{Number(coupon.minOrderAmount) > 0 ? `Orders from ${getFormattedPrice(Number(coupon.minOrderAmount))}` : 'Any order amount'}</dd>
                    </div>
                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <CalendarClock size={15} className="text-slate-400 shrink-0" />
                      <dt className="sr-only">Expiry</dt>
                      <dd>
                        {coupon.expiresAt
                          ? <>{state === 'expired' ? 'Expired' : 'Ends'} {shortDate(coupon.expiresAt)}{soon && <span className="text-amber-600 dark:text-amber-400"> · {soon}</span>}</>
                          : 'No end date'}
                      </dd>
                    </div>
                    <div className="flex flex-col gap-1.5 text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <Users size={15} className="text-slate-400 shrink-0" />
                        <dt className="sr-only">Usage</dt>
                        <dd>
                          Used <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{used}</span>
                          {limit !== null ? <> of <span className="tabular-nums">{limit}</span></> : ' times · no limit'}
                        </dd>
                      </div>
                      {limit !== null && (
                        <div className="ml-[23px] h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className={cx('h-full rounded-full', pct >= 100 ? 'bg-amber-500' : 'bg-emerald-500')} style={{ width: `${pct}%` }} />
                        </div>
                      )}
                    </div>
                  </dl>

                  <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={coupon.isActive}
                      onClick={() => handleToggleActive(coupon)}
                      className="inline-flex items-center gap-2"
                      title={coupon.isActive ? 'Pause this coupon' : 'Switch this coupon on'}
                    >
                      <span className={cx('relative w-8 h-[18px] rounded-full transition-colors', coupon.isActive ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600')}>
                        <span className={cx('absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-all', coupon.isActive ? 'left-[16px]' : 'left-[2px]')} />
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{coupon.isActive ? 'On' : 'Off'}</span>
                    </button>
                    <button
                      onClick={() => setCouponToDelete(coupon)}
                      className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors"
                      aria-label={`Delete ${coupon.code}`}
                      title="Delete coupon"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </PageBody>

      {showForm && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white pr-10">New coupon</h3>
            <p className="mt-1 mb-5 text-sm text-slate-500 dark:text-slate-400">A promo code shoppers type at checkout.</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="couponCode" className={labelClass}>Code</label>
                <input
                  id="couponCode"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  placeholder="SAVE20"
                  className={cx(inputClass, 'font-mono tracking-wider uppercase')}
                  autoFocus
                />
                <p className={hintClass}>Letters and numbers, no spaces. Keep it short and easy to type.</p>
              </div>

              <div>
                <span className={labelClass}>Discount type</span>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                  {([['percentage', 'Percent'], ['fixed', 'Amount (RWF)']] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setDiscountType(value)}
                      className={cx(
                        'h-8 rounded-md text-sm font-medium transition-all',
                        discountType === value
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label htmlFor="couponValue" className={labelClass}>Discount</label>
                <div className="relative">
                  <input
                    id="couponValue"
                    type="number"
                    min="0"
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder={discountType === 'percentage' ? '20' : '5000'}
                    className={cx(inputClass, 'pr-12')}
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">{discountType === 'percentage' ? '%' : 'RWF'}</span>
                </div>
              </div>

              <div>
                <label htmlFor="couponMin" className={labelClass}>Minimum order <span className="font-normal text-slate-400">(optional)</span></label>
                <div className="relative">
                  <input id="couponMin" type="number" min="0" value={minOrderAmount} onChange={(e) => setMinOrderAmount(e.target.value)} placeholder="0" className={cx(inputClass, 'pr-12')} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">RWF</span>
                </div>
              </div>
              <div>
                <label htmlFor="couponLimit" className={labelClass}>Usage limit <span className="font-normal text-slate-400">(optional)</span></label>
                <input id="couponLimit" type="number" min="1" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="Unlimited" className={inputClass} />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="couponExpiry" className={labelClass}>Last day valid <span className="font-normal text-slate-400">(optional)</span></label>
                <input id="couponExpiry" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} className={inputClass} />
                <p className={hintClass}>The code stops working at midnight after this day.</p>
              </div>
            </div>

            {previewText && (
              <div className="mt-5 flex items-start gap-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900 px-3.5 py-3 text-sm text-emerald-800 dark:text-emerald-200">
                <Ticket size={16} className="mt-0.5 shrink-0" />
                <p>{previewText}.</p>
              </div>
            )}

            {formError && <p className="mt-4 text-sm text-rose-600 dark:text-rose-400">{formError}</p>}

            <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
              <Button variant="primary" onClick={handleCreate} disabled={isCreating}>{isCreating ? 'Creating…' : 'Create coupon'}</Button>
            </div>
            <button
              onClick={() => setShowForm(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={!!couponToDelete}
        onClose={() => setCouponToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete coupon?"
        message={`"${couponToDelete?.code}" will stop working at checkout immediately. This cannot be undone.`}
        confirmButtonText="Delete coupon"
        confirmButtonClass="bg-rose-600 text-white hover:bg-rose-700"
      />
    </>
  );
};

export default AdminManageCoupons;
