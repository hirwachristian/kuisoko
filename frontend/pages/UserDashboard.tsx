

import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Package, User, Heart, LogOut, Clock, MapPin, Plus, Pencil, Sun, Moon, CheckCircle2, Truck, PackageCheck, X, Menu, KeyRound, RefreshCw, Check, Loader2, Receipt, CreditCard, ShoppingBag, ShoppingCart, Trash2, Building2, Home, Phone, Camera, ShieldCheck, Mail, IdCard, Eye, EyeOff, Search, Wallet } from 'lucide-react';
import AddressFormModal from '../components/AddressFormModal';
import AddressMapPreview from '../components/AddressMapPreview';
import DashboardPagination from '../components/DashboardPagination';
import WalletPanel from '../components/customer/WalletPanel';
import { useAppContext } from '../context/AppContext';
import KuISOKOLogoSVG from '../components/KuISOKOLogoSVG';
import RiderLocationMap from '../components/RiderLocationMap';
import { Order, SavedAddress, Product } from '../types';
import { getInitials, getStockLevel } from '../utils';
import { apiFetch, ApiError } from '../api';

const TRACKING_ICONS: Record<string, React.ElementType> = {
  'Pending': Clock,
  'Processing': Package,
  'Shipped': Truck,
  'Delivered': PackageCheck,
  'Cancelled': X,
  'Returned': RefreshCw,
};

// A distinct color per status, tuned for at-a-glance scanning in a customer's own order list
// (unlike the admin's ORDER_STATUS_COLORS, which flattens Processing/Shipped/Delivered to the
// same emerald since admins mainly care about Pending/Cancelled there).
const CUSTOMER_STATUS_STYLES: Record<Order['status'], string> = {
  'Pending': 'bg-amber-100 text-amber-700',
  'Processing': 'bg-orange-100 text-orange-700',
  'Shipped': 'bg-lime-100 text-lime-700',
  'Delivered': 'bg-emerald-100 text-emerald-700',
  'Cancelled': 'bg-rose-100 text-rose-700',
  'Returned': 'bg-fuchsia-100 text-fuchsia-700',
};
// The small solid dot inside each status badge, and the icon-square background/text a step
// lighter than the badge - both keyed the same way so a status is recognizable at a glance
// whether it's showing as a badge or as an order card's leading icon. Processing/Shipped use the
// site's own orange accent and a warm lime rather than purple/indigo, which don't appear anywhere
// else in the app's palette.
const ORDER_STATUS_DOT: Record<Order['status'], string> = {
  'Pending': 'bg-amber-500',
  'Processing': 'bg-orange-500',
  'Shipped': 'bg-lime-500',
  'Delivered': 'bg-emerald-600',
  'Cancelled': 'bg-rose-500',
  'Returned': 'bg-fuchsia-600',
};
const ORDER_ICON_STYLES: Record<Order['status'], string> = {
  'Pending': 'bg-amber-50 text-amber-600 border-amber-100',
  'Processing': 'bg-orange-50 text-orange-600 border-orange-100',
  'Shipped': 'bg-lime-50 text-lime-600 border-lime-100',
  'Delivered': 'bg-emerald-50 text-emerald-600 border-emerald-100',
  'Cancelled': 'bg-rose-50 text-rose-600 border-rose-100',
  'Returned': 'bg-fuchsia-50 text-fuchsia-600 border-fuchsia-100',
};
// A short "Sep 21, 2026" form for order cards - formatDate() in utils.ts includes a time, which
// is more than a compact card row needs.
const formatOrderCardDate = (dateString: string) =>
  new Date(dateString).toLocaleDateString('en-RW', { timeZone: 'Africa/Kigali', month: 'short', day: 'numeric', year: 'numeric' });

