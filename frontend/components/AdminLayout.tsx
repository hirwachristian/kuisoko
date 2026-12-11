import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import {
  LayoutDashboard, Package, Tag, ShoppingCart, Settings, LogOut, Users, Ticket, MessageCircle, Mail,
  Menu, X, Bell, RotateCcw, Sun, Moon, ExternalLink, PanelLeftClose, PanelLeftOpen,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import KuISOKOLogoSVG from './KuISOKOLogoSVG';
import NotificationPanel from './NotificationPanel';
import { cx } from './admin/ui';

type NavItem = {
  to: string;
  label: string;
  icon: React.ElementType;
  /** Path prefix that marks this item active (defaults to `to`). */
  match?: string;
  exact?: boolean;
  badge?: number;
};

const COLLAPSE_KEY = 'kuisoko.admin.sidebarCollapsed';
const DESKTOP_QUERY = '(min-width: 1024px)';

/** True at the `lg` breakpoint and up, where the sidebar is a static column that can collapse. */
const useIsDesktop = () => {
  const [isDesktop, setIsDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches);
  useEffect(() => {
    const mql = window.matchMedia(DESKTOP_QUERY);
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mql.addEventListener('change', handler);
    return () => mql.removeEventListener('change', handler);
  }, []);
  return isDesktop;
};

const CountBadge: React.FC<{ count: number; active?: boolean }> = ({ count, active }) =>
  count > 0 ? (
    <span
      className={cx(
        'ml-auto min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums',
        active ? 'bg-emerald-600 text-white' : 'bg-rose-500 text-white'
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  ) : null;

/** Hover label for the collapsed rail. Rendered with position: fixed so the nav's scroll
 * container can't clip it. */
type Tip = { label: string; count?: number; top: number; left: number } | null;

const AdminLayout: React.FC = () => {
  const {
    user, logout, theme, toggleTheme, unreadOrderCount, unreadUserCount, chatAdminUnreadCount,
    enquiryUnreadCount, unreadReturnRequestCount, unreadNotificationCount,
  } = useAppContext();
  const location = useLocation();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === '1'; } catch { return false; }
  });
  const [tip, setTip] = useState<Tip>(null);
  const mainRef = useRef<HTMLElement>(null);

  // The icon-only rail is a desktop thing; the phone drawer always shows full labels.
  const rail = collapsed && isDesktop;

  const toggleCollapsed = useCallback(() => {
    setTip(null);
    setCollapsed((c) => {
      const next = !c;
      try { localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0'); } catch { /* private mode */ }
      return next;
    });
  }, []);

  // "[" toggles the sidebar, unless the admin is typing somewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return;
      if (!window.matchMedia(DESKTOP_QUERY).matches) return;
      e.preventDefault();
      toggleCollapsed();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleCollapsed]);

  // Close the mobile sidebar automatically whenever the admin navigates to a new page.
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setTip(null);
  }, [location.pathname]);

  // <main> is its own scroll container (overflow-y-auto below), not the window - so switching
  // between admin pages while scrolled down left the new page's content starting mid-scroll
  // instead of at the top. useLayoutEffect so this runs before the browser paints the new page.
  useLayoutEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [location.pathname]);

  // Not logged in or not an admin - straight to sign-in, no unauthorized-message page to land on.
  if (!user || user.role !== 'admin') {
    return <Navigate to="/signin" replace />;
  }

  const sections: { title?: string; items: NavItem[] }[] = [
    { items: [{ to: '/admin', label: 'Dashboard', icon: LayoutDashboard, exact: true }] },
    {
      title: 'Sales',
      items: [
        { to: '/admin/orders', label: 'Orders', icon: ShoppingCart, badge: unreadOrderCount },
        { to: '/admin/returns', label: 'Returns', icon: RotateCcw, badge: unreadReturnRequestCount },
        { to: '/admin/coupons', label: 'Coupons', icon: Ticket },
      ],
    },
    {
      title: 'Catalog',
      items: [
        { to: '/admin/products', label: 'Products', icon: Package },
        { to: '/admin/categories', label: 'Categories', icon: Tag },
      ],
    },
    {
      title: 'Customers & support',
      items: [
        { to: '/admin/users', label: 'Users', icon: Users, badge: unreadUserCount },
        { to: '/admin/messages', label: 'Messages', icon: MessageCircle, badge: chatAdminUnreadCount },
        { to: '/admin/enquiries', label: 'Enquiries', icon: Mail, badge: enquiryUnreadCount },
      ],
    },
    {
      title: 'Settings',
      items: [{ to: '/admin/settings/account-security', match: '/admin/settings', label: 'Settings', icon: Settings }],
    },
  ];

  const isActive = (item: NavItem) => {
    const base = item.match ?? item.to;
    return item.exact ? location.pathname === base : location.pathname === base || location.pathname.startsWith(base + '/');
  };

  const initials = (user.name || 'Admin')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

  /** Props that show the floating label next to an element while the sidebar is a rail. */
  const tipProps = (label: string, count?: number) =>
    rail
      ? {
        onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          setTip({ label, count, top: r.top + r.height / 2, left: r.right + 12 });
        },
        onMouseLeave: () => setTip(null),
        onFocus: (e: React.FocusEvent<HTMLElement>) => {
          const r = e.currentTarget.getBoundingClientRect();
          setTip({ label, count, top: r.top + r.height / 2, left: r.right + 12 });
        },
        onBlur: () => setTip(null),
      }
      : {};

  const railButton = 'relative flex items-center justify-center w-10 h-9 rounded-lg text-slate-400 dark:text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40';
  const footerLink = 'group flex items-center gap-3 h-10 px-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white transition-colors';

  /** The rounded tile each nav icon sits in - solid green when its page is open. */
  const IconTile: React.FC<{ icon: React.ElementType; active?: boolean; big?: boolean }> = ({ icon: Icon, active, big }) => (
    <span
      className={cx(
        'shrink-0 flex items-center justify-center rounded-lg transition-all duration-200',
        big ? 'w-9 h-9' : 'w-7 h-7',
        active
          ? 'bg-gradient-to-br from-emerald-500 to-emerald-600 text-white shadow-sm shadow-emerald-600/30'
          : 'bg-slate-100/80 text-slate-500 group-hover:bg-white group-hover:text-emerald-700 group-hover:shadow-sm group-hover:ring-1 group-hover:ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-slate-700 dark:group-hover:text-emerald-300 dark:group-hover:ring-slate-600'
      )}
    >
      <Icon size={big ? 18 : 16} strokeWidth={2} />
    </span>
  );

  const BellButton: React.FC<{ className?: string }> = ({ className }) => (
    <button
      onClick={() => setShowNotifications((prev) => !prev)}
      className={cx(
        'relative flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40',
        className
      )}
      aria-label={unreadNotificationCount ? `Notifications, ${unreadNotificationCount} unread` : 'Notifications'}
      title={rail ? undefined : 'Notifications'}
      {...tipProps('Notifications', unreadNotificationCount)}
    >
      <Bell size={18} />
      {unreadNotificationCount > 0 && (
        <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center rounded-full ring-2 ring-white dark:ring-slate-900">
          {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
        </span>
      )}
    </button>
  );

  const collapseLabel = rail ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    // 100dvh tracks the phone's visible height as the browser's address bar shows/hides; plain
    // 100vh (h-screen, kept as the fallback) is taller than the visible area on mobile, which makes
    // the whole admin jump while scrolling. `admin-shell` hooks the no-zoom-on-focus rule in index.css.
    <div className="admin-shell flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100" style={{ height: '100dvh' }}>
      {/* Backdrop - mobile only, shown behind the sidebar drawer while it's open */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-40 lg:hidden" onClick={() => setIsMobileMenuOpen(false)} aria-hidden="true" />
      )}

      {/* Sidebar - a fixed slide-in drawer below lg, a static column at lg and up that can shrink
          to an icon-only rail. */}
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-50 flex-shrink-0 flex flex-col overflow-hidden',
          'bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800 shadow-xl shadow-slate-900/10 lg:shadow-none',
          'transition-[width,transform] duration-300 ease-in-out lg:static lg:z-auto lg:translate-x-0',
          rail ? 'w-[76px]' : 'w-[264px]',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        aria-label="Admin navigation"
      >
        {/* A faint brand wash behind the header */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-40"
          style={{ background: 'linear-gradient(180deg, rgba(16,185,129,0.07) 0%, rgba(16,185,129,0) 100%)' }}
          aria-hidden
        />

        {/* Brand + controls */}
        {rail ? (
          <div className="relative flex flex-col items-center gap-1 pt-3 pb-2 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <Link to="/admin" className="rounded-full shadow-sm ring-1 ring-slate-200 dark:ring-slate-700 hover:ring-emerald-300 transition" {...tipProps('Dashboard')}>
              <KuISOKOLogoSVG className="h-9 w-auto rounded-full bg-white" />
            </Link>
            <div className="mt-1 flex flex-col items-center">
              <BellButton />
              <button onClick={toggleCollapsed} className={railButton} aria-label={collapseLabel} {...tipProps(`${collapseLabel}  [`)}>
                <PanelLeftOpen size={18} />
              </button>
            </div>
          </div>
        ) : (
          <div className="relative flex items-center justify-between gap-2 h-[72px] px-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
            <Link to="/admin" className="flex items-center gap-3 min-w-0 group">
              <KuISOKOLogoSVG className="h-10 w-auto shrink-0 rounded-full bg-white shadow-sm ring-1 ring-slate-200 dark:ring-slate-700 group-hover:ring-emerald-300 transition" />
              <div className="min-w-0 leading-tight">
                <p className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">KuISOKO</p>
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Admin console</p>
              </div>
            </Link>
            <div className="flex items-center gap-0.5">
              {/* Desktop bell - mobile gets its own copy in the top bar below. */}
              <BellButton className="hidden lg:flex" />
              <button
                onClick={toggleCollapsed}
                className="hidden lg:flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40"
                aria-label={collapseLabel}
                title={`${collapseLabel} ( [ )`}
              >
                <PanelLeftClose size={18} />
              </button>
              <button
                onClick={() => setIsMobileMenuOpen(false)}
                className="lg:hidden p-2 -mr-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label="Close menu"
              >
                <X size={20} />
              </button>
            </div>
          </div>
        )}

        {/* Navigation */}
        <nav className={cx('relative flex-1 overflow-y-auto overflow-x-hidden flex flex-col', rail ? 'px-0 items-center gap-2 py-3' : 'px-3 gap-4 py-3')}>
          {sections.map((section, i) => (
            <div key={section.title ?? i} className={cx('flex flex-col', rail ? 'items-center gap-0.5 w-full' : 'gap-0.5')}>
              {section.title && (
                rail ? (
                  <span className="block w-6 h-px bg-slate-200 dark:bg-slate-800 mb-1.5" aria-hidden />
                ) : (
                  <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                    {section.title}
                  </p>
                )
              )}
              {section.items.map((item) => {
                const active = isActive(item);
                const count = item.badge ?? 0;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    aria-label={rail ? (count ? `${item.label}, ${count} new` : item.label) : undefined}
                    {...tipProps(item.label, count)}
                    className={cx(
                      'group relative flex items-center rounded-xl text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40',
                      rail ? 'justify-center w-11 h-11' : 'gap-3 h-10 px-2',
                      active
                        ? rail
                          ? ''
                          : 'bg-emerald-50/80 text-emerald-900 font-semibold ring-1 ring-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-100 dark:ring-emerald-500/20'
                        : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-50 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    )}
                  >
                    <IconTile icon={item.icon} active={active} big={rail} />
                    {rail ? (
                      count > 0 && (
                        <span className="absolute top-0 right-0 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center ring-2 ring-white dark:ring-slate-900 tabular-nums">
                          {count > 9 ? '9+' : count}
                        </span>
                      )
                    ) : (
                      <>
                        <span className="truncate">{item.label}</span>
                        <CountBadge count={count} active={active} />
                      </>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer: storefront link, theme, account */}
        <div className={cx('relative shrink-0 border-t border-slate-100 dark:border-slate-800 flex flex-col', rail ? 'items-center gap-0.5 py-2' : 'p-3 gap-0.5')}>
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={rail ? 'View storefront' : undefined}
            {...tipProps('View storefront')}
            className={rail ? railButton : footerLink}
          >
            {rail ? <ExternalLink size={18} /> : <IconTile icon={ExternalLink} />}
            {!rail && 'View storefront'}
          </a>
          <button
            onClick={toggleTheme}
            aria-label={rail ? (theme === 'light' ? 'Dark mode' : 'Light mode') : undefined}
            {...tipProps(theme === 'light' ? 'Dark mode' : 'Light mode')}
            className={rail ? railButton : footerLink}
          >
            {rail
              ? (theme === 'light' ? <Moon size={18} /> : <Sun size={18} />)
              : <IconTile icon={theme === 'light' ? Moon : Sun} />}
            {!rail && (theme === 'light' ? 'Dark mode' : 'Light mode')}
          </button>

          {rail ? (
            <>
              <Link to="/admin/settings/account-security" className="mt-1 mb-0.5 rounded-full ring-2 ring-white dark:ring-slate-900 shadow-sm hover:ring-emerald-200 transition" {...tipProps(user.name || 'Admin')}>
                {user.profileImage ? (
                  <img src={user.profileImage} alt="" className="w-8 h-8 rounded-full object-cover" />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-white text-[11px] font-semibold flex items-center justify-center">{initials}</span>
                )}
              </Link>
              <button
                onClick={() => { logout(); navigate('/'); }}
                className={cx(railButton, 'hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950 dark:hover:text-rose-400')}
                aria-label="Log out"
                {...tipProps('Log out')}
              >
                <LogOut size={17} />
              </button>
            </>
          ) : (
            <div className="mt-2 flex items-center gap-3 rounded-xl bg-gradient-to-br from-slate-50 to-white ring-1 ring-slate-200/80 shadow-sm p-2.5 dark:from-slate-800/80 dark:to-slate-800/40 dark:ring-slate-700/60 dark:shadow-none">
              {user.profileImage ? (
                <img src={user.profileImage} alt="" className="w-9 h-9 rounded-full object-cover shrink-0 ring-2 ring-white dark:ring-slate-700" />
              ) : (
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-white text-xs font-semibold flex items-center justify-center shrink-0 ring-2 ring-white dark:ring-slate-700">
                  {initials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate text-slate-900 dark:text-white">{user.name || 'Admin'}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">Store manager</p>
              </div>
              <button
                onClick={() => {
                  logout();
                  navigate('/');
                }}
                className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                aria-label="Log out"
                title="Log out"
              >
                <LogOut size={16} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main content - min-w-0 lets this flex item shrink to the viewport on mobile; overflow-x-
          hidden stops wide tables from making this scroll container rubber-band sideways. */}
      <main ref={mainRef} className="flex-1 min-w-0 flex flex-col overflow-y-auto overflow-x-hidden overscroll-y-contain">
        {/* Mobile-only top bar: the sidebar is off-screen below lg until the hamburger opens it. */}
        <div className="lg:hidden flex items-center justify-between px-3 h-16 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Open menu"
            >
              <Menu size={22} />
            </button>
            <Link to="/admin" className="flex items-center gap-2">
              <KuISOKOLogoSVG className="h-8 w-auto" />
              <span className="text-sm font-semibold text-slate-900 dark:text-white">Admin</span>
            </Link>
          </div>
          <BellButton />
        </div>
        <Outlet />
      </main>

      {/* Rail tooltip */}
      {rail && tip && (
        <div
          role="tooltip"
          className="pointer-events-none fixed z-[60] -translate-y-1/2 flex items-center gap-2 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium px-2.5 py-1.5 shadow-lg shadow-slate-950/30 ring-1 ring-white/10 whitespace-nowrap"
          style={{ top: tip.top, left: tip.left }}
        >
          <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-slate-900 dark:bg-slate-800" aria-hidden />
          {tip.label}
          {tip.count ? <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-[10px] font-semibold flex items-center justify-center">{tip.count > 99 ? '99+' : tip.count}</span> : null}
        </div>
      )}

      {/* Rendered outside <aside> deliberately - the sidebar is translated off-screen on mobile,
          and a CSS transform on an ancestor would drag this fixed-position panel with it. */}
      <AnimatePresence>
        {showNotifications && <NotificationPanel onClose={() => setShowNotifications(false)} />}
      </AnimatePresence>
    </div>
  );
};

export default AdminLayout;
