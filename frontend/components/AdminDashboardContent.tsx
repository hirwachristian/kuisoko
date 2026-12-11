import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from 'recharts';
import {
  Users, Package, RefreshCw, FileText, Printer, Wallet, ShoppingBag, ArrowRight, Clock, AlertTriangle,
  PackageX, RotateCcw, Mail, MessageCircle, CheckCircle2, Boxes, TrendingUp,
} from 'lucide-react';
import { ORDER_STATUS_COLORS } from '../constants';
import { useAppContext } from '../context/AppContext';
import { apiFetch } from '../api';
import { getStockLevel } from '../utils';
import KuISOKOLogoSVG from './KuISOKOLogoSVG';
import AdminPagination from './AdminPagination';
import {
  PageHeader, PageBody, Card, CardHeader, Button, SegmentedControl, StatCard, Badge, OrderStatusBadge,
  PaymentStatusBadge, EmptyState, ORDER_STATUS_HEX, selectClass, th, td, theadRow, tbodyClass, trHover, cx,
} from './admin/ui';

const SPARKLINE_DAYS = 14;
const REVENUE_CHART_DAYS = 30;

/** Buckets dated records into a fixed-length array of daily totals, oldest to newest, ending
 * today - used to build each stat card's real sparkline from actual timestamps rather than
 * fabricated data. `value` defaults to 1 per record (a count); pass it for a sum (e.g. revenue). */
function buildDailySeries(records: { date: string; value?: number }[], days = SPARKLINE_DAYS): number[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const series = new Array(days).fill(0);
  for (const r of records) {
    const d = new Date(r.date);
    if (isNaN(d.getTime())) continue;
    d.setHours(0, 0, 0, 0);
    const diffDays = Math.round((today.getTime() - d.getTime()) / 86400000);
    const idx = days - 1 - diffDays;
    if (idx >= 0 && idx < days) series[idx] += r.value ?? 1;
  }
  return series;
}

/** Percent change between the second half and first half of a daily series - a simple, honest
 * "this period vs. the one before it" comparison. Returns null when there's no earlier-half
 * baseline to compare against, rather than showing a misleading/infinite percentage. */
