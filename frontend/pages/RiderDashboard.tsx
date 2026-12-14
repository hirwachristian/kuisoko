import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bike, LogOut, MapPin, Phone, Package, LocateFixed, Navigation, KeyRound, CheckCircle2, History, Moon, Sun, Clock, ChevronRight, Info, Loader2, RefreshCw, BellRing, AlertTriangle, X } from 'lucide-react';
import { playNotificationSound } from '../utils';
import KuISOKOLogoSVG from '../components/KuISOKOLogoSVG';
import { useAppContext } from '../context/AppContext';
import { usePolling } from '../hooks/usePolling';
import { apiFetch, ApiError } from '../api';
import DeliveryMap, { MapPoint } from '../components/DeliveryMap';

interface ReassignedNotice {
  id: string;
  orderNumber: string;
  reassignedAt: string;
  newRiderName: string | null;
}

interface RiderOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  deliveryPhoneNumber: string;
  deliveryStreetAddress: string;
  deliveryCityTown: string;
  deliveryDistrict: string;
  deliveryAdditionalInfo: string | null;
  destination: MapPoint | null;
  acceptedAt: string | null;
  items?: RiderOrderItem[];
}

interface RiderOrderItem {
  name: string;
  image: string | null;
  quantity: number;
  selectedColor: string | null;
  selectedSize: string | null;
}

type ReportReason = 'customer_unreachable' | 'wrong_address' | 'customer_refused' | 'package_issue' | 'other';
const REPORT_REASONS: ReportReason[] = ['customer_unreachable', 'wrong_address', 'customer_refused', 'package_issue', 'other'];

// Straight-line distance in km between two points
function distanceKm(a: MapPoint, b: MapPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// Roads aren't straight and Kigali traffic is slow: assume ~30% extra distance at ~22 km/h on a moto
const estimateMinutes = (km: number) => Math.max(1, Math.round(((km * 1.3) / 22) * 60));

interface RiderHistoryOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  deliveryStreetAddress: string;
  deliveryCityTown: string;
  deliveryDistrict: string;
  deliveredAt: string | null;
}

// Throttles how often a moving rider's phone actually POSTs a new position
const LOCATION_POST_THROTTLE_MS = 5000;

