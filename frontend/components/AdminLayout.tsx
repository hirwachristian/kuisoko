import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'motion/react';
import {
  LayoutDashboard, Package, Tag, ShoppingCart, Settings, LogOut, Users, Ticket, MessageCircle, Mail,
  Menu, X, Bell, RotateCcw, Sun, Moon, ExternalLink,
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

const AdminLayout: React.FC = () => {
  const {
    user, logout, theme, toggleTheme, unreadOrderCount, unreadUserCount, chatAdminUnreadCount,
    enquiryUnreadCount, unreadReturnRequestCount, unreadNotificationCount,
  } = useAppContext();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  // Close the mobile sidebar automatically whenever the admin navigates to a new page.
  useEffect(() => {
    setIsMobileMenuOpen(false);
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

  const BellButton: React.FC<{ className?: string }> = ({ className }) => (
    <button
      onClick={() => setShowNotifications((prev) => !prev)}
      className={cx(
        'relative flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-100 transition-colors',
        className
      )}
      aria-label="Notifications"
      title="Notifications"
    >
      <Bell size={18} />
      {unreadNotificationCount > 0 && (
        <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[10px] font-semibold flex items-center justify-center rounded-full ring-2 ring-white dark:ring-slate-900">
          {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
        </span>
      )}
    </button>
  );

  return (
    // 100dvh tracks the phone's visible height as the browser's address bar shows/hides; plain
    // 100vh (h-screen, kept as the fallback) is taller than the visible area on mobile, which makes
    // the whole admin jump while scrolling. `admin-shell` hooks the no-zoom-on-focus rule in index.css.
    <div className="admin-shell flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100" style={{ height: '100dvh' }}>
      {/* Backdrop - mobile only, shown behind the sidebar drawer while it's open */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-40 lg:hidden" onClick={() => setIsMobileMenuOpen(false)} aria-hidden="true" />
      )}

      {/* Sidebar - a fixed slide-in drawer below lg, a static column at lg and up. */}
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-50 w-[248px] flex-shrink-0 border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-300 lg:static lg:z-auto lg:translate-x-0',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand */}
        <div className="flex items-center justify-between h-16 px-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <Link to="/admin" className="flex items-center gap-2.5 min-w-0">
            <KuISOKOLogoSVG className="h-9 w-auto shrink-0" />
            <div className="min-w-0 leading-tight">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">KuISOKO</p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Admin</p>
            </div>
          </Link>
          <div className="flex items-center gap-1">
            {/* Desktop bell - the sidebar is always visible at lg, so this is reachable from every
                admin page. Mobile gets its own copy in the top bar below. */}
            <BellButton className="hidden lg:flex" />
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="lg:hidden p-2 -mr-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close menu"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-5">
          {sections.map((section, i) => (
            <div key={section.title ?? i} className="flex flex-col gap-0.5">
              {section.title && (
                <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {section.title}
                </p>
              )}
              {section.items.map((item) => {
                const active = isActive(item);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'group relative flex items-center gap-3 h-9 px-3 rounded-lg text-sm transition-colors',
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                    )}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-emerald-600" aria-hidden />}
                    <Icon
                      size={18}
                      className={active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'}
                    />
                    <span className="truncate">{item.label}</span>
                    <CountBadge count={item.badge ?? 0} active={active} />
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer: storefront link, theme, account */}
        <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 p-3 flex flex-col gap-1">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 h-9 px-3 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <ExternalLink size={18} className="text-slate-400" />
            View storefront
          </a>
          <button
            onClick={toggleTheme}
            className="flex items-center gap-3 h-9 px-3 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            {theme === 'light' ? <Moon size={18} className="text-slate-400" /> : <Sun size={18} className="text-slate-400" />}
            {theme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>
          <div className="mt-2 flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2.5">
            {user.profileImage ? (
              <img src={user.profileImage} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
            ) : (
              <div className="w-9 h-9 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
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
              className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 transition-colors"
              aria-label="Log out"
              title="Log out"
            >
              <LogOut size={16} />
            </button>
          </div>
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
      {/* Rendered outside <aside> deliberately - the sidebar is translated off-screen on mobile,
          and a CSS transform on an ancestor would drag this fixed-position panel with it. */}
      <AnimatePresence>
        {showNotifications && <NotificationPanel onClose={() => setShowNotifications(false)} />}
      </AnimatePresence>
    </div>
  );
};

export default AdminLayout;