function computeTrendPercent(series: number[]): number | null {
  const half = Math.floor(series.length / 2);
  const recent = series.slice(half).reduce((a, b) => a + b, 0);
  const prior = series.slice(0, half).reduce((a, b) => a + b, 0);
  if (prior === 0) return null;
  return ((recent - prior) / prior) * 100;
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

const shortDate = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export const AdminDashboardContent: React.FC = () => {
  const {
    user, token, categories, products, orders, getFormattedPrice, categoryHierarchy, theme,
    unreadReturnRequestCount, enquiryUnreadCount, chatAdminUnreadCount,
  } = useAppContext();
  const isDark = theme === 'dark';
  // Full records (not just a count) so the Customers card can draw a real signups-over-time
  // sparkline from `registrationDate`, the same way the Orders/Revenue cards do from `orders`.
  const [userRecords, setUserRecords] = useState<{ registrationDate?: string }[] | null>(null);
  const totalUsers = userRecords?.length ?? null;
  // Inventory - stock-level filter (out/low/in, mirroring getStockLevel's 4 tiers with medium+high
  // collapsed into "In stock" for a restock-focused view), an optional category filter, and paging.
  const [inventoryStockFilter, setInventoryStockFilter] = useState<'all' | 'out' | 'low' | 'in'>('all');
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState<string>('all');
  const [inventoryPage, setInventoryPage] = useState(1);
  const [timeRange, setTimeRange] = useState<'all' | 'thisMonth' | 'custom'>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [dateError, setDateError] = useState<string | null>(null);

  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  useEffect(() => {
    const mql = window.matchMedia('(max-width: 639px)');
    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    if (timeRange === 'custom' && startDate && endDate && new Date(startDate) > new Date(endDate)) {
      setDateError('Start date cannot be after end date.');
    } else {
      setDateError(null);
    }
  }, [timeRange, startDate, endDate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { users } = await apiFetch<{ users: { registrationDate?: string }[] }>('/users', {}, token);
        if (!cancelled) setUserRecords(users);
      } catch (e) {
        console.error('Error fetching user count:', e);
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  // Renders the hidden #website-report-content-for-pdf node (see JSX below) to a PDF and saves it -
  // same html2pdf.js pattern already used for order invoices in AdminManageOrders.tsx.
  const handleGenerateReport = () => {
    const element = document.getElementById('website-report-content-for-pdf');
    if (!element) return;
    import('html2pdf.js').then((html2pdf) => {
      const opt = {
        margin: 0.5,
        filename: `KuISOKO-Store-Report-${new Date().toISOString().slice(0, 10)}.pdf`,
        image: { type: 'jpeg' as const, quality: 0.98 },
        html2canvas: { scale: 2 },
        jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' as const },
      };
      html2pdf.default().set(opt).from(element as HTMLElement).save();
    });
  };

  // Collapses getStockLevel's 4 tiers (out/low/medium/high) into the 3 an admin actually restocks
  // against - "medium" and "high" both just mean "don't worry about this one yet".
  const inventoryStockTier = (stock: number): 'out' | 'low' | 'in' => {
    const level = getStockLevel(stock);
    return level === 'out' ? 'out' : level === 'low' ? 'low' : 'in';
  };

  const INVENTORY_PER_PAGE = 8;
  const filteredInventory = useMemo(() => {
    return products.filter((p) => {
      if (inventoryStockFilter !== 'all' && inventoryStockTier(p.stock) !== inventoryStockFilter) return false;
      if (inventoryCategoryFilter !== 'all' && p.category !== inventoryCategoryFilter) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, inventoryStockFilter, inventoryCategoryFilter]);
  const inventoryTotalPages = Math.max(1, Math.ceil(filteredInventory.length / INVENTORY_PER_PAGE));
  const paginatedInventory = filteredInventory.slice((inventoryPage - 1) * INVENTORY_PER_PAGE, inventoryPage * INVENTORY_PER_PAGE);
  // A changed filter starts a fresh browse rather than landing on a now-empty page.
  useEffect(() => {
    setInventoryPage(1);
  }, [inventoryStockFilter, inventoryCategoryFilter]);

  const stockCounts = useMemo(() => {
    const scoped = inventoryCategoryFilter === 'all' ? products : products.filter((p) => p.category === inventoryCategoryFilter);
    const counts = { all: scoped.length, in: 0, low: 0, out: 0 };
    for (const p of scoped) counts[inventoryStockTier(p.stock)]++;
    return counts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, inventoryCategoryFilter]);

  const lowStockCount = useMemo(() => products.filter((p) => inventoryStockTier(p.stock) === 'low').length, [products]); // eslint-disable-line react-hooks/exhaustive-deps
  const outOfStockCount = useMemo(() => products.filter((p) => inventoryStockTier(p.stock) === 'out').length, [products]); // eslint-disable-line react-hooks/exhaustive-deps

  const productsAnalytics = useMemo(() => {
    const totalProducts = products.length;
    const totalStock = products.reduce((sum, p) => sum + p.stock, 0);
    return { totalProducts, totalStock };
  }, [products]);

  const categoriesAnalytics = useMemo(() => {
    const totalCategories = categories.length;
    let totalSubSections = 0;
    for (const cat of categories) totalSubSections += categoryHierarchy[cat]?.length || 0;
    return { totalCategories, totalSubSections };
  }, [categories, categoryHierarchy]);

  // Orders inside the selected time range - drives the Revenue/Orders cards and the status breakdown.
  const rangeOrders = useMemo(() => {
    if (timeRange === 'all') return orders;
    const now = new Date();
    if (timeRange === 'thisMonth') {
      return orders.filter((o) => {
        const d = new Date(o.date);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      });
    }
    if (dateError) return [];
    const start = startDate ? new Date(startDate) : new Date(0);
    const end = endDate ? new Date(endDate) : new Date();
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    return orders.filter((o) => {
      const d = new Date(o.date);
      return d >= start && d <= end;
    });
  }, [orders, timeRange, startDate, endDate, dateError]);

  // Only orders with confirmed payment count as revenue (MTN MoMo/Paypack auto-confirm; manual
  // methods are confirmed by the admin) - so this is money actually received, not just placed.
  const totalRevenue = useMemo(
    () => orders.filter((o) => o.paymentStatus === 'paid').reduce((sum, o) => sum + o.total, 0),
    [orders]
  );
  const rangePaidOrders = useMemo(() => rangeOrders.filter((o) => o.paymentStatus === 'paid'), [rangeOrders]);
  const rangeRevenue = useMemo(() => rangePaidOrders.reduce((s, o) => s + o.total, 0), [rangePaidOrders]);
  const avgOrderValue = rangePaidOrders.length ? rangeRevenue / rangePaidOrders.length : 0;

  // Real day-by-day series for the KPI sparklines and "vs previous 7 days" comparisons.
  const usersDailySeries = useMemo(
    () => buildDailySeries((userRecords ?? []).filter((u) => u.registrationDate).map((u) => ({ date: u.registrationDate! }))),
    [userRecords]
  );
  const ordersDailySeries = useMemo(() => buildDailySeries(orders.map((o) => ({ date: o.date }))), [orders]);
  const revenueDailySeries = useMemo(
    () => buildDailySeries(orders.filter((o) => o.paymentStatus === 'paid').map((o) => ({ date: o.date, value: o.total }))),
    [orders]
  );
  const newUsersThisWeek = usersDailySeries.slice(-7).reduce((a, b) => a + b, 0);

  // Daily paid revenue + order counts for the last 30 days - the main trend chart.
  const revenueChartData = useMemo(() => {
    const revenue = buildDailySeries(
      orders.filter((o) => o.paymentStatus === 'paid').map((o) => ({ date: o.date, value: o.total })),
      REVENUE_CHART_DAYS
    );
    const count = buildDailySeries(orders.map((o) => ({ date: o.date })), REVENUE_CHART_DAYS);
    const today = new Date();
    return revenue.map((value, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (REVENUE_CHART_DAYS - 1 - i));
      return { day: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), revenue: value, orders: count[i] };
    });
  }, [orders]);
  const revenueLast30 = revenueChartData.reduce((s, d) => s + d.revenue, 0);

  // All-time order counts by status, for the PDF report (never time-range filtered).
  const allTimeOrderStatusCounts = useMemo(
    () => Object.keys(ORDER_STATUS_COLORS).map((status) => ({ status, count: orders.filter((o) => o.status === status).length })),
    [orders]
  );
  const rangeStatusCounts = useMemo(
    () => Object.keys(ORDER_STATUS_COLORS)
      .map((status) => ({ status, count: rangeOrders.filter((o) => o.status === status).length }))
      .filter((s) => s.count > 0),
    [rangeOrders]
  );

  // Real revenue per category, derived from actual orders + products.
  const revenueByCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const order of orders) {
      for (const item of order.items) {
        const productId = (item as any).productId ?? item.id;
        const product = products.find((p) => p.id === productId);
        const categoryName = product?.category ?? 'Other';
        totals.set(categoryName, (totals.get(categoryName) ?? 0) + item.price * item.quantity);
      }
    }
    return Array.from(totals.entries())
      .map(([name, value]) => ({ name, value }))
      .filter((e) => e.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [orders, products]);
  const totalPieValue = revenueByCategory.reduce((sum, e) => sum + e.value, 0);

  // Top 5 products by revenue, from actual orders.
  const topProducts = useMemo(() => {
    const totals = new Map<string, { name: string; image?: string; revenue: number; unitsSold: number }>();
    for (const order of orders) {
      for (const item of order.items) {
        const productId = (item as any).productId ?? item.id;
        const key = productId ?? item.name;
        const existing = totals.get(key) ?? { name: item.name, image: (item as any).selectedImage ?? item.images?.[0], revenue: 0, unitsSold: 0 };
        existing.revenue += item.price * item.quantity;
        existing.unitsSold += item.quantity;
        totals.set(key, existing);
      }
    }
    return Array.from(totals.values()).filter((p) => p.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [orders]);

  const productsByCategory = useMemo(
    () => categories.map((cat) => ({ name: cat, count: products.filter((p) => p.category === cat).length })).sort((a, b) => b.count - a.count),
    [categories, products]
  );

  const recentOrders = useMemo(
    () => [...orders].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 6),
    [orders]
  );

  const pendingOrders = orders.filter((o) => o.status === 'Pending').length;
  const attentionItems = [
    { count: pendingOrders, label: 'Orders waiting to be processed', to: '/admin/orders', icon: Clock, tone: 'amber' as const },
    { count: outOfStockCount, label: 'Products out of stock', to: '/admin/products', icon: PackageX, tone: 'red' as const },
    { count: lowStockCount, label: 'Products running low', to: '/admin/products', icon: AlertTriangle, tone: 'amber' as const },
    { count: unreadReturnRequestCount, label: 'Return requests to review', to: '/admin/returns', icon: RotateCcw, tone: 'blue' as const },
    { count: chatAdminUnreadCount, label: 'Unread customer messages', to: '/admin/messages', icon: MessageCircle, tone: 'blue' as const },
    { count: enquiryUnreadCount, label: 'New contact enquiries', to: '/admin/enquiries', icon: Mail, tone: 'blue' as const },
  ].filter((a) => a.count > 0);

  const chart = {
    grid: isDark ? '#1e293b' : '#f1f5f9',
    tick: isDark ? '#64748b' : '#94a3b8',
    tooltipBg: isDark ? '#0f172a' : '#ffffff',
    tooltipBorder: isDark ? '#1e293b' : '#e2e8f0',
    text: isDark ? '#e2e8f0' : '#0f172a',
  };
  const tooltipStyle = {
    borderRadius: 10, border: `1px solid ${chart.tooltipBorder}`, background: chart.tooltipBg,
    boxShadow: '0 8px 24px -8px rgba(15,23,42,0.18)', padding: '8px 12px', fontSize: 12,
  };
  const compactPrice = (n: number) => {
    const formatted = getFormattedPrice(n);
    if (n < 10000) return formatted;
    const short = n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : `${Math.round(n / 1000)}K`;
    return formatted.replace(/[\d.,\s]+$/, '').trim() + ' ' + short;
  };

  const rangeLabel = timeRange === 'all' ? 'all time' : timeRange === 'thisMonth' ? 'this month' : 'selected dates';

  return (
    <>
      {/* Hidden website summary report, rendered to PDF by handleGenerateReport via html2pdf.js -
          same off-screen technique used for order invoices, kept out of the visible layout. */}
      <div style={{ position: 'fixed', top: 0, left: 0, width: '100%', opacity: 0, pointerEvents: 'none' }}>
        <div id="website-report-content-for-pdf" style={{ width: '100%', boxSizing: 'border-box', padding: '32px', color: '#1a1a1a', background: '#ffffff', fontFamily: 'sans-serif' }}>
          <div style={{ marginBottom: '36px' }}>
            <KuISOKOLogoSVG className="h-10 w-auto block" />
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: 900, margin: '0 0 6px' }}>Store Summary Report</h1>
          <p style={{ fontSize: '14px', color: '#666', margin: '0 0 32px' }}>Generated {new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</p>

          {/* breakInside: 'avoid' on each section (and each row) tells html2pdf.js's CSS pagebreak
              mode to push the whole block onto the next page instead of slicing it mid-heading or
              mid-row when it would otherwise straddle a page boundary. */}
          <div style={{ breakInside: 'avoid', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, borderBottom: '2px solid #1a1a1a', paddingBottom: '10px', marginBottom: '16px' }}>Overview</h2>
            <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }}>
              <tbody>
                {[
                  ['Total Users', String(totalUsers ?? '—')],
                  ['Total Products', String(productsAnalytics.totalProducts)],
                  ['Total Stock Across All Products', String(productsAnalytics.totalStock)],
                  ['Total Categories', String(categoriesAnalytics.totalCategories)],
                  ['Total Sub-Sections', String(categoriesAnalytics.totalSubSections)],
                  ['Total Orders', String(orders.length)],
                  ['Total Revenue (confirmed payments)', getFormattedPrice(totalRevenue)],
                ].map(([label, value]) => (
                  <tr key={label} style={{ breakInside: 'avoid' }}>
                    <td style={{ width: '65%', padding: '8px 4px 8px 0', fontSize: '14px', borderBottom: '1px solid #eee', color: '#555', wordBreak: 'break-word', overflowWrap: 'break-word' }}>{label}</td>
                    <td style={{ width: '35%', padding: '8px 0', fontSize: '14px', borderBottom: '1px solid #eee', textAlign: 'right', fontWeight: 700, wordBreak: 'break-word', overflowWrap: 'break-word' }}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ breakInside: 'avoid', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, borderBottom: '2px solid #1a1a1a', paddingBottom: '10px', marginBottom: '16px' }}>Revenue by Category</h2>
            <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ width: '50%', textAlign: 'left', paddingBottom: '8px', fontSize: '13px', borderBottom: '1px solid #ccc' }}>Category</th>
                  <th style={{ width: '25%', textAlign: 'right', paddingBottom: '8px', fontSize: '13px', borderBottom: '1px solid #ccc' }}>Revenue</th>
                  <th style={{ width: '25%', textAlign: 'right', paddingBottom: '8px', fontSize: '13px', borderBottom: '1px solid #ccc' }}>Share</th>
                </tr>
              </thead>
              <tbody>
                {revenueByCategory.length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '10px 0', fontSize: '14px', color: '#888' }}>No revenue recorded yet.</td></tr>
                ) : revenueByCategory.map((c) => (
                  <tr key={c.name} style={{ breakInside: 'avoid' }}>
                    <td style={{ padding: '8px 4px 8px 0', fontSize: '14px', borderBottom: '1px solid #eee', wordBreak: 'break-word', overflowWrap: 'break-word' }}>{c.name}</td>
                    <td style={{ padding: '8px 0', fontSize: '14px', borderBottom: '1px solid #eee', textAlign: 'right', wordBreak: 'break-word' }}>{getFormattedPrice(c.value)}</td>
                    <td style={{ padding: '8px 0', fontSize: '14px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{totalPieValue > 0 ? `${((c.value / totalPieValue) * 100).toFixed(1)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ breakInside: 'avoid', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, borderBottom: '2px solid #1a1a1a', paddingBottom: '10px', marginBottom: '16px' }}>Top-Selling Products</h2>
            <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={{ width: '55%', textAlign: 'left', paddingBottom: '8px', fontSize: '13px', borderBottom: '1px solid #ccc' }}>Product</th>
                  <th style={{ width: '20%', textAlign: 'right', paddingBottom: '8px', fontSize: '13px', borderBottom: '1px solid #ccc' }}>Units Sold</th>
                  <th style={{ width: '25%', textAlign: 'right', paddingBottom: '8px', fontSize: '13px', borderBottom: '1px solid #ccc' }}>Revenue</th>
                </tr>
              </thead>
              <tbody>
                {topProducts.length === 0 ? (
                  <tr><td colSpan={3} style={{ padding: '10px 0', fontSize: '14px', color: '#888' }}>No sales yet.</td></tr>
                ) : topProducts.map((p) => (
                  <tr key={p.name} style={{ breakInside: 'avoid' }}>
                    <td style={{ padding: '8px 4px 8px 0', fontSize: '14px', borderBottom: '1px solid #eee', wordBreak: 'break-word', overflowWrap: 'break-word' }}>{p.name}</td>
                    <td style={{ padding: '8px 0', fontSize: '14px', borderBottom: '1px solid #eee', textAlign: 'right' }}>{p.unitsSold}</td>
                    <td style={{ padding: '8px 0', fontSize: '14px', borderBottom: '1px solid #eee', textAlign: 'right', wordBreak: 'break-word' }}>{getFormattedPrice(p.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ breakInside: 'avoid', marginBottom: '32px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 800, borderBottom: '2px solid #1a1a1a', paddingBottom: '10px', marginBottom: '16px' }}>Orders by Status</h2>
            <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }}>
              <tbody>
                {allTimeOrderStatusCounts.map(({ status, count }) => (
                  <tr key={status} style={{ breakInside: 'avoid' }}>
                    <td style={{ width: '65%', padding: '8px 4px 8px 0', fontSize: '14px', borderBottom: '1px solid #eee', color: '#555', wordBreak: 'break-word' }}>{status}</td>
                    <td style={{ width: '35%', padding: '8px 0', fontSize: '14px', borderBottom: '1px solid #eee', textAlign: 'right', fontWeight: 700 }}>{count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ breakInside: 'avoid' }}>
            {/* Company stamp sits beside the "Issued by" block in a flex row, not on top of it,
                so it can never end up overlapping (and obscuring) that text - kept in this same
                breakInside:'avoid' block, not positioned against the whole possibly-multi-page
                report, so it reliably lands next to the signature wherever that ends up. */}
            <div style={{ marginTop: '40px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '20px' }}>
              <div style={{ fontSize: '13px', color: '#666' }}>
                <p><strong>Issued by:</strong> {user?.name || 'Admin'}</p>
                <p><strong>Email:</strong> {user?.email || 'admin@example.com'}</p>
              </div>
              <img
                src="/branding/stamp.png?v=2"
                alt=""
                style={{
                  width: '110px',
                  height: 'auto',
                  opacity: 0.9,
                  transform: 'rotate(-14deg)',
                  flexShrink: 0,
                  pointerEvents: 'none',
                }}
              />
            </div>
            <div style={{ marginTop: '48px', paddingTop: '28px', borderTop: '2px solid #0B5D3B', textAlign: 'center' }}>
              <p style={{ fontSize: '20px', fontWeight: 900, margin: '0 0 4px', color: '#0B5D3B' }}>KuISOKO</p>
              <p style={{ fontSize: '13px', margin: 0, color: '#888' }}>Generated by the KuISOKO Admin Dashboard.</p>
            </div>
          </div>
        </div>
      </div>

      <PageHeader
        title={`${greeting()}, ${(user?.name || 'Admin').split(' ')[0]}`}
        description={<>Here's what's happening in your store<span className="hidden sm:inline"> · {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span></>}
        actions={
          <>
            <SegmentedControl
              value={timeRange}
              onChange={setTimeRange}
              options={[
                { value: 'all', label: 'All time' },
                { value: 'thisMonth', label: 'This month' },
                { value: 'custom', label: 'Custom' },
              ]}
            />
            <Button variant="secondary" icon={RefreshCw} onClick={() => window.location.reload()} aria-label="Refresh dashboard" title="Refresh">
              <span className="sr-only sm:not-sr-only">Refresh</span>
            </Button>
            <Button variant="primary" icon={FileText} onClick={handleGenerateReport}>
              Report
            </Button>
          </>
        }
      >
        {timeRange === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">From</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={selectClass} />
            <label className="text-xs font-medium text-slate-500 dark:text-slate-400">to</label>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={selectClass} />
            {dateError && <p className="w-full sm:w-auto text-rose-600 text-xs font-medium">{dateError}</p>}
          </div>
        )}
      </PageHeader>

      <PageBody>
        {/* KPIs */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label={`Revenue · ${rangeLabel}`}
            value={rangeRevenue}
            formatValue={getFormattedPrice}
            icon={Wallet}
            sparkline={revenueDailySeries}
            trendPercent={computeTrendPercent(revenueDailySeries)}
            hint={rangePaidOrders.length ? `Avg. order ${getFormattedPrice(avgOrderValue)}` : 'Confirmed payments only'}
          />
          <StatCard
            label={`Orders · ${rangeLabel}`}
            value={rangeOrders.length}
            icon={ShoppingBag}
            sparkline={ordersDailySeries}
            trendPercent={computeTrendPercent(ordersDailySeries)}
            hint={`${rangePaidOrders.length} paid · ${pendingOrders} pending`}
          />
          <StatCard
            label="Customers"
            value={totalUsers ?? 0}
            icon={Users}
            sparkline={userRecords ? usersDailySeries : undefined}
            trendPercent={computeTrendPercent(usersDailySeries)}
            hint={`${newUsersThisWeek} new in the last 7 days`}
          />
          <StatCard
            label="Products"
            value={productsAnalytics.totalProducts}
            icon={Package}
            hint={`${productsAnalytics.totalStock.toLocaleString()} units · ${categoriesAnalytics.totalCategories} categories`}
          />
        </div>

        {/* Revenue trend + needs attention */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 flex flex-col">
            <CardHeader
              title="Revenue"
              description="Confirmed payments per day, last 30 days"
              actions={
                <div className="sm:text-right">
                  <p className="text-lg font-semibold text-slate-900 dark:text-white tabular-nums">{getFormattedPrice(revenueLast30)}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">last 30 days</p>
                </div>
              }
            />
            <div className="px-2 sm:px-4 pb-4 h-[260px]">
              {revenueLast30 === 0 ? (
                <EmptyState icon={TrendingUp} title="No confirmed revenue in the last 30 days" description="Paid orders will show up here day by day." />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={revenueChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#10b981" stopOpacity={0.25} />
                        <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={chart.grid} />
                    <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: chart.tick, fontSize: 11 }} interval={isMobile ? 6 : 4} dy={6} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: chart.tick, fontSize: 11 }} width={isMobile ? 56 : 72} tickFormatter={compactPrice} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      labelStyle={{ color: chart.text, fontWeight: 600, marginBottom: 2 }}
                      itemStyle={{ color: chart.text }}
                      cursor={{ stroke: chart.tick, strokeDasharray: '3 3' }}
                      formatter={((value: any, _n: any, entry: any) => [`${getFormattedPrice(Number(value) || 0)} · ${entry.payload.orders} order${entry.payload.orders === 1 ? '' : 's'}`, 'Revenue']) as any}
                    />
                    <Area type="monotone" dataKey="revenue" stroke="#059669" strokeWidth={2} fill="url(#revFill)" activeDot={{ r: 4, strokeWidth: 0, fill: '#059669' }} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          <Card className="flex flex-col">
            <CardHeader title="Needs attention" description="Things waiting on you right now" />
            <div className="px-3 pb-3 flex-1">
              {attentionItems.length === 0 ? (
                <EmptyState icon={CheckCircle2} title="You're all caught up" description="No pending orders, stock alerts or unread messages." />
              ) : (
                <ul className="flex flex-col gap-1">
                  {attentionItems.map((a) => (
                    <li key={a.label}>
                      <Link to={a.to} className="group flex items-center gap-3 rounded-xl px-2.5 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
                        <span
                          className={cx(
                            'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                            a.tone === 'red' && 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400',
                            a.tone === 'amber' && 'bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400',
                            a.tone === 'blue' && 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400'
                          )}
                        >
                          <a.icon size={17} />
                        </span>
                        <span className="flex-1 min-w-0 text-sm text-slate-700 dark:text-slate-300">{a.label}</span>
                        <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-white">{a.count}</span>
                        <ArrowRight size={15} className="text-slate-300 group-hover:text-slate-500 dark:text-slate-600 transition-colors" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
        </div>

        {/* Recent orders + order status */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 overflow-hidden">
            <CardHeader
              title="Recent orders"
              description="The latest orders placed in your store"
              actions={
                <Link to="/admin/orders" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800">
                  View all <ArrowRight size={14} />
                </Link>
              }
            />
            {recentOrders.length === 0 ? (
              <EmptyState icon={ShoppingBag} title="No orders yet" description="New orders will appear here as soon as customers check out." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className={theadRow}>
                      <th className={th}>Order</th>
                      <th className={cx(th, 'hidden sm:table-cell')}>Customer</th>
                      <th className={cx(th, 'hidden md:table-cell')}>Payment</th>
                      <th className={th}>Status</th>
                      <th className={cx(th, 'hidden sm:table-cell text-right')}>Total</th>
                    </tr>
                  </thead>
                  <tbody className={tbodyClass}>
                    {recentOrders.map((o) => (
                      <tr key={o.id} className={trHover}>
                        <td className={td}>
                          <Link to="/admin/orders" className="font-medium text-slate-900 dark:text-white hover:text-emerald-700 whitespace-nowrap">
                            #{o.orderNumber ?? o.id.slice(0, 8)}
                          </Link>
                          <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {shortDate(o.date)}
                            <span className="sm:hidden"> · {o.customerName || o.deliveryAddress?.fullName}</span>
                          </p>
                        </td>
                        <td className={cx(td, 'hidden sm:table-cell max-w-[180px]')}>
                          <p className="truncate">{o.customerName || o.deliveryAddress?.fullName}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{o.items.length} item{o.items.length === 1 ? '' : 's'}</p>
                        </td>
                        <td className={cx(td, 'hidden md:table-cell')}><PaymentStatusBadge status={o.paymentStatus} /></td>
                        <td className={td}>
                          <OrderStatusBadge status={o.status} />
                          <p className="sm:hidden mt-1 text-xs font-medium text-slate-900 dark:text-white tabular-nums">{getFormattedPrice(o.total)}</p>
                        </td>
                        <td className={cx(td, 'hidden sm:table-cell text-right font-medium text-slate-900 dark:text-white whitespace-nowrap tabular-nums')}>{getFormattedPrice(o.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="flex flex-col">
            <CardHeader title="Orders by status" description={`${rangeOrders.length} order${rangeOrders.length === 1 ? '' : 's'} · ${rangeLabel}`} />
            <div className="px-5 pb-5 flex flex-col gap-4">
              {rangeOrders.length === 0 ? (
                <EmptyState title="No orders in this period" />
              ) : (
                <>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    {rangeStatusCounts.map((s) => (
                      <div key={s.status} style={{ width: `${(s.count / rangeOrders.length) * 100}%`, background: ORDER_STATUS_HEX[s.status] }} title={`${s.status}: ${s.count}`} />
                    ))}
                  </div>
                  <ul className="flex flex-col gap-2.5">
                    {rangeStatusCounts.map((s) => (
                      <li key={s.status} className="flex items-center gap-2.5 text-sm">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: ORDER_STATUS_HEX[s.status] }} />
                        <span className="flex-1 text-slate-600 dark:text-slate-300">{s.status}</span>
                        <span className="font-semibold tabular-nums text-slate-900 dark:text-white">{s.count}</span>
                        <span className="w-12 text-right text-xs tabular-nums text-slate-400">{((s.count / rangeOrders.length) * 100).toFixed(0)}%</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </Card>
        </div>

        {/* Top products + revenue by category */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader
              title="Top-selling products"
              description="Ranked by revenue, all time"
              actions={
                <Link to="/admin/products" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800">
                  All products <ArrowRight size={14} />
                </Link>
              }
            />
            {topProducts.length === 0 ? (
              <EmptyState icon={Package} title="No sales yet" />
            ) : (
              <ul className="px-5 pb-5 flex flex-col gap-4">
                {topProducts.map((p, i) => (
                  <li key={p.name + i} className="flex items-center gap-3">
                    <span className="w-5 text-xs font-semibold text-slate-400 tabular-nums">{i + 1}</span>
                    {p.image ? (
                      <img src={p.image} alt="" className="w-10 h-10 rounded-lg object-cover bg-slate-100 dark:bg-slate-800 shrink-0" loading="lazy" />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2 break-words">{p.name}</p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">{getFormattedPrice(p.revenue)}</p>
                      </div>
                      <div className="mt-1.5 flex items-center gap-3">
                        <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(p.revenue / topProducts[0].revenue) * 100}%` }} />
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">{p.unitsSold} sold</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Revenue by category" description="Share of all ordered value, all time" />
            {revenueByCategory.length === 0 ? (
              <EmptyState icon={Boxes} title="No sales yet" />
            ) : (
              <ul className="px-5 pb-5 flex flex-col gap-4">
                {revenueByCategory.slice(0, 6).map((c) => {
                  const pct = totalPieValue ? (c.value / totalPieValue) * 100 : 0;
                  return (
                    <li key={c.name}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="font-medium text-slate-700 dark:text-slate-200 break-words min-w-0">{c.name}</span>
                        <span className="whitespace-nowrap">
                          <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{getFormattedPrice(c.value)}</span>
                          <span className="ml-2 text-xs text-slate-400 tabular-nums">{pct.toFixed(1)}%</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.max(pct, 1)}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Catalog by category */}
        <Card>
          <CardHeader
            title="Catalog by category"
            description={`${productsAnalytics.totalProducts} products across ${categoriesAnalytics.totalCategories} categories and ${categoriesAnalytics.totalSubSections} sub-sections`}
            actions={
              <Link to="/admin/categories" className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800">
                Manage <ArrowRight size={14} />
              </Link>
            }
          />
          <div className="px-2 sm:px-4 pb-4 h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={productsByCategory} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={chart.grid} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: chart.tick, fontSize: 11 }} interval={0} angle={isMobile ? -35 : 0} textAnchor={isMobile ? 'end' : 'middle'} height={isMobile ? 60 : 30} />
                <YAxis axisLine={false} tickLine={false} allowDecimals={false} tick={{ fill: chart.tick, fontSize: 11 }} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  labelStyle={{ color: chart.text, fontWeight: 600 }}
                  itemStyle={{ color: chart.text }}
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.12)' }}
                  formatter={((v: any) => [`${v} product${v === 1 ? '' : 's'}`, 'Catalog']) as any}
                />
                <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Inventory */}
        <Card className="overflow-hidden" id="inventory-report">
          <CardHeader
            title="Inventory"
            description="Stock levels across your catalog"
            actions={<Button size="sm" icon={Printer} onClick={() => window.print()}>Print</Button>}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-4">
            <SegmentedControl
              size="sm"
              value={inventoryStockFilter}
              onChange={setInventoryStockFilter}
              options={[
                { value: 'all', label: <>All <span className="text-slate-400 ml-0.5">{stockCounts.all}</span></> },
                { value: 'in', label: <>In stock <span className="text-slate-400 ml-0.5">{stockCounts.in}</span></> },
                { value: 'low', label: <>Low <span className="text-amber-500 ml-0.5">{stockCounts.low}</span></> },
                { value: 'out', label: <>Out <span className="text-rose-500 ml-0.5">{stockCounts.out}</span></> },
              ]}
            />
            <select value={inventoryCategoryFilter} onChange={(e) => setInventoryCategoryFilter(e.target.value)} className={selectClass}>
              <option value="all">All categories</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className={theadRow}>
                  <th className={th}>Product</th>
                  <th className={cx(th, 'hidden sm:table-cell')}>Category</th>
                  <th className={cx(th, 'hidden sm:table-cell text-right')}>Price</th>
                  <th className={cx(th, 'text-right')}>Stock</th>
                  <th className={cx(th, 'hidden sm:table-cell')}>Status</th>
                </tr>
              </thead>
              <tbody className={tbodyClass}>
                {paginatedInventory.length === 0 && (
                  <tr>
                    <td colSpan={5}><EmptyState icon={Package} title="No products match this filter" /></td>
                  </tr>
                )}
                {paginatedInventory.map((product) => {
                  const tier = inventoryStockTier(product.stock);
                  return (
                    <tr key={product.id} className={trHover}>
                      <td className={cx(td, 'max-w-[280px] pr-2 sm:pr-5')}>
                        <div className="flex items-center gap-3">
                          {product.images?.[0] ? (
                            <img src={product.images[0]} alt="" className="w-9 h-9 rounded-lg object-cover bg-slate-100 dark:bg-slate-800 shrink-0" loading="lazy" />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-white line-clamp-2">{product.name}</p>
                            {/* Phones: price and category live under the name instead of in their own columns */}
                            <p className="sm:hidden text-xs text-slate-500 dark:text-slate-400 break-words">{getFormattedPrice(product.price)} · {product.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className={cx(td, 'hidden sm:table-cell whitespace-nowrap')}>{product.category}</td>
                      <td className={cx(td, 'hidden sm:table-cell text-right whitespace-nowrap tabular-nums')}>{getFormattedPrice(product.price)}</td>
                      <td className={cx(td, 'text-right tabular-nums font-medium text-slate-900 dark:text-white pl-2 sm:pl-5')}>
                        <span className="inline-flex items-center gap-1.5">
                          <span className={cx('sm:hidden w-1.5 h-1.5 rounded-full', tier === 'out' ? 'bg-rose-500' : tier === 'low' ? 'bg-amber-500' : 'bg-emerald-500')} aria-hidden="true" />
                          {product.stock}
                        </span>
                        <span className="sm:hidden block text-[11px] font-normal text-slate-400">{tier === 'out' ? 'Out' : tier === 'low' ? 'Low' : 'In stock'}</span>
                      </td>
                      <td className={cx(td, 'hidden sm:table-cell')}>
                        {tier === 'out' ? <Badge tone="red" dot>Out of stock</Badge> : tier === 'low' ? <Badge tone="amber" dot>Low stock</Badge> : <Badge tone="green" dot>In stock</Badge>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <AdminPagination
            currentPage={inventoryPage}
            totalPages={inventoryTotalPages}
            onPageChange={setInventoryPage}
            totalItems={filteredInventory.length}
            itemsPerPage={INVENTORY_PER_PAGE}
            itemLabel="products"
          />
        </Card>
      </PageBody>
    </>
  );
};
