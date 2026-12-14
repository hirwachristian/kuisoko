import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Radio, PackageCheck, Clock, RefreshCw, Phone, Mail, MapPin, AlertTriangle, UserPlus, Navigation, Inbox, Search } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { usePolling } from '../hooks/usePolling';
import { apiFetch } from '../api';
import RidersMap, { RiderMapPoint } from '../components/admin/RidersMap';
import { PageHeader, PageBody, Card, CardHeader, Button, Badge, EmptyState, StatCard, SegmentedControl, selectClass, cx } from '../components/admin/ui';

interface RiderDelivery {
  id: string;
  orderNumber: string;
  customerName: string;
  district: string;
  acceptedAt: string | null;
  arrivedAt: string | null;
}

interface RiderOverview {
  id: string;
  name: string;
  email: string;
  phoneNumber: string | null;
  profileImage: string | null;
  isActive: boolean;
  lastActiveAt: string | null;
  isSharing: boolean;
  location: { lat: number; lng: number; updatedAt: string } | null;
  deliveredToday: number;
  deliveredTotal: number;
  openReports: number;
  deliveries: RiderDelivery[];
}

type Filter = 'all' | 'live' | 'busy' | 'offline';

// A rider counts as live only if they're sharing and the last fix is fresh
const LIVE_WINDOW_MS = 3 * 60 * 1000;