const RiderDashboard: React.FC = () => {
  const { user, token, logout, t, showToast, theme, toggleTheme } = useAppContext();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<RiderOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSharing, setIsSharing] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [riderPosition, setRiderPosition] = useState<MapPoint | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [activeTab, setActiveTab] = useState<'active' | 'history'>('active');
  const [history, setHistory] = useState<RiderHistoryOrder[] | null>(null);
  const [isHistoryLoading, setIsHistoryLoading] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef(0);
  const shownReassignmentIdsRef = useRef<Set<string>>(new Set());
  const knownOrderIdsRef = useRef<Set<string> | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [newAlertCount, setNewAlertCount] = useState(0);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>('customer_unreachable');
  const [reportNote, setReportNote] = useState('');
  const [isReporting, setIsReporting] = useState(false);

  // Sound + vibration when the admin assigns something new (not on the first load)
  const announceNewOrders = (fetched: RiderOrder[]) => {
    const known = knownOrderIdsRef.current;
    knownOrderIdsRef.current = new Set(fetched.map((o) => o.id));
    if (!known) return;
    const fresh = fetched.filter((o) => !known.has(o.id)).length;
    if (!fresh) return;
    playNotificationSound();
    navigator.vibrate?.([200, 100, 200]);
    setNewAlertCount(fresh);
  };

  const fetchOrders = () => {
    return apiFetch<{ orders: RiderOrder[] }>('/riders/me/orders', {}, token)
      .then(({ orders: fetched }) => {
        announceNewOrders(fetched);
        setOrders(fetched);
        setLastUpdated(Date.now());
      })
      .catch((e) => console.error('Could not load assigned deliveries:', e))
      .finally(() => setIsLoading(false));
  };

  const refreshNow = async () => {
    setIsRefreshing(true);
    await fetchOrders();
    setIsRefreshing(false);
  };

  // Keeps "updated x min ago" honest
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // The new-delivery banner hides itself after a while
  useEffect(() => {
    if (!newAlertCount) return;
    const id = window.setTimeout(() => setNewAlertCount(0), 10000);
    return () => window.clearTimeout(id);
  }, [newAlertCount]);

  useEffect(() => {
    if (!user || user.role !== 'rider') return;
    fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, token]);

  // Keeps the assigned-deliveries list fresh on its own
  usePolling(() => {
    if (!user || user.role !== 'rider') return;
    fetchOrders();
  }, 15000);

  // A short-lived, server-side "this was just taken from you" feed
  usePolling(() => {
    if (!user || user.role !== 'rider') return;
    apiFetch<{ notices: ReassignedNotice[] }>('/riders/me/reassigned-notices', {}, token)
      .then(({ notices }) => {
        for (const notice of notices) {
          if (shownReassignmentIdsRef.current.has(notice.id)) continue;
          shownReassignmentIdsRef.current.add(notice.id);
          showToast(
            t('rider_order_reassigned_away', { orderNumber: notice.orderNumber, name: notice.newRiderName || t('rider_another_rider') }),
            'info'
          );
        }
      })
      .catch((e) => console.error('Could not check reassignment notices:', e));
  }, 15000);

  // Loaded up front for the "delivered" count, and again after each completed delivery
  useEffect(() => {
    if (history !== null || !user || user.role !== 'rider') return;
    setIsHistoryLoading(true);
    apiFetch<{ orders: RiderHistoryOrder[] }>('/riders/me/history', {}, token)
      .then(({ orders: fetched }) => setHistory(fetched))
      .catch((e) => console.error('Could not load delivery history:', e))
      .finally(() => setIsHistoryLoading(false));
  }, [history, user, token]);

  const postLocation = (lat: number, lng: number) => {
    apiFetch('/riders/me/location', {
      method: 'POST',
      body: JSON.stringify({ lat, lng }),
    }, token).catch((e) => console.error('Could not send location:', e));
  };

  // Tells the backend sharing has paused
  const notifyStoppedSharing = () => {
    apiFetch('/riders/me/stop-sharing', { method: 'POST', keepalive: true }, token)
      .catch((e) => console.error('Could not notify stop-sharing:', e));
  };

  const stopSharing = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      notifyStoppedSharing();
    }
    setIsSharing(false);
  };

  const startSharing = () => {
    if (!navigator.geolocation) {
      setGeoError(t('rider_location_unsupported'));
      return;
    }
    setGeoError(null);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        // Updating the on-screen map isn't throttled
        setRiderPosition({ lat: position.coords.latitude, lng: position.coords.longitude });
        const now = Date.now();
        if (now - lastSentAtRef.current < LOCATION_POST_THROTTLE_MS) return;
        lastSentAtRef.current = now;
        postLocation(position.coords.latitude, position.coords.longitude);
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError(t('rider_location_permission_denied'));
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setGeoError(t('rider_location_unavailable'));
        } else {
          setGeoError(t('rider_location_error'));
        }
        stopSharing();
      },
      { enableHighAccuracy: true, maximumAge: 10000 }
    );
    setIsSharing(true);
  };

  const toggleSharing = () => {
    if (isSharing) stopSharing();
    else startSharing();
  };

  // Stop the browser's GPS watch if the rider navigates away within the app while sharing
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
    };
  }, []);

  // A component-unmount cleanup isn't reliably run when the tab/app is actually closed
  useEffect(() => {
    const handlePageHide = () => {
      if (watchIdRef.current !== null) notifyStoppedSharing();
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAccept = async (orderId: string) => {
    setAcceptingId(orderId);
    try {
      await apiFetch(`/riders/me/orders/${orderId}/accept`, { method: 'POST' }, token);
      await fetchOrders();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not accept this delivery.', 'error');
    } finally {
      setAcceptingId(null);
    }
  };

  const handleVerifyDelivery = async (orderId: string) => {
    if (!verifyCode.trim()) return;
    setIsVerifying(true);
    setVerifyError(null);
    try {
      await apiFetch(`/riders/me/orders/${orderId}/verify-delivery`, {
        method: 'POST',
        body: JSON.stringify({ code: verifyCode.trim() }),
      }, token);
      showToast(t('rider_delivery_confirmed'), 'success');
      setVerifyCode('');
      setHistory(null); // invalidate - the just-completed delivery should show up next time History is opened
      await fetchOrders();
    } catch (e) {
      setVerifyError(e instanceof ApiError ? e.message : 'Could not verify this code.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleReport = async (orderId: string) => {
    setIsReporting(true);
    try {
      await apiFetch(`/riders/me/orders/${orderId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reportReason, note: reportNote.trim() || undefined }),
      }, token);
      showToast(t('rider_report_sent'), 'success');
      setReportOpen(false);
      setReportNote('');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : t('auth_something_wrong_retry'), 'error');
    } finally {
      setIsReporting(false);
    }
  };

  if (!user || user.role !== 'rider') {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50 text-slate-900 px-4 text-center">
        {t('rider_unauthorized')}{' '}
        <Link to="/signin" className="text-emerald-600 underline ml-1">{t('nav_sign_in')}</Link>.
      </div>
    );
  }

  const currentOrder = orders.find((o) => o.acceptedAt) ?? null;
  const queuedOrders = orders.filter((o) => o.id !== currentOrder?.id);
  const firstName = user.name?.split(' ')[0] || user.name;
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(new Date(now));
  const dayMs = 86400000;
  const deliveredToday = history ? history.filter((o) => o.deliveredAt && startOfDay(new Date(o.deliveredAt)) === today).length : null;
  const historyGroups = (() => {
    const groups: { label: string; orders: RiderHistoryOrder[] }[] = [
      { label: t('rider_group_today'), orders: [] },
      { label: t('rider_group_yesterday'), orders: [] },
      { label: t('rider_group_week'), orders: [] },
      { label: t('rider_group_earlier'), orders: [] },
    ];
    for (const order of history ?? []) {
      const day = order.deliveredAt ? startOfDay(new Date(order.deliveredAt)) : 0;
      const idx = day === today ? 0 : day === today - dayMs ? 1 : day > today - 7 * dayMs ? 2 : 3;
      groups[idx].orders.push(order);
    }
    return groups.filter((g) => g.orders.length);
  })();
  const minutesAgo = lastUpdated ? Math.floor((now - lastUpdated) / 60000) : null;
  const updatedLabel = minutesAgo === null ? '' : minutesAgo < 1 ? t('rider_updated_just_now') : t('rider_updated_minutes', { minutes: minutesAgo });
  const itemCount = (o: RiderOrder) => (o.items ?? []).reduce((sum, item) => sum + item.quantity, 0);
  const itemsLabel = (o: RiderOrder) => t('rider_items_count', { count: itemCount(o) });
  const variantLabel = (item: RiderOrderItem) => [item.selectedColor, item.selectedSize].filter(Boolean).join(' · ');
  const fullAddress = (o: { deliveryStreetAddress: string; deliveryCityTown: string; deliveryDistrict: string }) =>
    [o.deliveryStreetAddress, o.deliveryCityTown, o.deliveryDistrict].filter(Boolean).join(', ');
  const initials = (name: string) => name.split(' ').map((part) => part[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

  const card = 'bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/70 dark:border-slate-800 shadow-sm shadow-slate-200/40 dark:shadow-none';

  const tabs: { id: 'active' | 'history'; label: string; icon: React.ElementType; count?: number }[] = [
    { id: 'active', label: t('rider_tab_active'), icon: Bike, count: orders.length },
    { id: 'history', label: t('rider_tab_history'), icon: History },
  ];

  const stats = [
    { label: t('rider_stat_active'), value: String(orders.length), icon: Package },
    { label: t('rider_stat_queued'), value: String(currentOrder ? queuedOrders.length : 0), icon: Clock },
    { label: t('rider_stat_today'), value: deliveredToday === null ? '–' : String(deliveredToday), icon: CheckCircle2 },
  ];

  const steps = [t('rider_step_accepted'), t('rider_step_on_the_way'), t('rider_step_delivered')];
  const stepIndex = isSharing ? 1 : 0;

  const distance = currentOrder?.destination && riderPosition ? distanceKm(riderPosition, currentOrder.destination) : null;

  const packageList = (o: RiderOrder, compact = false) =>
    o.items && o.items.length > 0 ? (
      compact ? (
        <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
          <div className="flex -space-x-2 shrink-0">
            {o.items.slice(0, 3).map((item, i) => (
              item.image
                ? <img key={i} src={item.image} alt="" className="w-7 h-7 rounded-lg object-cover ring-2 ring-white dark:ring-slate-900 bg-slate-100" />
                : <span key={i} className="w-7 h-7 rounded-lg ring-2 ring-white dark:ring-slate-900 bg-slate-100 dark:bg-slate-800 flex items-center justify-center"><Package size={13} className="text-slate-400" /></span>
            ))}
          </div>
          <span className="min-w-0 truncate">
            <span className="font-semibold">{itemsLabel(o)}</span>
            <span className="text-slate-400 dark:text-slate-500"> · {o.items.map((item) => item.name).join(', ')}</span>
          </span>
        </div>
      ) : (
        <div className="rounded-xl ring-1 ring-slate-200 dark:ring-slate-700 overflow-hidden">
          <p className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 dark:bg-slate-950/60 text-xs font-bold text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5"><Package size={14} /> {t('rider_package')}</span>
            <span className="text-slate-400 dark:text-slate-500">{itemsLabel(o)}</span>
          </p>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {o.items.map((item, i) => (
              <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
                {item.image
                  ? <img src={item.image} alt="" className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0" />
                  : <span className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0"><Package size={16} className="text-slate-400" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate">{item.name}</p>
                  {variantLabel(item) && <p className="text-xs text-slate-500 dark:text-slate-400">{variantLabel(item)}</p>}
                </div>
                <span className="shrink-0 text-sm font-black text-slate-700 dark:text-slate-200">×{item.quantity}</span>
              </li>
            ))}
          </ul>
        </div>
      )
    ) : null;

  const loadingSkeleton = (
    <div className="space-y-3">
      {[0, 1].map((i) => (
        <div key={i} className={`${card} p-5 animate-pulse`}>
          <div className="h-4 w-1/3 rounded bg-slate-100 dark:bg-slate-800" />
          <div className="h-3 w-2/3 rounded bg-slate-100 dark:bg-slate-800 mt-3" />
          <div className="h-10 w-full rounded-xl bg-slate-100 dark:bg-slate-800 mt-4" />
        </div>
      ))}
    </div>
  );

  const sectionTitle = (title: string, extra?: React.ReactNode) => (
    <div className="flex items-center justify-between mb-3">
      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{title}</h2>
      {extra}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-emerald-50">
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200/70 dark:border-slate-800">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3 px-4 sm:px-6 h-16">
          <div className="flex items-center gap-2.5 min-w-0">
            <KuISOKOLogoSVG className="h-9 w-auto rounded-full bg-white shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-black leading-tight truncate">{t('rider_dashboard_title')}</p>
              <p className={`flex items-center gap-1.5 text-[11px] font-semibold leading-tight mt-0.5 ${isSharing ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>
                <span className="relative flex h-2 w-2">
                  {isSharing && <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />}
                  <span className={`relative inline-flex h-2 w-2 rounded-full ${isSharing ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                </span>
                {isSharing ? t('rider_status_live') : t('rider_status_offline')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={toggleTheme}
              aria-label={t('rider_toggle_theme')}
              className="w-9 h-9 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              onClick={() => { stopSharing(); logout(); navigate('/'); }}
              aria-label={t('dashboard_logout')}
              className="flex items-center gap-1.5 h-9 px-3 rounded-xl text-sm font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-300 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 transition-colors"
            >
              <LogOut size={16} /> <span className="hidden sm:inline">{t('dashboard_logout')}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 via-emerald-700 to-emerald-800 text-white p-5 sm:p-6 shadow-lg shadow-emerald-700/20">
          <div className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-14 -right-2 w-32 h-32 rounded-full bg-white/5" />
          <div className="relative flex items-center gap-3">
            {user.profileImage ? (
              <img src={user.profileImage} alt="" className="w-12 h-12 rounded-full object-cover ring-2 ring-white/40" />
            ) : (
              <span className="w-12 h-12 rounded-full bg-white/15 ring-2 ring-white/30 flex items-center justify-center text-lg font-black">
                {initials(user.name || 'R')}
              </span>
            )}
            <div className="min-w-0">
              <p className="text-emerald-100 text-xs font-semibold">{t('rider_greeting_sub')}</p>
              <p className="text-xl font-black truncate">{t('rider_greeting', { name: firstName })}</p>
            </div>
          </div>
          <div className="relative grid grid-cols-3 gap-2 sm:gap-3 mt-5">
            {stats.map(({ label, value, icon: Icon }) => (
              <div key={label} className="rounded-xl bg-white/10 ring-1 ring-white/15 px-3 py-2.5">
                <Icon size={15} className="text-emerald-200" />
                <p className="text-xl font-black mt-1 leading-none">{value}</p>
                <p className="text-[11px] text-emerald-100 font-semibold mt-1 truncate">{label}</p>
              </div>
            ))}
          </div>
        </section>

        {newAlertCount > 0 && (
          <button
            onClick={() => { setActiveTab('active'); setNewAlertCount(0); }}
            className="w-full flex items-center gap-3 rounded-2xl bg-orange-500 text-white px-4 py-3 text-left shadow-lg shadow-orange-500/25 animate-[pulse_1.5s_ease-in-out_2]"
          >
            <span className="shrink-0 w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
              <BellRing size={18} />
            </span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-black">
                {newAlertCount === 1 ? t('rider_new_delivery_alert') : t('rider_new_deliveries_alert', { count: newAlertCount })}
              </span>
              <span className="block text-xs text-orange-100">{t('rider_new_delivery_alert_sub')}</span>
            </span>
            <X size={16} className="shrink-0 text-orange-100" />
          </button>
        )}

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/60 dark:bg-slate-800/70">
          {tabs.map(({ id, label, icon: Icon, count }) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-bold transition-all ${
                activeTab === id
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon size={16} /> {label}
              {!!count && (
                <span className={`min-w-5 h-5 px-1.5 rounded-full text-[11px] leading-5 ${activeTab === id ? 'bg-emerald-600 text-white' : 'bg-slate-300/70 text-slate-600 dark:bg-slate-700 dark:text-slate-300'}`}>
                  {count}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeTab === 'active' && lastUpdated && (
          <div className="flex items-center justify-between -mt-3 text-xs text-slate-400 dark:text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> {updatedLabel}
            </span>
            <button
              onClick={refreshNow}
              disabled={isRefreshing}
              className="flex items-center gap-1.5 font-semibold text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-400 disabled:opacity-60"
            >
              <RefreshCw size={13} className={isRefreshing ? 'animate-spin' : ''} /> {t('rider_refresh')}
            </button>
          </div>
        )}

        {activeTab === 'history' ? (
          <section>
            {sectionTitle(t('rider_history_title'))}
            {isHistoryLoading && !history ? (
              loadingSkeleton
            ) : !history || history.length === 0 ? (
              <div className={`${card} p-10 text-center`}>
                <span className="mx-auto w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center mb-3">
                  <History size={24} className="text-slate-400" />
                </span>
                <p className="font-bold">{t('rider_history_empty')}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('rider_history_empty_sub')}</p>
              </div>
            ) : (
              <div className="space-y-5">
                {historyGroups.map((group) => (
                  <div key={group.label}>
                    <p className="flex items-center justify-between text-xs font-semibold text-slate-400 dark:text-slate-500 mb-2 px-1">
                      <span>{group.label}</span>
                      <span>{t('rider_group_count', { count: group.orders.length })}</span>
                    </p>
                    <ul className={`${card} divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden`}>
                      {group.orders.map((order) => (
                        <li key={order.id} className="flex items-center gap-3 px-4 py-3.5">
                          <span className="shrink-0 w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400 flex items-center justify-center">
                            <CheckCircle2 size={18} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-3">
                              <p className="font-bold text-sm truncate">{order.customerName}</p>
                              {order.deliveredAt && (
                                <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0">
                                  {startOfDay(new Date(order.deliveredAt)) >= today - dayMs
                                    ? new Date(order.deliveredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                                    : new Date(order.deliveredAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              <span className="font-semibold text-slate-600 dark:text-slate-300">#{order.orderNumber}</span> · {fullAddress(order)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : currentOrder ? (
          <>
            <section>
              {sectionTitle(t('rider_current_delivery'), (
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-full">
                  #{currentOrder.orderNumber}
                </span>
              ))}
              <div className={`${card} overflow-hidden`}>
                <div className="px-5 pt-5">
                  <ol className="flex items-center">
                    {steps.map((label, i) => (
                      <li key={label} className="flex-1 flex items-center last:flex-none">
                        <div className="flex flex-col items-center gap-1.5">
                          <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black ${
                            i < stepIndex ? 'bg-emerald-600 text-white'
                              : i === stepIndex ? 'bg-emerald-600 text-white ring-4 ring-emerald-100 dark:ring-emerald-500/20'
                              : 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                          }`}>
                            {i < stepIndex ? <CheckCircle2 size={14} /> : i + 1}
                          </span>
                          <span className={`text-[11px] font-semibold whitespace-nowrap ${i <= stepIndex ? 'text-slate-700 dark:text-slate-200' : 'text-slate-400 dark:text-slate-500'}`}>{label}</span>
                        </div>
                        {i < steps.length - 1 && (
                          <span className={`flex-1 h-0.5 mx-2 mb-5 rounded ${i < stepIndex ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
                        )}
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="shrink-0 w-11 h-11 rounded-full bg-gradient-to-br from-orange-400 to-orange-500 text-white flex items-center justify-center font-black">
                      {initials(currentOrder.customerName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('rider_customer')}</p>
                      <p className="font-bold truncate">{currentOrder.customerName}</p>
                    </div>
                    <a
                      href={`tel:${currentOrder.deliveryPhoneNumber}`}
                      aria-label={t('rider_call_customer')}
                      className="shrink-0 w-11 h-11 rounded-full bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:hover:bg-emerald-500/20 flex items-center justify-center transition-colors"
                    >
                      <Phone size={18} />
                    </a>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 p-3.5">
                    <MapPin size={18} className="shrink-0 mt-0.5 text-orange-500" />
                    <div className="min-w-0 text-sm">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">{fullAddress(currentOrder)}</p>
                      {currentOrder.deliveryAdditionalInfo && (
                        <p className="flex items-start gap-1.5 text-slate-500 dark:text-slate-400 mt-1">
                          <Info size={13} className="shrink-0 mt-0.5" /> {currentOrder.deliveryAdditionalInfo}
                        </p>
                      )}
                      <a href={`tel:${currentOrder.deliveryPhoneNumber}`} className="inline-block text-emerald-700 dark:text-emerald-400 font-semibold mt-1">
                        {currentOrder.deliveryPhoneNumber}
                      </a>
                    </div>
                  </div>

                  {packageList(currentOrder)}

                  <div className={`flex items-center gap-3 rounded-xl p-3.5 ring-1 transition-colors ${isSharing ? 'bg-emerald-50 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/30' : 'bg-white ring-slate-200 dark:bg-slate-900 dark:ring-slate-700'}`}>
                    <span className={`shrink-0 w-10 h-10 rounded-xl flex items-center justify-center ${isSharing ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>
                      <LocateFixed size={18} className={isSharing ? 'animate-pulse' : ''} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold">{t('rider_share_location_title')}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('rider_share_location_subtitle')}</p>
                    </div>
                    <button
                      role="switch"
                      aria-checked={isSharing}
                      aria-label={isSharing ? t('rider_stop_sharing') : t('rider_start_sharing')}
                      onClick={toggleSharing}
                      className={`shrink-0 relative w-12 h-7 rounded-full transition-colors ${isSharing ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow transition-transform ${isSharing ? 'translate-x-5' : ''}`} />
                    </button>
                  </div>
                  {geoError && <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2">{geoError}</p>}

                  {distance !== null && (
                    <div className="flex items-center gap-3 rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 px-4 py-3">
                      <Navigation size={18} className="shrink-0 text-emerald-400 dark:text-emerald-600" />
                      {distance < 0.15 ? (
                        <p className="text-sm font-bold">{t('rider_arrived')}</p>
                      ) : (
                        <p className="text-sm">
                          <span className="font-black text-base">{distance < 1 ? `${Math.round(distance * 1000)} m` : `${distance.toFixed(1)} km`}</span>
                          <span className="opacity-70"> · {t('rider_eta_minutes', { minutes: estimateMinutes(distance) })}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {riderPosition ? (
                    <DeliveryMap
                      livePosition={riderPosition}
                      isLive={isSharing}
                      destination={currentOrder.destination}
                      className="w-full h-56 rounded-xl overflow-hidden ring-1 ring-slate-200 dark:ring-slate-800"
                    />
                  ) : (
                    <div className="h-28 rounded-xl border-2 border-dashed border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center text-center px-6">
                      <Navigation size={20} className="text-slate-300 dark:text-slate-600 mb-1.5" />
                      <p className="text-xs text-slate-500 dark:text-slate-400">{t('rider_start_sharing_to_navigate')}</p>
                    </div>
                  )}

                  {currentOrder.destination && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${currentOrder.destination.lat},${currentOrder.destination.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 py-3 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white transition-colors"
                    >
                      <Navigation size={16} /> {t('rider_open_in_maps')}
                    </a>
                  )}

                  <button
                    onClick={() => setReportOpen(true)}
                    className="w-full flex items-center justify-center gap-1.5 text-xs font-bold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
                  >
                    <AlertTriangle size={14} /> {t('rider_report_button')}
                  </button>
                </div>

                <div className="p-5 bg-slate-50/80 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800">
                  <label htmlFor="rider-verify-code" className="flex items-center gap-1.5 text-sm font-bold mb-1">
                    <KeyRound size={15} className="text-emerald-600 dark:text-emerald-400" /> {t('rider_verify_code_label')}
                  </label>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">{t('rider_verify_code_placeholder')}</p>
                  <div className="flex gap-2">
                    <input
                      id="rider-verify-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      value={verifyCode}
                      onChange={(e) => { setVerifyCode(e.target.value); setVerifyError(null); }}
                      placeholder="• • • •"
                      className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-lg font-black tracking-[0.4em] text-center text-slate-900 dark:text-emerald-100 outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15"
                    />
                    <button
                      onClick={() => handleVerifyDelivery(currentOrder.id)}
                      disabled={isVerifying || !verifyCode.trim()}
                      className="shrink-0 flex items-center gap-1.5 px-4 sm:px-5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow-sm shadow-emerald-600/30 transition-colors disabled:opacity-50 disabled:shadow-none"
                    >
                      {isVerifying ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      {t('rider_verify_code_button')}
                    </button>
                  </div>
                  {verifyError && <p className="text-xs text-rose-600 dark:text-rose-400 mt-2">{verifyError}</p>}
                </div>
              </div>
            </section>

            {queuedOrders.length > 0 && (
              <section>
                {sectionTitle(t('rider_up_next'))}
                <ul className={`${card} divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden`}>
                  {queuedOrders.map((order, i) => (
                    <li key={order.id} className="flex items-center gap-3 px-4 py-3.5">
                      <span className="shrink-0 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center text-xs font-black">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold truncate">{order.customerName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">#{order.orderNumber} · {order.deliveryDistrict}{order.items?.length ? ` · ${itemsLabel(order)}` : ''}</p>
                      </div>
                      <ChevronRight size={16} className="text-slate-300 dark:text-slate-600" />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        ) : (
          <section>
            {sectionTitle(t('rider_active_deliveries'))}
            {isLoading ? (
              loadingSkeleton
            ) : orders.length === 0 ? (
              <div className={`${card} p-10 text-center`}>
                <span className="mx-auto w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 flex items-center justify-center mb-3">
                  <Package size={24} className="text-emerald-600 dark:text-emerald-400" />
                </span>
                <p className="font-bold">{t('rider_no_deliveries')}</p>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('rider_no_deliveries_sub')}</p>
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => (
                  <article key={order.id} className={`${card} p-4 sm:p-5`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="shrink-0 w-11 h-11 rounded-xl bg-orange-50 text-orange-500 dark:bg-orange-500/10 dark:text-orange-400 flex items-center justify-center">
                          <Package size={20} />
                        </span>
                        <div className="min-w-0">
                          <p className="font-bold truncate">{order.customerName}</p>
                          <p className="text-xs font-semibold text-slate-400 dark:text-slate-500">#{order.orderNumber}</p>
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-bold uppercase tracking-wide text-orange-600 bg-orange-50 dark:text-orange-300 dark:bg-orange-500/10 px-2 py-1 rounded-full">
                        {t('rider_new_badge')}
                      </span>
                    </div>
                    <div className="mt-4 space-y-2 text-sm">
                      <p className="flex items-start gap-2 text-slate-600 dark:text-slate-300">
                        <MapPin size={15} className="shrink-0 mt-0.5 text-slate-400" />
                        <span>
                          {fullAddress(order)}
                          {order.deliveryAdditionalInfo && <span className="block text-xs text-slate-400 dark:text-slate-500 mt-0.5">{order.deliveryAdditionalInfo}</span>}
                        </span>
                      </p>
                      <a href={`tel:${order.deliveryPhoneNumber}`} className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-semibold">
                        <Phone size={15} className="shrink-0" /> {order.deliveryPhoneNumber}
                      </a>
                    </div>
                    {order.items && order.items.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">{packageList(order, true)}</div>
                    )}
                    <button
                      onClick={() => handleAccept(order.id)}
                      disabled={acceptingId === order.id}
                      className="w-full mt-4 flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow-sm shadow-emerald-600/30 transition-colors active:scale-[0.99] disabled:opacity-50"
                    >
                      {acceptingId === order.id ? <Loader2 size={16} className="animate-spin" /> : <Bike size={16} />}
                      {t('rider_accept_delivery')}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      {reportOpen && currentOrder && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-sm p-0 sm:p-4" onClick={() => !isReporting && setReportOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rider-report-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="rider-report-title" className="text-lg font-black">{t('rider_report_title')}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{t('rider_report_sub', { orderNumber: currentOrder.orderNumber })}</p>
              </div>
              <button onClick={() => setReportOpen(false)} aria-label={t('rider_report_cancel')} className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X size={18} />
              </button>
            </div>
            <div className="mt-4 space-y-2">
              {REPORT_REASONS.map((reason) => (
                <label
                  key={reason}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-3 ring-1 cursor-pointer transition-colors ${
                    reportReason === reason ? 'ring-2 ring-emerald-500 bg-emerald-50 dark:bg-emerald-500/10' : 'ring-slate-200 dark:ring-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <input type="radio" name="report-reason" value={reason} checked={reportReason === reason} onChange={() => setReportReason(reason)} className="accent-emerald-600" />
                  <span className="text-sm font-semibold">{t(`rider_report_reason_${reason}`)}</span>
                </label>
              ))}
            </div>
            <textarea
              value={reportNote}
              onChange={(e) => setReportNote(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder={t('rider_report_note_placeholder')}
              className="mt-3 w-full px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 resize-none"
            />
            <div className="mt-4 flex gap-2">
              <button onClick={() => setReportOpen(false)} disabled={isReporting} className="flex-1 py-3 rounded-xl text-sm font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 dark:text-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700">
                {t('rider_report_cancel')}
              </button>
              <button
                onClick={() => handleReport(currentOrder.id)}
                disabled={isReporting}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-60"
              >
                {isReporting && <Loader2 size={16} className="animate-spin" />} {t('rider_report_send')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RiderDashboard;
