
import React from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Shield, Bell, Store } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { PageHeader, Tabs } from '../components/admin/ui';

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
        <Tabs
          ariaLabel="Settings sections"
          value={current.id}
          items={SETTINGS_SECTIONS.map(item => ({ value: item.id, label: item.label, icon: item.icon, to: item.path }))}
        />
      </PageHeader>

      <div className="px-4 sm:px-6 lg:px-8 py-6 max-w-[880px] mx-auto w-full">
        <Outlet />
      </div>
    </div>
  );
};

export default AdminSettingsLayout;