const UserDashboard: React.FC = () => {
  const { user, products, getFormattedPrice, logout, orders: userOrders, wishlist, toggleWishlist, theme, toggleTheme, updateCurrentUser, token, showToast, addToCart, requestReturn, acknowledgeReturnResult, start2FASetup, confirm2FASetup, disable2FA, t } = useAppContext();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    initialTab && ['orders', 'wallet', 'wishlist', 'profile', 'address'].includes(initialTab) ? initialTab : 'orders'
  );
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'All' | Order['status']>('All');
  const [ordersPage, setOrdersPage] = useState(1);
  const ORDERS_PER_PAGE = 4;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);

  // Once the customer opens an order carrying an unseen return resolution (approved/rejected),
  // clear that flag server-side - the banner itself is the notification, this just stops it from
  // being flagged as new the next time they look.
  useEffect(() => {
    setShowReturnForm(false);
    setReturnReason('');
    if (selectedOrder?.returnRequest?.customerUnread) {
      acknowledgeReturnResult(selectedOrder.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrder?.id]);

  const handleSubmitReturn = async () => {
    if (!selectedOrder || !returnReason.trim() || isSubmittingReturn) return;
    setIsSubmittingReturn(true);
    const ok = await requestReturn(selectedOrder.id, returnReason.trim());
    setIsSubmittingReturn(false);
    if (ok) {
      setShowReturnForm(false);
      setReturnReason('');
    }
  };

  // <main> is its own scroll container (overflow-y-auto below), not the window - so switching
  // tabs (or opening/closing an order's details) while scrolled down left the new view starting
  // mid-scroll instead of at the top, since nothing was resetting this container's scroll position.
  // useLayoutEffect (not useEffect) so this runs before the browser paints the new content - with
  // a plain effect there's a brief window where the old scroll position is still visible against
  // the new content before it snaps to the top, which reads as the page being "stuck".
  useLayoutEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [activeTab, selectedOrder]);

  const wishlistProducts = products.filter(p => wishlist.includes(p.id));

  const [wishlistSearch, setWishlistSearch] = useState('');
  const [wishlistCategory, setWishlistCategory] = useState('All');
  type WishlistSort = 'default' | 'priceLowHigh' | 'priceHighLow' | 'stockStatus';
  const [wishlistSort, setWishlistSort] = useState<WishlistSort>('default');
  const [wishlistPage, setWishlistPage] = useState(1);
  const WISHLIST_PER_PAGE = 8; // two full rows at the xl 4-column grid breakpoint

  useEffect(() => { setWishlistPage(1); }, [wishlistSearch, wishlistCategory, wishlistSort]);

  // "Move to cart" is add-then-remove client-side - the backend only has independent
  // cart-add/wishlist-remove endpoints, there's no combined one, and that's fine since both are
  // real, already-used mutations (same as ProductCard's plain addToCart call).
  const handleMoveToCart = (product: Product) => {
    addToCart(product);
    toggleWishlist(product.id);
  };

  const handleMoveAllToCart = (productsToMove: Product[]) => {
    if (productsToMove.length === 0) return;
    productsToMove.forEach((p) => addToCart(p));
    productsToMove.forEach((p) => toggleWishlist(p.id));
    showToast(t('dashboard_wishlist_moved_all', { count: productsToMove.length }), 'success');
  };

  const [fullName, setFullName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber || '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  useEffect(() => {
    setFullName(user?.name || '');
    setUsername(user?.username || '');
    setPhoneNumber(user?.phoneNumber || '');
  }, [user?.name, user?.username, user?.phoneNumber]);

  // Ports SignUp.tsx's live debounced availability check, with one addition: re-submitting the
  // account's own current username unchanged must never be flagged "taken" - GET
  // /auth/check-username is public/context-free (it has no idea who's asking or what their
  // current username already is), so that guard has to live here on the client.
  type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';
  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle');
  const [usernameSuggestions, setUsernameSuggestions] = useState<string[]>([]);

  useEffect(() => {
    const trimmed = username.trim().toLowerCase();
    if (trimmed.length < 3 || trimmed === (user?.username || '').toLowerCase()) {
      setUsernameStatus('idle');
      setUsernameSuggestions([]);
      return;
    }
    if (!/^[a-z0-9_]+$/.test(trimmed)) {
      setUsernameStatus('invalid');
      setUsernameSuggestions([]);
      return;
    }
    setUsernameStatus('checking');
    const handle = window.setTimeout(async () => {
      try {
        const result = await apiFetch<{ available: boolean; suggestions?: string[] }>(
          `/auth/check-username?username=${encodeURIComponent(trimmed)}`
        );
        setUsernameStatus(result.available ? 'available' : 'taken');
        setUsernameSuggestions(result.suggestions ?? []);
      } catch {
        setUsernameStatus('idle');
      }
    }, 500);
    return () => window.clearTimeout(handle);
  }, [username, user?.username]);

  const handleUpdateProfile = async () => {
    if (usernameStatus === 'taken' || usernameStatus === 'invalid' || usernameStatus === 'checking') return;
    setIsSavingProfile(true);
    await updateCurrentUser({ name: fullName.trim(), username: username.trim() || undefined, phoneNumber: phoneNumber.trim() });
    setIsSavingProfile(false);
  };

  // Requires verifying the new address before it takes effect
  const [isChangingEmail, setIsChangingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [isRequestingEmailChange, setIsRequestingEmailChange] = useState(false);
  const [pendingEmailChange, setPendingEmailChange] = useState<string | null>(null);

  const handleRequestEmailChange = async () => {
    const trimmed = newEmail.trim();
    if (!trimmed) return;
    setIsRequestingEmailChange(true);
    try {
      await apiFetch('/users/me/email-change', {
        method: 'POST',
        body: JSON.stringify({ newEmail: trimmed }),
      }, token);
      setPendingEmailChange(trimmed);
      setIsChangingEmail(false);
      setNewEmail('');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : t('auth_something_wrong_retry'), 'error');
    } finally {
      setIsRequestingEmailChange(false);
    }
  };

  // PATCH /users/me only checks currentPassword against the stored hash when a new `password`
  // is present in the body, so this reuses that same endpoint rather than needing a dedicated route
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  const handleChangePassword = async () => {
    setPasswordError(null);
    if (!currentPassword || !newPassword) {
      setPasswordError(t('dashboard_password_missing_fields'));
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError(t('auth_password_min_length'));
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError(t('dashboard_password_mismatch'));
      return;
    }
    setIsSavingPassword(true);
    try {
      await apiFetch('/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, password: newPassword }),
      }, token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast(t('dashboard_password_changed'), 'success');
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : t('dashboard_change_password_error'));
    } finally {
      setIsSavingPassword(false);
    }
  };

  // Profile photo upload - mirrors AdminAccountAndSecurity.tsx's pattern exactly: POST /uploads
  // (generic authenticated upload, already used for product/category images) for the new file,
  // PATCH /users/me via updateCurrentUser for the profileImage URL, then best-effort delete the
  // old file so orphaned uploads don't pile up.
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [profileImagePreview, setProfileImagePreview] = useState<string | null>(user?.profileImage || null);

  useEffect(() => {
    setProfileImagePreview(user?.profileImage || null);
  }, [user?.profileImage]);

  const handleAvatarClick = () => avatarFileInputRef.current?.click();

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const previousImage = user?.profileImage;
    setIsUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { url } = await apiFetch<{ url: string }>('/uploads', { method: 'POST', body: formData }, token);
      setProfileImagePreview(url);
      await updateCurrentUser({ profileImage: url });
      if (previousImage) {
        apiFetch('/uploads', { method: 'DELETE', body: JSON.stringify({ url: previousImage }) }, token).catch(() => {});
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : t('dashboard_photo_upload_failed'), 'error');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    const previousImage = user?.profileImage;
    setProfileImagePreview(null);
    setIsUploadingAvatar(true);
    await updateCurrentUser({ profileImage: null });
    setIsUploadingAvatar(false);
    if (previousImage) {
      apiFetch('/uploads', { method: 'DELETE', body: JSON.stringify({ url: previousImage }) }, token).catch(() => {});
    }
  };

  // Real email-based 2FA (backend /auth/2fa/*, see AppContext) - unlike the admin account page,
  // customers opted in rather than being required, so this also supports disabling (which needs
  // the current password re-entered, per the backend route's contract).
  const [twoFAStep, setTwoFAStep] = useState<'idle' | 'awaiting-code' | 'awaiting-disable-password'>('idle');
  const [twoFACodeInput, setTwoFACodeInput] = useState('');
  const [disablePasswordInput, setDisablePasswordInput] = useState('');
  const [is2FABusy, setIs2FABusy] = useState(false);

  const handleStartEnable2FA = async () => {
    setIs2FABusy(true);
    const ok = await start2FASetup();
    setIs2FABusy(false);
    if (ok) setTwoFAStep('awaiting-code');
  };

  const handleConfirmEnable2FA = async () => {
    setIs2FABusy(true);
    const ok = await confirm2FASetup(twoFACodeInput.trim());
    setIs2FABusy(false);
    if (ok) {
      setTwoFAStep('idle');
      setTwoFACodeInput('');
    }
  };

  const handleConfirmDisable2FA = async () => {
    setIs2FABusy(true);
    const ok = await disable2FA(disablePasswordInput);
    setIs2FABusy(false);
    if (ok) {
      setTwoFAStep('idle');
      setDisablePasswordInput('');
    }
  };

  const handleCancel2FAStep = () => {
    setTwoFAStep('idle');
    setTwoFACodeInput('');
    setDisablePasswordInput('');
  };

  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
  const [showAddressModal, setShowAddressModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState<SavedAddress | null>(null);
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [selectedMapAddressId, setSelectedMapAddressId] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    if (!token) return;
    try {
      const { addresses: fetched } = await apiFetch<{ addresses: SavedAddress[] }>('/addresses', {}, token);
      setAddresses(fetched);
    } catch (e) {
      console.error('Error fetching addresses:', e);
    } finally {
      setIsLoadingAddresses(false);
    }
  }, [token]);

  useEffect(() => { loadAddresses(); }, [loadAddresses]);

  const handleSaveAddressEntry = async (data: Omit<SavedAddress, 'id' | 'lat' | 'lng'>) => {
    if (!token) return;
    setIsSavingAddress(true);
    try {
      if (editingAddress) {
        await apiFetch(`/addresses/${editingAddress.id}`, { method: 'PATCH', body: JSON.stringify(data) }, token);
      } else {
        await apiFetch('/addresses', { method: 'POST', body: JSON.stringify(data) }, token);
      }
      await loadAddresses();
      setShowAddressModal(false);
      setEditingAddress(null);
      showToast(t('dashboard_address_saved'), 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : t('dashboard_address_save_failed'), 'error');
    } finally {
      setIsSavingAddress(false);
    }
  };

  const handleSetDefaultAddress = async (address: SavedAddress) => {
    if (!token || address.isDefault) return;
    try {
      await apiFetch(`/addresses/${address.id}/default`, { method: 'POST' }, token);
      await loadAddresses();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : t('dashboard_address_save_failed'), 'error');
    }
  };

  const handleDeleteAddress = async (address: SavedAddress) => {
    if (!token || !window.confirm(t('dashboard_confirm_delete_address'))) return;
    try {
      await apiFetch(`/addresses/${address.id}`, { method: 'DELETE' }, token);
      await loadAddresses();
      setSelectedMapAddressId((prev) => (prev === address.id ? null : prev));
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : t('dashboard_address_save_failed'), 'error');
    }
  };

  // A small, honest touch - pick an icon by what the admin-free-text label actually says, rather
  // than a generic pin for every card. Falls back to the generic pin for anything else.
  const addressIconFor = (label: string) => {
    const lower = label.toLowerCase();
    if (lower.includes('home')) return Home;
    if (lower.includes('office') || lower.includes('work')) return Building2;
    if (lower.includes('warehouse') || lower.includes('shop') || lower.includes('store')) return Package;
    return MapPin;
  };

  // Re-adds a past order's items to the cart using each product's *current* data (price, stock,
  // images) rather than the order's own snapshot - a "buy again" should reflect what the item
  // actually costs and looks like today, not what it cost when this order was placed. Items whose
  // product was deleted since, or whose exact color/size no longer exists, are skipped with a
  // toast rather than silently failing or adding something the shopper didn't ask for.
  const handleReorder = (order: Order) => {
    let addedCount = 0;
    let skippedCount = 0;
    for (const item of order.items) {
      const currentProduct = products.find((p) => p.id === item.productId);
      if (!currentProduct) {
        skippedCount++;
        continue;
      }
      if (item.selectedColor || item.selectedSize) {
        const variant = currentProduct.variants?.find(
          (v) => v.color === item.selectedColor && v.size === item.selectedSize
        );
        if (!variant || variant.stock <= 0) {
          skippedCount++;
          continue;
        }
        addToCart({ ...currentProduct, selectedColor: item.selectedColor, selectedSize: item.selectedSize }, item.quantity);
      } else {
        if (currentProduct.stock <= 0) {
          skippedCount++;
          continue;
        }
        addToCart(currentProduct, item.quantity);
      }
      addedCount++;
    }
    if (addedCount > 0) {
      showToast(
        skippedCount > 0 ? t('dashboard_reorder_partial', { added: addedCount, skipped: skippedCount }) : t('dashboard_reorder_success'),
        skippedCount > 0 ? 'info' : 'success'
      );
      navigate('/cart');
    } else {
      showToast(t('dashboard_reorder_none_available'), 'error');
    }
  };

  const NAV_ITEMS: { key: string; labelKey: string; icon: React.ElementType }[] = [
    { key: 'orders', labelKey: 'dashboard_my_orders', icon: Package },
    { key: 'wallet', labelKey: 'dashboard_my_wallet', icon: Wallet },
    { key: 'wishlist', labelKey: 'dashboard_wishlist', icon: Heart },
    { key: 'profile', labelKey: 'dashboard_profile_settings', icon: User },
    { key: 'address', labelKey: 'dashboard_address_book', icon: MapPin },
  ];

  const TAB_SUBTITLES: Record<string, string> = {
    orders: t('dashboard_orders_subtitle'),
    wallet: t('dashboard_wallet_subtitle'),
    wishlist: t('dashboard_wishlist_subtitle'),
    profile: t('dashboard_profile_subtitle'),
    address: t('dashboard_address_subtitle'),
  };

  const sidebarContent = (
    <>
      <div className="flex flex-col items-center text-center px-6 pt-8 pb-6">
        <Link to="/" className="flex items-center gap-2 mb-2">
          <KuISOKOLogoSVG className="h-7 w-auto" />
        </Link>
        <p className="text-sm text-slate-400 dark:text-slate-500 font-medium">{t('dashboard_my_account')}</p>
      </div>

      <nav className="flex-1 px-4 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map(({ key, labelKey, icon: Icon }) => (
          <button
            key={key}
            onClick={() => { setActiveTab(key); setSelectedOrder(null); setIsMobileMenuOpen(false); }}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-base font-bold transition-all ${
              activeTab === key
                ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Icon size={20} />
            {t(labelKey)}
            {key === 'wishlist' && wishlist.length > 0 && (
              <span className="ml-auto bg-rose-500 text-white text-[10px] font-black min-w-[18px] h-4.5 px-1 flex items-center justify-center rounded-full">
                {wishlist.length}
              </span>
            )}
          </button>
        ))}

        <div className="my-4 border-t border-slate-100 dark:border-slate-800" />

        <button
          onClick={toggleTheme}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-base font-bold text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          {theme === 'light' ? <Moon size={20} /> : <Sun size={20} />}
          {theme === 'light' ? t('dashboard_dark_mode') : t('dashboard_light_mode')}
        </button>
      </nav>

      <div className="p-4 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3 mb-4 px-2">
          {user?.profileImage ? (
            <div className="w-11 h-11 rounded-full bg-cover bg-center shrink-0" style={{ backgroundImage: `url('${user.profileImage}')` }} />
          ) : (
            <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-sm shrink-0">
              {getInitials(user?.name || '')}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-bold text-slate-900 dark:text-emerald-50 truncate">{user?.name}</p>
            <p className="text-sm text-emerald-600 dark:text-emerald-400 font-medium">{t('dashboard_customer')}</p>
          </div>
        </div>
        <button
          onClick={() => { logout(); navigate('/'); }}
          className="w-full flex items-center justify-center gap-2 rounded-xl h-11 px-4 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 dark:hover:text-rose-400 transition-all text-sm font-bold"
        >
          <LogOut size={18} />
          {t('dashboard_logout')}
        </button>
      </div>
    </>
  );

  return (
    <div className="flex h-screen overflow-hidden bg-[#FBF8F2] dark:bg-slate-950 text-slate-900 dark:text-emerald-50 transition-colors duration-300">
      {isMobileMenuOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden" onClick={() => setIsMobileMenuOpen(false)} />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 flex-shrink-0 border-r border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-300 lg:static lg:z-auto lg:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>

      <main ref={mainRef} className="flex-1 min-w-0 flex flex-col overflow-y-auto overscroll-y-contain">
        <div className="lg:hidden flex items-center justify-between px-4 h-16 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 sticky top-0 z-30">
          <Link to="/" className="shrink-0">
            <KuISOKOLogoSVG className="h-6 w-auto" />
          </Link>
          <p className="flex-1 min-w-0 text-center font-bold text-slate-900 dark:text-emerald-50 truncate px-3">
            {selectedOrder ? t('dashboard_order_details') : t(NAV_ITEMS.find(i => i.key === activeTab)?.labelKey || 'dashboard_my_orders')}
          </p>
          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label="Open menu"
          >
            <Menu size={22} />
          </button>
        </div>

        <div className="max-w-4xl w-full mx-auto px-2 sm:px-6 lg:px-10 py-6 sm:py-10">
          {activeTab === 'orders' && (
            <>
              {selectedOrder ? (() => {
                const StatusIcon = TRACKING_ICONS[selectedOrder.status] || Package;
                const statusBanner = (() => {
                  switch (selectedOrder.status) {
                    case 'Pending':
                      return { title: t('order_status_banner_pending_title'), subtitle: t('order_status_banner_pending_subtitle') };
                    case 'Processing':
                      return { title: t('order_status_banner_processing_title'), subtitle: t('order_status_banner_processing_subtitle') };
                    case 'Shipped':
                      return {
                        title: t('order_status_banner_shipped_title'),
                        subtitle: selectedOrder.riderName ? t('order_status_banner_shipped_subtitle_rider', { rider: selectedOrder.riderName }) : t('order_status_banner_shipped_subtitle'),
                      };
                    case 'Delivered':
                      return {
                        title: t('order_status_banner_delivered_title'),
                        subtitle: selectedOrder.deliveryConfirmedAt ? t('order_status_banner_delivered_subtitle', { date: formatOrderCardDate(selectedOrder.deliveryConfirmedAt) }) : '',
                      };
                    case 'Cancelled':
                      return { title: t('order_status_banner_cancelled_title'), subtitle: t('order_status_banner_cancelled_subtitle') };
                    case 'Returned':
                    default:
                      return { title: t('order_status_banner_returned_title'), subtitle: t('order_status_banner_returned_subtitle') };
                  }
                })();
                const STEP_ORDER: Order['status'][] = ['Pending', 'Processing', 'Shipped', 'Delivered'];
                const stepIndex = STEP_ORDER.indexOf(selectedOrder.status);

                return (
                <div className="space-y-6 sm:space-y-8">
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <button onClick={() => setSelectedOrder(null)} className="text-emerald-600 dark:text-emerald-400 text-sm font-bold hover:underline">
                      ← {t('dashboard_back_to_orders')}
                    </button>
                    <button
                      onClick={() => handleReorder(selectedOrder)}
                      className="flex items-center gap-1.5 text-xs font-bold bg-orange-500 hover:bg-orange-600 text-white px-3.5 py-1.5 rounded-full transition-colors"
                    >
                      <RefreshCw size={13} /> {t('dashboard_buy_again')}
                    </button>
                  </div>

                  <div>
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-emerald-50 tracking-tight">{t('dashboard_order_details')}</h1>
                    <p className="text-slate-500 dark:text-slate-400 mt-1">
                      {t('dashboard_order_id')}: {selectedOrder.orderNumber || selectedOrder.id} • {t('dashboard_order_date')}: {formatOrderCardDate(selectedOrder.date)}
                    </p>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 sm:p-6 flex items-center gap-4">
                    <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center shrink-0 ${ORDER_ICON_STYLES[selectedOrder.status]}`}>
                      <StatusIcon size={24} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-black text-slate-900 dark:text-emerald-50">{statusBanner.title}</p>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-bold rounded-full shrink-0 ${CUSTOMER_STATUS_STYLES[selectedOrder.status]}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${ORDER_STATUS_DOT[selectedOrder.status]}`} />
                          {t(`status_${selectedOrder.status.toLowerCase()}`)}
                        </span>
                      </div>
                      {statusBanner.subtitle && <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{statusBanner.subtitle}</p>}
                    </div>
                  </div>

                  {stepIndex !== -1 && (
                    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 sm:p-6">
                      <div className="flex items-center">
                        {STEP_ORDER.map((step, i) => {
                          const StepIcon = TRACKING_ICONS[step] || Package;
                          const reached = i <= stepIndex;
                          return (
                            <React.Fragment key={step}>
                              <div className="flex flex-col items-center gap-2 shrink-0">
                                <div className={`w-9 h-9 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-colors ${
                                  reached ? `${ORDER_STATUS_DOT[step]} text-white` : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600'
                                }`}>
                                  <StepIcon size={16} />
                                </div>
                                <span className={`text-[10px] sm:text-xs font-bold text-center whitespace-nowrap ${reached ? 'text-slate-900 dark:text-emerald-50' : 'text-slate-400 dark:text-slate-600'}`}>
                                  {t(`status_${step.toLowerCase()}`)}
                                </span>
                              </div>
                              {i < STEP_ORDER.length - 1 && (
                                <div className={`flex-1 h-1 mx-1 sm:mx-2 rounded-full -mt-5 ${i < stepIndex ? 'bg-emerald-500' : 'bg-slate-100 dark:bg-slate-800'}`} />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
                      <ShoppingBag size={16} className="text-slate-400 dark:text-slate-500" />
                      <h3 className="font-bold text-sm text-slate-900 dark:text-emerald-50">
                        {t('dashboard_items')} ({selectedOrder.items.length})
                      </h3>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {selectedOrder.items.map((item, idx) => (
                        <div key={idx} className="p-4 flex items-center gap-4">
                          <img src={item.images?.[0]} alt={item.name} className="w-16 h-16 rounded-xl object-cover bg-slate-100 dark:bg-slate-800 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-slate-900 dark:text-emerald-50 truncate">{item.name}</p>
                            {(item.selectedColor || item.selectedSize) && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {[item.selectedColor, item.selectedSize].filter(Boolean).join(' / ')}
                              </p>
                            )}
                            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                              {item.quantity} × {getFormattedPrice(item.price)}
                            </p>
                          </div>
                          <span className="font-bold text-slate-900 dark:text-emerald-50 shrink-0">{getFormattedPrice(item.price * item.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-5 space-y-2 text-sm">
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>{t('cart_subtotal')}</span>
                      <span>{getFormattedPrice(selectedOrder.subtotal ?? selectedOrder.total)}</span>
                    </div>
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>{t('dashboard_shipping_fee')}</span>
                      <span>{getFormattedPrice(selectedOrder.shippingFee ?? 0)}</span>
                    </div>
                    {!!selectedOrder.discountAmount && (
                      <div className="flex justify-between text-rose-500">
                        <span>{t('cart_discount')}</span>
                        <span>-{getFormattedPrice(selectedOrder.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-black text-base text-slate-900 dark:text-emerald-50 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span>{t('cart_total')}</span>
                      <span>{getFormattedPrice(selectedOrder.total)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <h3 className="font-bold text-slate-900 dark:text-emerald-50 mb-3 text-sm flex items-center gap-2">
                        <MapPin size={15} className="text-slate-400 dark:text-slate-500" /> {t('dashboard_delivery_address')}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{selectedOrder.deliveryAddress.fullName}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{selectedOrder.deliveryAddress.streetAddress}, {selectedOrder.deliveryAddress.cityTown}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{selectedOrder.deliveryAddress.district}, {selectedOrder.deliveryAddress.country}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-400">{selectedOrder.deliveryAddress.phoneNumber}</p>
                    </div>

                    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <h3 className="font-bold text-slate-900 dark:text-emerald-50 mb-3 text-sm flex items-center gap-2">
                        <CreditCard size={15} className="text-slate-400 dark:text-slate-500" /> {t('dashboard_payment_status')}
                      </h3>
                      <span className={`inline-flex items-center px-3 py-1 text-xs font-bold rounded-full ${
                        selectedOrder.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-700' : selectedOrder.paymentStatus === 'failed' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {selectedOrder.paymentStatus === 'paid' ? t('dashboard_paid') : selectedOrder.paymentStatus === 'failed' ? t('dashboard_payment_failed') : t('dashboard_unpaid')}
                      </span>
                      {selectedOrder.paymentMethod && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">{selectedOrder.paymentMethod}</p>}
                    </div>
                  </div>

                  {selectedOrder.status === 'Shipped' && selectedOrder.deliveryVerificationCode && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900 rounded-2xl p-5 sm:p-6 flex items-center gap-4">
                      <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                        <KeyRound size={20} />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-emerald-50">{t('order_verification_code_title')}</p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{t('order_verification_code_subtitle')}</p>
                        <p className="text-2xl font-black tracking-[0.3em] text-emerald-800 dark:text-emerald-400 mt-1.5">{selectedOrder.deliveryVerificationCode}</p>
                      </div>
                    </div>
                  )}

                  {selectedOrder.status === 'Shipped' && selectedOrder.riderId && (
                    <RiderLocationMap orderId={selectedOrder.id} riderName={selectedOrder.riderName} />
                  )}

                  {selectedOrder.status === 'Delivered' && (
                    <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900 rounded-2xl p-6 sm:p-8 text-center">
                      <div className="w-14 h-14 rounded-full bg-emerald-700 text-white flex items-center justify-center mx-auto mb-3">
                        <PackageCheck size={26} />
                      </div>
                      <p className="font-black text-lg text-slate-900 dark:text-emerald-50">{t('order_delivered_thank_you_title')}</p>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 max-w-sm mx-auto">{t('order_delivered_thank_you_message')}</p>
                    </div>
                  )}

                  {selectedOrder.returnRequest && (
                    <div className={`rounded-2xl p-5 sm:p-6 border ${
                      selectedOrder.returnRequest.status === 'pending'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-100 dark:border-amber-900'
                        : selectedOrder.returnRequest.status === 'approved'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-900'
                        : 'bg-rose-50 dark:bg-rose-950/40 border-rose-100 dark:border-rose-900'
                    }`}>
                      <p className="font-bold text-slate-900 dark:text-emerald-50">
                        {selectedOrder.returnRequest.status === 'pending' && t('order_return_pending_title')}
                        {selectedOrder.returnRequest.status === 'approved' && t('order_return_approved_title')}
                        {selectedOrder.returnRequest.status === 'rejected' && t('order_return_rejected_title')}
                      </p>
                      {selectedOrder.returnRequest.status === 'rejected' && selectedOrder.returnRequest.adminNote && (
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5">{selectedOrder.returnRequest.adminNote}</p>
                      )}
                    </div>
                  )}

                  {selectedOrder.status === 'Delivered' && (!selectedOrder.returnRequest || selectedOrder.returnRequest.status === 'rejected') && (
                    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800">
                      {showReturnForm ? (
                        <div className="space-y-3">
                          <textarea
                            rows={3}
                            value={returnReason}
                            onChange={(e) => setReturnReason(e.target.value)}
                            placeholder={t('order_return_reason_placeholder')}
                            disabled={isSubmittingReturn}
                            className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100 disabled:opacity-60 resize-none"
                          />
                          <div className="flex gap-2">
                            <button
                              onClick={handleSubmitReturn}
                              disabled={isSubmittingReturn || !returnReason.trim()}
                              className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-sm hover:bg-emerald-800 transition-colors disabled:opacity-50"
                            >
                              {t('order_return_submit')}
                            </button>
                            <button
                              onClick={() => { setShowReturnForm(false); setReturnReason(''); }}
                              disabled={isSubmittingReturn}
                              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                            >
                              {t('dashboard_cancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          onClick={() => setShowReturnForm(true)}
                          className="flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                        >
                          <RefreshCw size={15} /> {t('order_request_return')}
                        </button>
                      )}
                    </div>
                  )}

                  {selectedOrder.trackingHistory && selectedOrder.trackingHistory.length > 0 && (
                    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-100 dark:border-slate-800">
                      <h3 className="font-bold text-slate-900 dark:text-emerald-50 mb-4 text-sm flex items-center gap-2">
                        <Clock size={15} className="text-slate-400 dark:text-slate-500" /> {t('dashboard_tracking_history')}
                      </h3>
                      <div className="space-y-5">
                        {selectedOrder.trackingHistory.map((event, idx) => {
                          const Icon = TRACKING_ICONS[event.status] || CheckCircle2;
                          const iconStyle = ORDER_ICON_STYLES[event.status as Order['status']] || 'bg-emerald-50 text-emerald-600 border-emerald-100';
                          const isLast = idx === selectedOrder.trackingHistory!.length - 1;
                          return (
                            <div key={idx} className="flex gap-4">
                              <div className="flex flex-col items-center">
                                <div className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${iconStyle}`}>
                                  <Icon size={16} />
                                </div>
                                {!isLast && <div className="w-px flex-1 bg-slate-200 dark:bg-slate-700 mt-1" />}
                              </div>
                              <div className="pb-5">
                                <p className="font-bold text-slate-900 dark:text-emerald-50 text-sm">{event.status}</p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">{formatOrderCardDate(event.date)}</p>
                                {event.description && <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{event.description}</p>}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
                );
              })() : (
                <>
                  <div className="mb-6 sm:mb-8">
                    <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-emerald-50 tracking-tight">{t(NAV_ITEMS[0].labelKey)}</h1>
                    <p className="text-slate-500 dark:text-slate-400 mt-1">{TAB_SUBTITLES.orders}</p>
                  </div>

                  {(() => {
                    const orderCounts = {
                      Pending: userOrders.filter((o) => o.status === 'Pending').length,
                      Processing: userOrders.filter((o) => o.status === 'Processing').length,
                      Shipped: userOrders.filter((o) => o.status === 'Shipped').length,
                      Delivered: userOrders.filter((o) => o.status === 'Delivered').length,
                    };
                    const statCards: { key: keyof typeof orderCounts | 'Total'; labelKey: string; value: number; icon: React.ElementType; iconClass: string }[] = [
                      { key: 'Total', labelKey: 'dashboard_orders_total', value: userOrders.length, icon: Receipt, iconClass: 'bg-blue-50 text-blue-600' },
                      { key: 'Pending', labelKey: 'status_pending', value: orderCounts.Pending, icon: Clock, iconClass: 'bg-amber-50 text-amber-600' },
                      { key: 'Shipped', labelKey: 'status_shipped', value: orderCounts.Shipped, icon: Truck, iconClass: 'bg-lime-50 text-lime-600' },
                      { key: 'Delivered', labelKey: 'status_delivered', value: orderCounts.Delivered, icon: CheckCircle2, iconClass: 'bg-emerald-50 text-emerald-600' },
                    ];
                    const allFilterTabs: { key: 'All' | Order['status']; labelKey: string; count: number }[] = [
                      { key: 'All', labelKey: 'dashboard_orders_all', count: userOrders.length },
                      { key: 'Pending', labelKey: 'status_pending', count: orderCounts.Pending },
                      { key: 'Shipped', labelKey: 'status_shipped', count: orderCounts.Shipped },
                      { key: 'Delivered', labelKey: 'status_delivered', count: orderCounts.Delivered },
                      { key: 'Processing', labelKey: 'status_processing', count: orderCounts.Processing },
                    ];
                    const filterTabs = allFilterTabs.filter((tab) => tab.key === 'All' || tab.count > 0);
                    const filteredOrders = orderStatusFilter === 'All' ? userOrders : userOrders.filter((o) => o.status === orderStatusFilter);
                    const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PER_PAGE));
                    const paginatedOrders = filteredOrders.slice((ordersPage - 1) * ORDERS_PER_PAGE, ordersPage * ORDERS_PER_PAGE);

                    return (
                      <>
                        {userOrders.length > 0 && (
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 mb-6">
                            {statCards.map(({ key, labelKey, value, icon: Icon, iconClass }) => (
                              <div key={key} className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center justify-between">
                                <div>
                                  <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">{t(labelKey)}</p>
                                  <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-emerald-50">{value}</h3>
                                </div>
                                <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center text-lg sm:text-xl shrink-0 ${iconClass}`}>
                                  <Icon size={20} />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {userOrders.length > 0 && (
                          <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-2 border-b border-slate-200 dark:border-slate-800 -mx-2 px-2 sm:mx-0 sm:px-0">
                            {filterTabs.map(({ key, labelKey, count }) => (
                              <button
                                key={key}
                                onClick={() => { setOrderStatusFilter(key); setOrdersPage(1); }}
                                className={`px-4 py-2 rounded-xl font-semibold text-xs sm:text-sm transition-all shrink-0 ${
                                  orderStatusFilter === key
                                    ? 'bg-orange-500 text-white shadow-sm'
                                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                {t(labelKey)} ({count})
                              </button>
                            ))}
                          </div>
                        )}

                        {filteredOrders.length > 0 ? (
                          <>
                            <div className="space-y-3">
                              {paginatedOrders.map((order) => {
                                const StatusIcon = TRACKING_ICONS[order.status] || Package;
                                const isDelivered = order.status === 'Delivered';
                                const dateLabel = isDelivered && order.deliveryConfirmedAt
                                  ? t('dashboard_delivered_on', { date: formatOrderCardDate(order.deliveryConfirmedAt) })
                                  : t('dashboard_placed_on', { date: formatOrderCardDate(order.date) });
                                return (
                                  <div
                                    key={order.id}
                                    onClick={() => setSelectedOrder(order)}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedOrder(order); } }}
                                    className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm hover:shadow-md transition-all flex flex-col md:flex-row items-start md:items-center justify-between gap-4 cursor-pointer"
                                  >
                                    <div className="flex items-center gap-4 min-w-0">
                                      <div className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center shrink-0 ${ORDER_ICON_STYLES[order.status]}`}>
                                        <StatusIcon size={22} />
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                                          <h4 className="font-bold text-slate-900 dark:text-emerald-50 text-sm sm:text-base truncate">Order #{order.orderNumber || order.id}</h4>
                                          <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full inline-flex items-center gap-1.5 shrink-0 ${CUSTOMER_STATUS_STYLES[order.status]}`}>
                                            <span className={`w-1.5 h-1.5 rounded-full ${ORDER_STATUS_DOT[order.status]}`} />
                                            {t(`status_${order.status.toLowerCase()}`)}
                                          </span>
                                          {order.returnRequest?.customerUnread && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" aria-hidden="true" />}
                                        </div>
                                        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-medium truncate">
                                          {order.items.length} {order.items.length === 1 ? t('dashboard_item') : t('dashboard_items')} • <span className="text-slate-700 dark:text-slate-300 font-semibold">{getFormattedPrice(order.total)}</span> • {dateLabel}
                                        </p>
                                      </div>
                                    </div>
                                    {isDelivered && (
                                      <div className="flex items-center gap-2 w-full md:w-auto justify-end shrink-0">
                                        <button
                                          onClick={(e) => { e.stopPropagation(); handleReorder(order); }}
                                          className="px-3 sm:px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-semibold text-xs transition-all shadow-sm"
                                        >
                                          {t('dashboard_buy_again')}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                            <DashboardPagination
                              currentPage={ordersPage}
                              totalPages={totalOrderPages}
                              onPageChange={setOrdersPage}
                              totalItems={filteredOrders.length}
                              itemsPerPage={ORDERS_PER_PAGE}
                              itemLabel={t('dashboard_orders_count_label')}
                              showingLabel={(start, end, total, label) => t('dashboard_showing_range', { start, end, total, label })}
                            />
                          </>
                        ) : (
                          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 text-center py-14">
                            <Package size={40} className="text-slate-300 dark:text-slate-700 mx-auto mb-4" />
                            <p className="text-slate-500 dark:text-slate-400">{t('dashboard_no_orders')}</p>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </>
              )}
            </>
          )}

          {activeTab === 'wallet' && (
            <>
              <div className="mb-6 sm:mb-8">
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-emerald-50 tracking-tight">{t('dashboard_my_wallet')}</h1>
                <p className="text-slate-500 dark:text-slate-400 mt-1">{TAB_SUBTITLES.wallet}</p>
              </div>
              <WalletPanel />
            </>
          )}

          {activeTab === 'wishlist' && (
            <>
              <div className="mb-6 sm:mb-8 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-emerald-50 tracking-tight">{t('dashboard_wishlist')}</h1>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">{TAB_SUBTITLES.wishlist}</p>
                </div>
                {wishlistProducts.length > 0 && (
                  <button
                    onClick={() => handleMoveAllToCart(wishlistProducts)}
                    className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm transition-colors shrink-0"
                  >
                    <ShoppingCart size={16} /> {t('dashboard_move_all_to_cart')}
                  </button>
                )}
              </div>

              {wishlistProducts.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 text-center py-14">
                  <Heart size={40} className="text-slate-300 dark:text-slate-700 mx-auto mb-4" />
                  <p className="text-slate-500 dark:text-slate-400">{t('dashboard_no_wishlist_items')}</p>
                </div>
              ) : (() => {
                const categories = Array.from(new Set(wishlistProducts.map((p) => p.category))).sort();
                const search = wishlistSearch.trim().toLowerCase();
                let visible = wishlistProducts
                  .filter((p) => wishlistCategory === 'All' || p.category === wishlistCategory)
                  .filter((p) => !search || p.name.toLowerCase().includes(search));
                if (wishlistSort === 'priceLowHigh') {
                  visible = [...visible].sort((a, b) => a.price * (1 - (a.discount || 0) / 100) - b.price * (1 - (b.discount || 0) / 100));
                } else if (wishlistSort === 'priceHighLow') {
                  visible = [...visible].sort((a, b) => b.price * (1 - (b.discount || 0) / 100) - a.price * (1 - (a.discount || 0) / 100));
                } else if (wishlistSort === 'stockStatus') {
                  visible = [...visible].sort((a, b) => a.stock - b.stock);
                }
                const totalWishlistPages = Math.max(1, Math.ceil(visible.length / WISHLIST_PER_PAGE));
                const paginatedWishlist = visible.slice((wishlistPage - 1) * WISHLIST_PER_PAGE, wishlistPage * WISHLIST_PER_PAGE);

                return (
                  <>
                    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 p-3 sm:p-4 rounded-xl mb-6">
                      <div className="relative flex-1 max-w-md">
                        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={wishlistSearch}
                          onChange={(e) => setWishlistSearch(e.target.value)}
                          placeholder={t('dashboard_search_wishlist_placeholder')}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        <select
                          value={wishlistCategory}
                          onChange={(e) => setWishlistCategory(e.target.value)}
                          className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                        >
                          <option value="All">{t('dashboard_all_categories')}</option>
                          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <select
                          value={wishlistSort}
                          onChange={(e) => setWishlistSort(e.target.value as WishlistSort)}
                          className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                        >
                          <option value="default">{t('dashboard_sort_default')}</option>
                          <option value="priceLowHigh">{t('dashboard_sort_price_low_high')}</option>
                          <option value="priceHighLow">{t('dashboard_sort_price_high_low')}</option>
                          <option value="stockStatus">{t('dashboard_sort_stock_status')}</option>
                        </select>
                      </div>
                    </div>

                    {visible.length === 0 ? (
                      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 text-center py-14">
                        <Search size={40} className="text-slate-300 dark:text-slate-700 mx-auto mb-4" />
                        <p className="text-slate-500 dark:text-slate-400">{t('dashboard_wishlist_no_matches')}</p>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6">
                          {paginatedWishlist.map((product) => {
                            const stockLevel = getStockLevel(product.stock);
                            const stockPill = stockLevel === 'out'
                              ? { label: t('dashboard_stock_pill_out'), className: 'bg-slate-800 text-white' }
                              : stockLevel === 'low'
                              ? { label: t('dashboard_stock_pill_low'), className: 'bg-orange-500 text-white' }
                              : { label: t('dashboard_stock_pill_in'), className: 'bg-emerald-600 text-white' };
                            const hasDiscount = (product.discount || 0) > 0;
                            const returnTo = '/dashboard?tab=wishlist';
                            return (
                              <div key={product.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm hover:shadow-md transition-all p-4 flex flex-col relative">
                                <button
                                  onClick={() => toggleWishlist(product.id)}
                                  className="absolute top-6 right-6 w-9 h-9 rounded-full bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm flex items-center justify-center text-rose-500 hover:bg-rose-500 hover:text-white transition-all z-10 shadow-sm"
                                  aria-label={t('product_remove_from_wishlist')}
                                >
                                  <Trash2 size={15} />
                                </button>
                                <Link to={`/product/${product.id}`} state={{ from: returnTo }} className="relative w-full aspect-square rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800 mb-4">
                                  <img src={product.images[0]} alt={product.name} className="w-full h-full object-contain p-2" />
                                  <span className={`absolute bottom-3 left-3 px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-wide shadow-sm ${stockPill.className}`}>
                                    {stockPill.label}
                                  </span>
                                </Link>
                                <div className="mb-4 flex-1">
                                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">{product.category}</span>
                                  {/* `line-clamp-1` sets its own `display: -webkit-box` - pairing it with `block` let
                                      Tailwind's later-in-the-stylesheet `.block{display:block}` win on equal
                                      specificity, silently cancelling the clamp and letting long names wrap freely. */}
                                  <Link to={`/product/${product.id}`} state={{ from: returnTo }} className="font-bold text-slate-900 dark:text-emerald-50 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors line-clamp-1 mt-0.5">
                                    {product.name}
                                  </Link>
                                  <div className="flex items-center gap-2 pt-1.5">
                                    <span className="font-black text-slate-900 dark:text-emerald-100">{getFormattedPrice(product.price * (1 - (product.discount || 0) / 100))}</span>
                                    {hasDiscount && <span className="text-xs text-slate-400 dark:text-slate-500 line-through">{getFormattedPrice(product.price)}</span>}
                                  </div>
                                </div>
                                <button
                                  onClick={() => handleMoveToCart(product)}
                                  disabled={stockLevel === 'out'}
                                  className="w-full py-2.5 px-4 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-orange-500 dark:hover:bg-orange-500 text-slate-700 dark:text-slate-200 hover:text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:hover:bg-slate-100 disabled:dark:hover:bg-slate-800 disabled:cursor-not-allowed"
                                >
                                  <ShoppingBag size={15} />
                                  {stockLevel === 'out' ? t('product_out_of_stock') : t('dashboard_move_to_cart')}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                        <DashboardPagination
                          currentPage={wishlistPage}
                          totalPages={totalWishlistPages}
                          onPageChange={setWishlistPage}
                          totalItems={visible.length}
                          itemsPerPage={WISHLIST_PER_PAGE}
                          itemLabel={t('dashboard_wishlist_count_label')}
                          showingLabel={(start, end, total, label) => t('dashboard_showing_range', { start, end, total, label })}
                        />
                      </>
                    )}
                  </>
                );
              })()}
            </>
          )}

          {activeTab === 'profile' && (
            <>
              <div className="mb-6 sm:mb-8">
                <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-emerald-50 tracking-tight">{t('dashboard_profile_settings')}</h1>
                <p className="text-slate-500 dark:text-slate-400 mt-1">{TAB_SUBTITLES.profile}</p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left column: avatar + security */}
                <div className="flex flex-col gap-6">
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6 shadow-sm flex flex-col items-center text-center transition-colors duration-300">
                    <div className="relative group mb-4">
                      <button
                        type="button"
                        onClick={handleAvatarClick}
                        disabled={isUploadingAvatar}
                        className="w-24 h-24 rounded-full overflow-hidden bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white font-bold text-2xl shadow-md disabled:opacity-60"
                        title={t('dashboard_upload_photo_hint')}
                      >
                        {profileImagePreview ? (
                          <img src={profileImagePreview} alt={fullName || 'Profile'} className="w-full h-full object-cover" />
                        ) : (
                          <span>{getInitials(fullName || 'U')}</span>
                        )}
                        <span className="absolute inset-0 rounded-full bg-slate-900/0 group-hover:bg-slate-900/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all">
                          <Camera size={22} className="text-white" />
                        </span>
                      </button>
                      {profileImagePreview && (
                        <button
                          type="button"
                          onClick={handleRemoveAvatar}
                          disabled={isUploadingAvatar}
                          className="absolute -top-1 -right-1 w-7 h-7 rounded-full bg-rose-500 text-white flex items-center justify-center shadow hover:bg-rose-600 transition-colors disabled:opacity-60"
                          title={t('dashboard_remove_photo')}
                          aria-label={t('dashboard_remove_photo')}
                        >
                          <X size={14} />
                        </button>
                      )}
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileChange}
                        className="hidden"
                      />
                    </div>
                    <h3 className="font-bold text-lg text-slate-900 dark:text-emerald-50">{fullName || t('dashboard_customer')}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                      <IdCard size={12} /> {t('dashboard_customer_id')}: #{user?.id}
                    </p>
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold mt-2 h-4">
                      {isUploadingAvatar ? t('dashboard_uploading') : ''}
                    </p>
                    {user?.isActive !== false && (
                      <div className="mt-2 inline-flex items-center px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 font-semibold text-xs border border-emerald-100 dark:border-emerald-900">
                        <span className="w-2 h-2 rounded-full bg-emerald-600 mr-2"></span> {t('dashboard_active_account')}
                      </div>
                    )}
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 p-6 shadow-sm transition-colors duration-300">
                    <h4 className="font-bold text-slate-900 dark:text-emerald-50 text-base mb-4 flex items-center">
                      <ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-400 mr-2" /> {t('dashboard_security_status')}
                    </h4>
                    <div className="space-y-3.5 text-sm mb-1">
                      {user?.registrationDate && (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 dark:text-slate-400">{t('dashboard_member_since')}</span>
                          <span className="font-semibold text-slate-900 dark:text-emerald-50">{formatOrderCardDate(user.registrationDate)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-slate-500 dark:text-slate-400 shrink-0">{t('dashboard_two_factor_auth')}</span>
                        {twoFAStep === 'idle' && (
                          user?.twoFactorEnabled ? (
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">{t('dashboard_2fa_enabled')}</span>
                              <button
                                onClick={() => setTwoFAStep('awaiting-disable-password')}
                                className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline"
                              >
                                {t('dashboard_2fa_disable')}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={handleStartEnable2FA}
                              disabled={is2FABusy}
                              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
                            >
                              {is2FABusy ? t('dashboard_sending') : t('dashboard_2fa_enable')}
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {twoFAStep === 'idle' && (
                      <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">{t('dashboard_2fa_description')}</p>
                    )}

                    {twoFAStep === 'awaiting-code' && (
                      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                        <label className="text-xs font-semibold text-slate-600 dark:text-emerald-300 flex items-center gap-1.5 mb-2">
                          <Mail size={13} /> {t('dashboard_2fa_enter_code')}
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          autoFocus
                          value={twoFACodeInput}
                          onChange={(e) => setTwoFACodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="000000"
                          className="w-full text-center tracking-[0.4em] text-lg font-bold px-5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-emerald-100 outline-none focus:ring-2 focus:ring-emerald-500 mb-3"
                        />
                        <div className="flex gap-2">
                          <button onClick={handleCancel2FAStep} className="flex-1 px-4 py-2 rounded-lg text-sm font-bold border-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                            {t('dashboard_cancel')}
                          </button>
                          <button
                            onClick={handleConfirmEnable2FA}
                            disabled={is2FABusy || twoFACodeInput.length !== 6}
                            className="flex-1 px-4 py-2 rounded-lg text-sm font-bold bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
                          >
                            {is2FABusy ? t('dashboard_2fa_confirming') : t('dashboard_2fa_confirm')}
                          </button>
                        </div>
                      </div>
                    )}

                    {twoFAStep === 'awaiting-disable-password' && (
                      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                        <label className="text-xs font-semibold text-slate-600 dark:text-emerald-300 mb-2 block">
                          {t('dashboard_2fa_enter_password_to_disable')}
                        </label>
                        <input
                          type="password"
                          autoFocus
                          value={disablePasswordInput}
                          onChange={(e) => setDisablePasswordInput(e.target.value)}
                          className="w-full px-5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-emerald-100 outline-none focus:ring-2 focus:ring-emerald-500 mb-3"
                        />
                        <div className="flex gap-2">
                          <button onClick={handleCancel2FAStep} className="flex-1 px-4 py-2 rounded-lg text-sm font-bold border-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
                            {t('dashboard_cancel')}
                          </button>
                          <button
                            onClick={handleConfirmDisable2FA}
                            disabled={is2FABusy || !disablePasswordInput}
                            className="flex-1 px-4 py-2 rounded-lg text-sm font-bold bg-rose-600 text-white hover:bg-rose-700 transition-colors disabled:opacity-60"
                          >
                            {is2FABusy ? t('dashboard_2fa_disabling') : t('dashboard_2fa_disable')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right column: forms */}
                <div className="lg:col-span-2 flex flex-col gap-6">
                  <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-8 border border-slate-100 dark:border-slate-800 shadow-sm transition-colors duration-300">
                    <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <h3 className="font-bold text-lg text-slate-900 dark:text-emerald-50">{t('dashboard_personal_information')}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('dashboard_personal_information_subtitle')}</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <User size={18} />
                      </div>
                    </div>
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                          <label htmlFor="fullName" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                            {t('auth_full_name')}
                          </label>
                          <input
                            id="fullName"
                            type="text"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                            placeholder={t('dashboard_enter_full_name')}
                          />
                        </div>
                        <div>
                          <label htmlFor="username" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                            {t('auth_username')}
                          </label>
                          <div className="relative">
                            <input
                              id="username"
                              type="text"
                              autoComplete="username"
                              minLength={3}
                              maxLength={20}
                              pattern="[a-zA-Z0-9_]+"
                              title={t('auth_username_hint')}
                              value={username}
                              onChange={(e) => setUsername(e.target.value)}
                              className={`w-full px-4 py-2.5 pr-9 rounded-xl bg-slate-50 dark:bg-slate-800 border outline-none focus:ring-2 focus:border-transparent text-sm text-slate-900 dark:text-emerald-100 ${
                                usernameStatus === 'taken' || usernameStatus === 'invalid'
                                  ? 'border-rose-300 focus:ring-rose-600'
                                  : usernameStatus === 'available'
                                  ? 'border-emerald-300 focus:ring-emerald-500'
                                  : 'border-slate-200 dark:border-slate-700 focus:ring-emerald-500'
                              }`}
                            />
                            <span className="absolute inset-y-0 right-3 flex items-center">
                              {usernameStatus === 'checking' && <Loader2 size={16} className="animate-spin text-slate-400" />}
                              {usernameStatus === 'available' && <Check size={16} className="text-emerald-600" />}
                              {(usernameStatus === 'taken' || usernameStatus === 'invalid') && <X size={16} className="text-rose-500" />}
                            </span>
                          </div>
                          {usernameStatus === 'taken' ? (
                            <div className="mt-1.5">
                              <p className="text-xs font-semibold text-rose-600">{t('auth_username_taken')}</p>
                              {usernameSuggestions.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 mt-2">
                                  {usernameSuggestions.map((suggestion) => (
                                    <button
                                      type="button"
                                      key={suggestion}
                                      onClick={() => setUsername(suggestion)}
                                      className="text-xs px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900 font-semibold transition-colors"
                                    >
                                      {suggestion}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : usernameStatus === 'invalid' ? (
                            <p className="mt-1.5 text-xs font-semibold text-rose-600">{t('auth_username_hint')}</p>
                          ) : usernameStatus === 'available' ? (
                            <p className="mt-1.5 text-xs font-semibold text-emerald-600">{t('auth_username_available')}</p>
                          ) : null}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                          <label htmlFor="phoneNumber" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                            {t('auth_phone_number')}
                          </label>
                          <input
                            id="phoneNumber"
                            type="tel"
                            value={phoneNumber}
                            onChange={(e) => setPhoneNumber(e.target.value)}
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                            placeholder={t('dashboard_enter_phone_number')}
                          />
                        </div>
                        <div>
                          <label htmlFor="email" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                            {t('auth_email')}
                          </label>
                          <input
                            id="email"
                            type="email"
                            value={user?.email || ''}
                            readOnly
                            disabled
                            className="w-full px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 outline-none text-sm text-slate-500 dark:text-slate-500 cursor-not-allowed"
                          />
                        </div>
                      </div>

                      <div>
                        {pendingEmailChange && (
                          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium mb-2">
                            {t('dashboard_email_change_pending', { email: pendingEmailChange })}
                          </p>
                        )}
                        {isChangingEmail ? (
                          <div className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <div>
                              <label htmlFor="newEmail" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                                {t('dashboard_new_email')}
                              </label>
                              <input
                                id="newEmail"
                                type="email"
                                value={newEmail}
                                onChange={(e) => setNewEmail(e.target.value)}
                                placeholder={t('dashboard_enter_new_email')}
                                className="w-full px-4 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                              />
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={handleRequestEmailChange}
                                disabled={isRequestingEmailChange || !newEmail.trim()}
                                className="px-4 py-2 rounded-lg font-bold text-white bg-orange-500 hover:bg-orange-600 transition-colors text-sm active:scale-95 disabled:opacity-60"
                              >
                                {isRequestingEmailChange ? t('dashboard_sending') : t('dashboard_send_verification')}
                              </button>
                              <button
                                onClick={() => { setIsChangingEmail(false); setNewEmail(''); }}
                                className="px-4 py-2 rounded-lg font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-sm"
                              >
                                {t('dashboard_cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => setIsChangingEmail(true)}
                            className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            {t('dashboard_change_email')}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex justify-end pt-6 mt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        onClick={handleUpdateProfile}
                        disabled={isSavingProfile || usernameStatus === 'taken' || usernameStatus === 'invalid' || usernameStatus === 'checking'}
                        className="px-6 py-3 rounded-xl font-bold bg-orange-500 text-white hover:bg-orange-600 transition-colors shadow-lg active:scale-95 disabled:opacity-60"
                      >
                        {isSavingProfile ? t('dashboard_saving') : t('dashboard_update_profile')}
                      </button>
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-8 border border-slate-100 dark:border-slate-800 shadow-sm transition-colors duration-300">
                    <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <h3 className="font-bold text-lg text-slate-900 dark:text-emerald-50">{t('dashboard_change_password')}</h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t('dashboard_change_password_subtitle')}</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <KeyRound size={18} />
                      </div>
                    </div>
                    <div className="space-y-5">
                      <div>
                        <label htmlFor="currentPassword" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                          {t('dashboard_current_password')}
                        </label>
                        <div className="relative">
                          <input
                            id="currentPassword"
                            type={showCurrentPassword ? 'text' : 'password'}
                            autoComplete="off"
                            readOnly
                            onFocus={(e) => e.currentTarget.removeAttribute('readonly')}
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className="w-full px-4 py-2.5 pr-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword((v) => !v)}
                            className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                            aria-label={showCurrentPassword ? t('dashboard_hide_password') : t('dashboard_show_password')}
                          >
                            {showCurrentPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div>
                          <label htmlFor="newPassword" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                            {t('dashboard_new_password')}
                          </label>
                          <div className="relative">
                            <input
                              id="newPassword"
                              type={showNewPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="w-full px-4 py-2.5 pr-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword((v) => !v)}
                              className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                              aria-label={showNewPassword ? t('dashboard_hide_password') : t('dashboard_show_password')}
                            >
                              {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label htmlFor="confirmNewPassword" className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                            {t('dashboard_confirm_new_password')}
                          </label>
                          <div className="relative">
                            <input
                              id="confirmNewPassword"
                              type={showConfirmNewPassword ? 'text' : 'password'}
                              autoComplete="new-password"
                              value={confirmNewPassword}
                              onChange={(e) => setConfirmNewPassword(e.target.value)}
                              className="w-full px-4 py-2.5 pr-11 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500 text-sm text-slate-900 dark:text-emerald-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmNewPassword((v) => !v)}
                              className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                              aria-label={showConfirmNewPassword ? t('dashboard_hide_password') : t('dashboard_show_password')}
                            >
                              {showConfirmNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                        </div>
                      </div>
                      {passwordError && (
                        <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">{passwordError}</p>
                      )}
                    </div>
                    <div className="flex justify-end pt-6 mt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        onClick={handleChangePassword}
                        disabled={isSavingPassword || !currentPassword || !newPassword || !confirmNewPassword}
                        className="px-6 py-3 rounded-xl font-bold bg-orange-500 text-white hover:bg-orange-600 transition-colors shadow-lg active:scale-95 disabled:opacity-60"
                      >
                        {isSavingPassword ? t('dashboard_saving') : t('dashboard_change_password')}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'address' && (
            <>
              <div className="mb-6 sm:mb-8 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-emerald-50 tracking-tight">{t('dashboard_address_book')}</h1>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">{TAB_SUBTITLES.address}</p>
                </div>
                <button
                  onClick={() => { setEditingAddress(null); setShowAddressModal(true); }}
                  className="flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm transition-colors shrink-0"
                >
                  <Plus size={16} /> {t('dashboard_add_new_address')}
                </button>
              </div>

              {isLoadingAddresses ? (
                <div className="flex justify-center py-14">
                  <Loader2 size={28} className="animate-spin text-emerald-600" />
                </div>
              ) : addresses.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 text-center py-14">
                  <MapPin size={40} className="text-slate-300 dark:text-slate-700 mx-auto mb-4" />
                  <p className="text-slate-500 dark:text-slate-400">{t('dashboard_no_addresses')}</p>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-2 gap-3 sm:gap-5">
                    <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                        <MapPin size={20} />
                      </div>
                      <div>
                        <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('dashboard_total_addresses')}</p>
                        <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-emerald-50">{addresses.length}</h3>
                      </div>
                    </div>
                    <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm flex items-center gap-4">
                      <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                        <Home size={20} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('dashboard_default_address')}</p>
                        <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-emerald-50 truncate">
                          {addresses.find((a) => a.isDefault)?.label ?? t('dashboard_no_default_address')}
                        </h3>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                    {addresses.map((address) => {
                      const AddressIcon = addressIconFor(address.label);
                      const isSelected = selectedMapAddressId === address.id;
                      return (
                        <div
                          key={address.id}
                          onClick={() => setSelectedMapAddressId((prev) => (prev === address.id ? null : address.id))}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedMapAddressId((prev) => (prev === address.id ? null : address.id)); } }}
                          className={`bg-white dark:bg-slate-900 p-5 rounded-2xl border shadow-sm flex flex-col justify-between hover:shadow-md transition-all cursor-pointer ${
                            isSelected
                              ? 'border-emerald-500 dark:border-emerald-500 ring-2 ring-emerald-500/30'
                              : 'border-slate-100 dark:border-slate-800'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 mb-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                  <AddressIcon size={16} />
                                </div>
                                <h3 className="font-bold text-slate-900 dark:text-emerald-50 truncate">{address.label}</h3>
                              </div>
                              {address.isDefault && (
                                <span className="bg-emerald-600 text-white text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wide shrink-0">
                                  {t('dashboard_default_badge')}
                                </span>
                              )}
                            </div>
                            <div className="space-y-1 text-sm text-slate-600 dark:text-slate-400">
                              <p className="font-bold text-slate-900 dark:text-emerald-50">{address.fullName}</p>
                              <p>{address.streetAddress}{address.houseBuildingNumber ? `, ${address.houseBuildingNumber}` : ''}</p>
                              {address.additionalInfo && <p>{address.additionalInfo}</p>}
                              <p>{address.district}, {address.cityTown}</p>
                              <p>{address.country}</p>
                              <p className="flex items-center gap-1.5 pt-1 text-slate-700 dark:text-slate-300 font-semibold">
                                <Phone size={12} className="text-emerald-600" /> {address.phoneNumber}
                              </p>
                            </div>
                          </div>
                          <p className={`flex items-center gap-1.5 pt-3 mt-3 text-xs font-bold ${isSelected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>
                            <MapPin size={12} /> {t('dashboard_tap_to_view_map')}
                          </p>
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 text-xs font-bold"
                          >
                            <button
                              onClick={() => { setEditingAddress(address); setShowAddressModal(true); }}
                              className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 hover:underline"
                            >
                              <Pencil size={13} /> {t('dashboard_edit')}
                            </button>
                            {!address.isDefault && (
                              <button
                                onClick={() => handleSetDefaultAddress(address)}
                                className="text-slate-500 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
                              >
                                {t('dashboard_set_as_default')}
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteAddress(address)}
                              className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400 hover:underline"
                            >
                              <Trash2 size={13} /> {t('dashboard_delete')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {(() => {
                    if (!selectedMapAddressId) return null;
                    const selected = addresses.find((a) => a.id === selectedMapAddressId);
                    if (!selected) return null;
                    return (
                      <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm">
                        <h3 className="font-bold text-slate-900 dark:text-emerald-50 mb-1">{t('dashboard_delivery_location_title')}</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
                          {t('dashboard_delivery_location_subtitle', { label: selected.label })}
                        </p>
                        {selected.lat != null && selected.lng != null ? (
                          <AddressMapPreview key={selected.id} lat={selected.lat} lng={selected.lng} label={selected.label} />
                        ) : (
                          <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">{t('dashboard_location_unavailable')}</p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {showAddressModal && (
                <AddressFormModal
                  initialValues={editingAddress}
                  isSaving={isSavingAddress}
                  onClose={() => { setShowAddressModal(false); setEditingAddress(null); }}
                  onSubmit={handleSaveAddressEntry}
                />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export { UserDashboard };