function timeAgo(iso: string | null, now: number): string {
  if (!iso) return 'never';
  const mins = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const initials = (name: string) => name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

const AdminRiders: React.FC = () => {
  const { token, orders, assignRider, showToast } = useAppContext();
  const [riders, setRiders] = useState<RiderOverview[] | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [assigning, setAssigning] = useState<string | null>(null);

  const load = async () => {
    try {
      const { riders: fetched } = await apiFetch<{ riders: RiderOverview[] }>('/riders', {}, token);
      setRiders(fetched);
      setNow(Date.now());
    } catch (e) {
      console.error('Could not load riders:', e);
      setRiders((prev) => prev ?? []);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  usePolling(load, 15000);

  const refresh = async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  };

  const isLive = (r: RiderOverview) =>
    r.isSharing && !!r.location && now - new Date(r.location.updatedAt).getTime() < LIVE_WINDOW_MS;

  const waiting = useMemo(
    () => orders
      .filter((o) => !o.riderId && (o.status === 'Processing' || o.status === 'Shipped'))
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()),
    [orders]
  );

  const list = riders ?? [];
  const liveCount = list.filter(isLive).length;
  const busyCount = list.filter((r) => r.deliveries.length > 0).length;
  const deliveredToday = list.reduce((sum, r) => sum + r.deliveredToday, 0);

  const filtered = list.filter((r) => {
    if (filter === 'live' && !isLive(r)) return false;
    if (filter === 'busy' && r.deliveries.length === 0) return false;
    if (filter === 'offline' && isLive(r)) return false;
    const q = query.trim().toLowerCase();
    return !q || [r.name, r.email, r.phoneNumber ?? ''].some((v) => v.toLowerCase().includes(q));
  });

  const mapPoints: RiderMapPoint[] = list
    .filter((r) => r.location)
    .map((r) => ({
      id: r.id,
      name: r.name,
      lat: r.location!.lat,
      lng: r.location!.lng,
      isLive: isLive(r),
      label: `${r.name} · ${r.deliveries.length ? `${r.deliveries.length} on board` : 'no deliveries'} · ${timeAgo(r.location!.updatedAt, now)}`,
    }));

  const handleAssign = async (orderId: string, riderId: string) => {
    if (!riderId) return;
    setAssigning(orderId);
    const ok = await assignRider(orderId, riderId);
    setAssigning(null);
    if (ok) {
      showToast('Rider assigned.', 'success');
      load();
    }
  };

  const deliveryState = (d: RiderDelivery) =>
    d.arrivedAt ? { label: 'At address', tone: 'violet' as const }
      : d.acceptedAt ? { label: 'On the way', tone: 'green' as const }
      : { label: 'Not accepted yet', tone: 'amber' as const };

  return (
    <>
      <PageHeader
        title="Riders"
        description={riders ? `${list.length} rider${list.length === 1 ? '' : 's'} · ${liveCount} live now` : 'Loading…'}
        actions={
          <>
            <Button icon={RefreshCw} onClick={refresh} disabled={isRefreshing} className={isRefreshing ? '[&>svg]:animate-spin' : ''}>Refresh</Button>
            <Link to="/admin/users" className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors">
              <UserPlus size={16} /> Add rider
            </Link>
          </>
        }
      />
      <PageBody>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <StatCard label="Live now" value={liveCount} icon={Radio} hint={`of ${list.length} riders`} />
          <StatCard label="On a delivery" value={busyCount} icon={Bike} hint={`${list.reduce((s, r) => s + r.deliveries.length, 0)} parcels on the road`} />
          <StatCard label="Waiting for a rider" value={waiting.length} icon={Clock} hint="Processing or shipped, unassigned" />
          <StatCard label="Delivered today" value={deliveredToday} icon={PackageCheck} hint="Confirmed with the customer's code" />
        </div>

        <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
          <Card className="lg:col-span-2 overflow-hidden">
            <CardHeader
              title="Live map"
              description="Riders who have shared their location. Faded markers are the last known spot."
              actions={
                <div className="hidden sm:flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Live</span>
                  <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-slate-400" /> Offline</span>
                </div>
              }
            />
            <div className="relative">
              <RidersMap riders={mapPoints} selectedId={selectedId} className="h-[360px] sm:h-[420px] w-full z-0" />
              {riders && mapPoints.length === 0 && (
                <div className="absolute inset-0 z-[400] flex items-center justify-center bg-white/70 dark:bg-slate-900/70 backdrop-blur-[1px]">
                  <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2"><Navigation size={16} /> No rider has shared a location yet</p>
                </div>
              )}
            </div>
          </Card>

          <Card className="flex flex-col">
            <CardHeader title="Waiting for a rider" description={waiting.length ? `${waiting.length} order${waiting.length === 1 ? '' : 's'} need assigning` : 'Every active order has a rider'} />
            {waiting.length === 0 ? (
              <EmptyState icon={Inbox} title="All caught up" description="New orders will show up here until you assign them." />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto max-h-[420px]">
                {waiting.map((order) => (
                  <li key={order.id} className="px-4 sm:px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{order.customerName}</p>
                      <Badge tone={order.status === 'Shipped' ? 'blue' : 'amber'}>{order.status}</Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                      <span className="font-medium">#{order.orderNumber || order.id.slice(0, 8)}</span>
                      <span>·</span>
                      <MapPin size={11} /> {order.deliveryAddress?.district || '—'}
                    </p>
                    <select
                      defaultValue=""
                      disabled={assigning === order.id || list.length === 0}
                      onChange={(e) => handleAssign(order.id, e.target.value)}
                      className={cx(selectClass, 'w-full mt-2 h-8 text-xs')}
                      aria-label={`Assign a rider to order ${order.orderNumber || order.id}`}
                    >
                      <option value="" disabled>{list.length ? 'Assign a rider…' : 'No riders yet'}</option>
                      {list.filter((r) => r.isActive).map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}{isLive(r) ? ' · live' : ''}{r.deliveries.length ? ` · ${r.deliveries.length} on board` : ' · free'}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card>
          <CardHeader
            title="All riders"
            description="Click a rider to find them on the map."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <label className="relative">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search riders"
                    className="h-8 w-40 sm:w-48 pl-8 pr-3 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border-0 outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                  />
                </label>
                <SegmentedControl
                  size="sm"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: 'all', label: `All ${list.length}` },
                    { value: 'live', label: `Live ${liveCount}` },
                    { value: 'busy', label: `Busy ${busyCount}` },
                    { value: 'offline', label: 'Offline' },
                  ]}
                />
              </div>
            }
          />
          {!riders ? (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 p-4 sm:p-5">
              {[0, 1, 2].map((i) => <div key={i} className="h-48 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />)}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Bike}
              title={list.length ? 'No riders match this filter' : 'No riders yet'}
              description={list.length ? undefined : 'Create a user with the Rider role to start assigning deliveries.'}
              action={!list.length ? <Link to="/admin/users" className="text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:underline">Go to Users</Link> : undefined}
            />
          ) : (
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4 p-4 sm:p-5">
              {filtered.map((rider) => {
                const live = isLive(rider);
                const selected = rider.id === selectedId;
                return (
                  <article
                    key={rider.id}
                    onClick={() => rider.location && setSelectedId(rider.id)}
                    className={cx(
                      'rounded-xl border p-4 flex flex-col gap-3 transition-all',
                      rider.location && 'cursor-pointer hover:shadow-md hover:-translate-y-0.5',
                      selected ? 'border-orange-400 ring-2 ring-orange-200 dark:ring-orange-500/30' : 'border-slate-200/80 dark:border-slate-800',
                      !rider.isActive && 'opacity-60'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div className="relative shrink-0">
                        {rider.profileImage ? (
                          <img src={rider.profileImage} alt="" className="w-11 h-11 rounded-full object-cover" />
                        ) : (
                          <span className="w-11 h-11 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center text-sm font-bold">
                            {initials(rider.name)}
                          </span>
                        )}
                        <span className={cx('absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full ring-2 ring-white dark:ring-slate-900', live ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600')} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-slate-900 dark:text-white truncate">{rider.name}</p>
                          {!rider.isActive && <Badge tone="red">Deactivated</Badge>}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {live ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">Live · updated {timeAgo(rider.location!.updatedAt, now)}</span>
                          ) : rider.location ? (
                            <>Last location {timeAgo(rider.location.updatedAt, now)}</>
                          ) : (
                            <>Last seen {timeAgo(rider.lastActiveAt, now)}</>
                          )}
                        </p>
                      </div>
                      {rider.openReports > 0 && (
                        <Link
                          to="/admin/enquiries"
                          onClick={(e) => e.stopPropagation()}
                          title="Unread delivery problem reports"
                          className="shrink-0 flex items-center gap-1 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-500/10 dark:text-rose-400 px-2 py-1 rounded-full hover:bg-rose-100"
                        >
                          <AlertTriangle size={12} /> {rider.openReports}
                        </Link>
                      )}
                    </div>

                    <div className="flex-1">
                      {rider.deliveries.length === 0 ? (
                        <p className="text-xs text-slate-400 dark:text-slate-500 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5">Free · no deliveries assigned</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {rider.deliveries.map((d) => {
                            const state = deliveryState(d);
                            return (
                              <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">{d.customerName}</p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">#{d.orderNumber} · {d.district}</p>
                                </div>
                                <Badge tone={state.tone} dot>{state.label}</Badge>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex gap-4 text-xs">
                        <span><span className="font-bold text-slate-900 dark:text-white">{rider.deliveredToday}</span> <span className="text-slate-500 dark:text-slate-400">today</span></span>
                        <span><span className="font-bold text-slate-900 dark:text-white">{rider.deliveredTotal}</span> <span className="text-slate-500 dark:text-slate-400">all time</span></span>
                      </div>
                      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                        {rider.phoneNumber && (
                          <a href={`tel:${rider.phoneNumber}`} title={rider.phoneNumber} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400">
                            <Phone size={15} />
                          </a>
                        )}
                        <a href={`mailto:${rider.email}`} title={rider.email} className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-400">
                          <Mail size={15} />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Card>
      </PageBody>
    </>
  );
};

export default AdminRiders;
