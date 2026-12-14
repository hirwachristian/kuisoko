import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import KuISOKOLogoSVG from '../components/KuISOKOLogoSVG';
import { apiFetch, ApiError } from '../api';
import { useAppContext } from '../context/AppContext';

/** Opened from the "add your earlier orders" email. Confirming here proves the person controls
 * the inbox, which is what lets the server attach guest orders placed with that email. */
const LinkGuestOrders: React.FC = () => {
  const { t } = useAppContext();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [status, setStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [linked, setLinked] = useState(0);
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    setStatus('loading');
    setError('');
    try {
      const result = await apiFetch<{ linked: number }>('/users/guest-orders/link', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      setLinked(result.linked);
      setStatus('done');
    } catch (err) {
      setStatus('error');
      setError(err instanceof ApiError ? err.message : t('auth_something_wrong_retry'));
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white p-6 sm:p-10 rounded-[2rem] sm:rounded-[3rem] shadow-xl shadow-slate-200/50 border border-slate-100">
        <div>
          <Link to="/" className="flex items-center gap-3 group justify-center">
            <KuISOKOLogoSVG className="h-14 w-auto" />
          </Link>
          <h2 className="mt-10 text-center text-3xl sm:text-4xl font-black text-slate-900 tracking-tighter">
            {t('guest_orders_link_title')}
          </h2>
          <p className="mt-2 text-center text-sm text-slate-600">{t('guest_orders_link_subtitle')}</p>
        </div>

        {!token ? (
          <p className="text-sm text-red-600 text-center">{t('guest_orders_link_missing')}</p>
        ) : status === 'done' ? (
          <div className="text-center space-y-6">
            <p className="text-sm text-slate-600">
              {linked > 0 ? t('guest_orders_link_success', { count: linked }) : t('guest_orders_link_none')}
            </p>
            {/* Full page load so the order list is fetched again with the newly attached orders. */}
            <button
              onClick={() => window.location.assign('/dashboard')}
              className="w-full py-3.5 rounded-2xl text-lg font-bold text-white bg-emerald-800 hover:bg-emerald-900 transition-all shadow-lg shadow-emerald-800/20 active:scale-95"
            >
              {t('guest_orders_link_view')}
            </button>
          </div>
        ) : (
          <div className="text-center space-y-6">
            {error && (
              <div className="text-sm text-red-600" role="alert">
                {error}
              </div>
            )}
            <button
              onClick={handleConfirm}
              disabled={status === 'loading'}
              className="w-full py-3.5 rounded-2xl text-lg font-bold text-white bg-emerald-800 hover:bg-emerald-900 transition-all shadow-lg shadow-emerald-800/20 active:scale-95 disabled:opacity-60"
            >
              {status === 'loading' ? t('guest_orders_link_confirming') : t('guest_orders_link_button')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default LinkGuestOrders;
