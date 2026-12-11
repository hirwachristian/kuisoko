
import React from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Shield, Bell, Store } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { PageHeader, cx } from '../components/admin/ui';

const SETTINGS_SECTIONS = [
  {
    id: 'account-security',
    label: 'Account & security',
    icon: Shield,
    path: '/admin/settings/account-security',
    description: 'Your admin profile, photo and sign-in protection.',
  },
  {
    id: 'store-configuration',
    label: 'Store',
    icon: Store,
    path: '/admin/settings/store-configuration',
    description: 'Homepage images, shipping zones, contact details and footer links.',
  },
  {
    id: 'business-notifications',
    label: 'Payments & notifications',
    icon: Bell,
    path: '/admin/settings/business-notifications',
    description: 'Payment methods, newsletter subscribers, announcements and site banners.',
  },
];

const AdminSettingsLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAppContext();

  if (!user || user.role !== 'admin') {
    navigate('/signin');
    return null;
  }

  const current = SETTINGS_SECTIONS.find(item => location.pathname.startsWith(item.path)) ?? SETTINGS_SECTIONS[0];

  return (
    <div className="flex-1 flex flex-col">
      <PageHeader title="Settings" description={current.description}>
        <nav className="-mb-5 flex gap-1 overflow-x-auto no-scrollbar" aria-label="Settings sections">
          {SETTINGS_SECTIONS.map(item => {
            const active = item.id === current.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'relative flex items-center gap-2 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                <Icon size={16} className={active ? 'text-emerald-600 dark:text-emerald-400' : ''} />
                {item.label}
                {active && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-emerald-600" />}
              </Link>
            );
          })}
        </nav>
      </PageHeader>

      <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-[880px] mx-auto w-full">
        <Outlet />
      </div>
    </div>
  );
};

export default AdminSettingsLayout;
