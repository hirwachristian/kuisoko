


import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ShoppingCart, User, Search, Menu, X, LayoutDashboard, LogIn, LogOut, Heart, MoreVertical, HelpCircle, Truck, Lock, FileText, Camera, Loader2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { useCartFly } from '../context/CartFlyContext';
import KuISOKOLogoSVG from './KuISOKOLogoSVG';
import LanguageSwitcher from './LanguageSwitcher';
import Banner from './Banner';
import { getInitials } from '../utils';
import { apiFetch, ApiError } from '../api';
import { Product } from '../types';

const Navbar = () => {
  const { cart, user, products, wishlist, t, showToast, logout, toggleFAQ, toggleShippingPolicy, togglePrivacyPolicy, toggleTermsOfService } = useAppContext();
  const { cartIconRef, cartBumpKey } = useCartFly();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [navbarSearchQuery, setNavbarSearchQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [isSearchingByImage, setIsSearchingByImage] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  // Banner + nav are wrapped together as a single sticky unit so the announcement marquee stays fixed too, not just the nav bar
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(96);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const updateHeight = () => {
      const height = el.offsetHeight;
      setHeaderHeight(height);
      document.documentElement.style.setProperty('--header-offset', `${height}px`);
    };
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Without this, swiping inside the mobile menu's own scrollable list "chains" past its end
  useBodyScrollLock(isMenuOpen);

  // Lets a shopper snap/pick a photo of a product and finds visually similar items in the catalog via the backend's perceptual-hash comparison, then hands the results to the Shop page the same way the cross-page About/Contact scroll does
  const handleImageSearch = async (file: File) => {
    setIsSearchingByImage(true);
    setIsMenuOpen(false);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const { products: results } = await apiFetch<{ products: Product[] }>('/products/search-by-image', {
        method: 'POST',
        body: formData,
      });
      if (results.length === 0) {
        showToast(t('nav_image_search_no_matches'), 'error');
        return;
      }
      navigate('/shop', { state: { imageSearchProducts: results } });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : t('nav_image_search_error'), 'error');
    } finally {
      setIsSearchingByImage(false);
    }
  };

  const handleCameraInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow picking the same file again later
    if (file) handleImageSearch(file);
  };

  // Top-level nav links: categories now live only in the Shop page's sidebar
  const navLinks: { to: string; labelKey: string; exact: boolean; sectionId?: string }[] = [
    { to: '/', labelKey: 'nav_home', exact: true },
    { to: '/shop', labelKey: 'nav_products', exact: false },
    { to: '/about', labelKey: 'nav_about_us', exact: false, sectionId: 'about' },
    { to: '/contact', labelKey: 'nav_contact_us', exact: false, sectionId: 'contact' },
  ];

  // On the Home page, About/Contact are in-page sections rather than separate routes, so the pathname alone can't tell us
  const [activeHomeSection, setActiveHomeSection] = useState<'home' | 'about' | 'contact'>('home');
  // While a nav click is driving a smooth scroll, ignore intermediate scroll-position updates
  const suppressScrollSyncRef = useRef(false);
  const scrollSettleTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (location.pathname !== '/') return;
    // Checking each section's top edge against the sticky header's height is more reliable than an IntersectionObserver band here
    const NAVBAR_OFFSET = headerHeight + 28;
    const computeFromScrollPosition = () => {
      const aboutTop = document.getElementById('about')?.getBoundingClientRect().top;
      const contactTop = document.getElementById('contact')?.getBoundingClientRect().top;
      if (contactTop !== undefined && contactTop <= NAVBAR_OFFSET) {
        setActiveHomeSection('contact');
      } else if (aboutTop !== undefined && aboutTop <= NAVBAR_OFFSET) {
        setActiveHomeSection('about');
      } else {
        // Contact is the last section before the footer
        const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        setActiveHomeSection(nearBottom && document.getElementById('contact') ? 'contact' : 'home');
      }
    };
    const handleScroll = () => {
      if (scrollSettleTimerRef.current) window.clearTimeout(scrollSettleTimerRef.current);
      // Only clears the suppression flag here, deliberately not also forcing a recompute
      scrollSettleTimerRef.current = window.setTimeout(() => {
        suppressScrollSyncRef.current = false;
      }, 150);
      if (suppressScrollSyncRef.current) return;
      computeFromScrollPosition();
    };
    // Also gated by suppression
    if (!suppressScrollSyncRef.current) computeFromScrollPosition();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollSettleTimerRef.current) window.clearTimeout(scrollSettleTimerRef.current);
    };
  }, [location.pathname, headerHeight]);

  // Sets the highlight immediately on click
  const activateHomeSection = (section: 'home' | 'about' | 'contact') => {
    suppressScrollSyncRef.current = true;
    setActiveHomeSection(section);
  };

  // Scrolls a section to just below the fixed header, computed directly from the header's current measured height
  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const offset = headerRef.current?.offsetHeight ?? headerHeight;
    const top = el.getBoundingClientRect().top + window.scrollY - offset - 16; // 16px breathing room
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  const isLinkActive = (to: string, exact: boolean) => {
    if (location.pathname === '/' && (to === '/about' || to === '/contact')) {
      return activeHomeSection === to.slice(1);
    }
    if (to === '/' && location.pathname === '/') {
      return activeHomeSection === 'home';
    }
    return exact ? location.pathname === to : location.pathname.startsWith(to);
  };

  // When About/Contact is clicked from some other page
  const [pendingSection, setPendingSection] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingSection || location.pathname !== '/') return;

    // Once the target section exists in the DOM, its layout still isn't necessarily final the very same frame
    const scrollOnceSettled = (el: HTMLElement) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          scrollToSection(pendingSection);
          activateHomeSection(pendingSection as 'about' | 'contact');
          setPendingSection(null);
        });
      });
    };

    const existing = document.getElementById(pendingSection);
    if (existing) {
      scrollOnceSettled(existing);
      return;
    }

    // Not mounted yet
    const observer = new MutationObserver(() => {
      const el = document.getElementById(pendingSection);
      if (el) {
        observer.disconnect();
        scrollOnceSettled(el);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    // Still bounded, so a target id that will genuinely never exist doesn't watch forever
    const giveUpTimer = window.setTimeout(() => {
      observer.disconnect();
      setPendingSection(null);
    }, 5000);

    return () => {
      observer.disconnect();
      window.clearTimeout(giveUpTimer);
    };
  }, [location.pathname, pendingSection]);

  const handleNavLinkClick = (e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>, link: (typeof navLinks)[number]) => {
    if (link.sectionId) {
      e.preventDefault();
      const wasMobileMenuOpen = isMenuOpen;
      // Suppress the scroll-position sync for the *entire* click-to-settle window, not just from partway through it
      suppressScrollSyncRef.current = true;
      setIsMenuOpen(false);
      if (location.pathname === '/') {
        // Waiting a frame after the menu-close lets its restorative scroll happen first, so this scroll is the one left standing
        const runScroll = () => {
          scrollToSection(link.sectionId!);
          activateHomeSection(link.sectionId as 'about' | 'contact');
        };
        if (wasMobileMenuOpen) {
          requestAnimationFrame(() => requestAnimationFrame(runScroll));
        } else {
          runScroll();
        }
      } else {
        setPendingSection(link.sectionId);
        // Tell MainLayout's route-change scroll reset to sit this one out
        navigate('/', { state: { skipScrollReset: true } });
      }
      return;
    }
    if (link.to === '/' && location.pathname === '/') {
      // Already on Home
      e.preventDefault();
      const wasMobileMenuOpen = isMenuOpen;
      // Same reasoning as the About/Contact case above
      suppressScrollSyncRef.current = true;
      setIsMenuOpen(false);
      // Closing the mobile menu releases the body scroll lock, whose cleanup jumps back to wherever the page was when the menu opened
      const runScrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        activateHomeSection('home');
      };
      if (wasMobileMenuOpen) {
        requestAnimationFrame(() => requestAnimationFrame(runScrollToTop));
      } else {
        runScrollToTop();
      }
      return;
    }
    setIsMenuOpen(false);
  };

  // Close the "more" dropdown on an outside click, so it behaves like a normal menu
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMoreMenuOpen]);

  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);

  const getSuggestions = (query: string) => {
    if (!query.trim()) return [];
    const lowerQuery = query.toLowerCase();
    const uniqueSuggestions = new Set<string>();
    // Only recommend in-stock products whose name actually starts with what's typed so far
    products.forEach(product => {
      if (product.stock > 0 && product.name.toLowerCase().startsWith(lowerQuery)) {
        uniqueSuggestions.add(product.name);
      }
    });
    return Array.from(uniqueSuggestions).slice(0, 5); // Limit to 5 suggestions
  };

  const suggestions = getSuggestions(navbarSearchQuery);

  // Shared by the Enter key, the search icon/button, and clicking a suggestion
  const submitSearch = (query: string) => {
    if (!query.trim()) return;
    navigate(`/shop?query=${encodeURIComponent(query.trim())}`);
    setIsMenuOpen(false); // Close mobile menu after search
    setShowSuggestions(false);
    searchInputRef.current?.blur();
    mobileSearchInputRef.current?.blur();
  };

  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') submitSearch(navbarSearchQuery);
  };

  const handleSuggestionClick = (suggestion: string) => {
    setNavbarSearchQuery(suggestion);
    submitSearch(suggestion);
  };

  const handleFocus = () => setShowSuggestions(true);
  // Delay long enough that a click on a suggestion registers before the dropdown unmounts
  const handleBlur = () => setTimeout(() => setShowSuggestions(false), 150);

  // Tracks the query's previous value so the effect below can tell "just got cleared" apart from the initial empty mount
  const prevSearchQueryRef = useRef('');

  useEffect(() => {
    // Close suggestions if the query is empty or component unmounts
    if (!navbarSearchQuery.trim()) {
      setShowSuggestions(false);
    }
    if (prevSearchQueryRef.current.trim() && !navbarSearchQuery.trim()) {
      navigate('/');
    }
    prevSearchQueryRef.current = navbarSearchQuery;
  }, [navbarSearchQuery]);

  const moreMenuItemClass = "flex items-center gap-3 w-full px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors";
  const mobileMenuItemClass = "flex items-center gap-3 text-base font-bold text-slate-900 w-full text-left";
  const mobileMenuIconClass = "w-8 h-8 rounded-lg flex items-center justify-center bg-slate-100 text-slate-500 shrink-0";

  return (
    <div ref={headerRef} className="sticky top-0 z-50">
      <Banner />
      <nav className="relative bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-sm transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-1 sm:px-1.5 lg:px-1.5">
        <div className="flex justify-between items-center h-20 gap-1">
          {/* A plain anchor so clicking the logo always does a full browser navigation back to "/" */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.location.href = '/';
            }}
            className="flex items-center shrink-0 lg:mr-12 xl:mr-16"
          >
            <KuISOKOLogoSVG className="h-11 lg:h-14 w-auto" />
          </a>

          {/* Desktop Search Input */}
          <div className="hidden lg:flex w-72 xl:w-96 shrink-0 relative">
            <button
              type="button"
              onClick={() => submitSearch(navbarSearchQuery)}
              className="absolute left-0 top-0 h-full px-4 flex items-center text-slate-400 dark:text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors"
              aria-label={t('nav_search_placeholder')}
            >
              <Search size={18} />
            </button>
            <input
              ref={searchInputRef}
              type="search"
              placeholder={t('nav_search_placeholder')}
              value={navbarSearchQuery}
              onChange={(e) => {
                const value = e.target.value;
                setNavbarSearchQuery(value);
                // Re-open the dropdown the instant there's something to match again
                setShowSuggestions(!!value.trim());
              }}
              onKeyDown={handleSearch}
              onFocus={handleFocus}
              onBlur={handleBlur}
              aria-label={t('nav_search_placeholder')}
              className="w-full pl-12 pr-11 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl focus:ring-2 focus:ring-emerald-800 dark:focus:ring-emerald-600 outline-none text-sm text-slate-900 dark:text-emerald-100 transition-all"
            />
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isSearchingByImage}
              className="absolute right-0 top-0 h-full px-3 flex items-center text-slate-400 dark:text-slate-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors disabled:opacity-60"
              aria-label={t('nav_search_by_photo')}
            >
              {isSearchingByImage ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
            </button>
            {showSuggestions && suggestions.length > 0 && navbarSearchQuery.trim() && (
              <div className="absolute top-full left-0 right-0 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl shadow-lg mt-2 overflow-hidden z-50">
                {suggestions.map((suggestion, index) => (
                  <button
                    key={index}
                    onClick={() => handleSuggestionClick(suggestion)}
                    className="block w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Hidden camera/photo input, shared by both the desktop and mobile search boxes */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleCameraInputChange}
            className="hidden"
          />

          {/* Desktop Nav Links */}
          <div className="hidden lg:flex items-center h-full flex-1 min-w-0 justify-center gap-1">
            {navLinks.map((link) => {
              const isActive = isLinkActive(link.to, link.exact);
              const linkClassName = `group px-4 xl:px-5 text-sm font-bold transition-all py-7 h-full flex items-center relative whitespace-nowrap ${
                isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400'
              }`;
              const underline = (
                <span
                  className={`absolute bottom-0 left-3 right-3 h-1 bg-emerald-700 dark:bg-emerald-500 rounded-t-full transition-transform duration-300 ${
                    isActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                ></span>
              );
              // About/Contact scroll to a section rather than truly navigate
              if (link.sectionId) {
                return (
                  <button
                    key={link.to}
                    type="button"
                    onClick={(e) => handleNavLinkClick(e, link)}
                    className={linkClassName}
                  >
                    {t(link.labelKey)}
                    {underline}
                  </button>
                );
              }
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={(e) => handleNavLinkClick(e, link)}
                  className={linkClassName}
                >
                  {t(link.labelKey)}
                  {underline}
                </Link>
              );
            })}
            <div className="pl-2 ml-1 border-l border-slate-200 dark:border-slate-800">
              <LanguageSwitcher />
            </div>
          </div>

          {/* Actions - kept to exactly three: Wishlist, Cart, and a "more" menu (account access +
              FAQ/Shipping/Privacy/Terms), plus the hamburger toggle for the mobile nav panel. */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <Link to="/wishlist" className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-emerald-700 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-xl relative transition-all"
              aria-label={t('nav_wishlist')}
            >
              <Heart size={20} />
              {wishlist.length > 0 && (
                <span className="absolute top-1 right-1 bg-rose-500 text-white text-[10px] font-black min-w-[18px] h-4.5 px-1 flex items-center justify-center rounded-full border-2 border-white dark:border-slate-950">
                  {wishlist.length}
                </span>
              )}
            </Link>
            <Link to="/cart" ref={cartIconRef as React.RefObject<HTMLAnchorElement>} className="w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-emerald-700 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-xl relative transition-all"
              aria-label={t('nav_cart')}
            >
              <motion.div key={cartBumpKey} initial={{ scale: 1 }} animate={{ scale: [1, 1.35, 1] }} transition={{ duration: 0.4, ease: 'easeOut' }}>
                <ShoppingCart size={20} />
              </motion.div>
              {cartCount > 0 && (
                <motion.span
                  key={`badge-${cartBumpKey}`}
                  initial={{ scale: 1 }}
                  animate={{ scale: [1, 1.5, 1] }}
                  transition={{ duration: 0.4, ease: 'easeOut' }}
                  className="absolute top-1 right-1 bg-orange-500 text-white text-[10px] font-black min-w-[18px] h-4.5 px-1 flex items-center justify-center rounded-full border-2 border-white dark:border-slate-950"
                >
                  {cartCount}
                </motion.span>
              )}
            </Link>

            <div className="relative hidden lg:block ml-2" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setIsMoreMenuOpen((prev) => !prev)}
                className={
                  user && user.role === 'user'
                    ? 'w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs shrink-0 hover:opacity-90 transition-opacity overflow-hidden'
                    : 'w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-emerald-700 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-xl transition-all'
                }
                aria-label={user && user.role === 'user' ? t('nav_my_dashboard') : t('nav_more')}
                aria-expanded={isMoreMenuOpen}
              >
                {user && user.role === 'user' ? (
                  user.profileImage ? (
                    <span className="w-full h-full bg-cover bg-center block" style={{ backgroundImage: `url('${user.profileImage}')` }} />
                  ) : (
                    getInitials(user.name || '')
                  )
                ) : (
                  <MoreVertical size={20} />
                )}
              </button>
              {isMoreMenuOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden z-50 py-2">
                  {!user ? (
                    <Link to="/signin" onClick={() => setIsMoreMenuOpen(false)} className={moreMenuItemClass}>
                      <LogIn size={16} /> {t('nav_sign_in')}
                    </Link>
                  ) : user.role === 'user' ? (
                    <Link to="/dashboard" onClick={() => setIsMoreMenuOpen(false)} className={moreMenuItemClass}>
                      <LayoutDashboard size={16} /> {t('nav_my_dashboard')}
                    </Link>
                  ) : (
                    <Link to="/admin" onClick={() => setIsMoreMenuOpen(false)} className={moreMenuItemClass}>
                      <LayoutDashboard size={16} /> {t('nav_admin_dashboard')}
                    </Link>
                  )}
                  <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />
                  <button type="button" onClick={() => { toggleFAQ(); setIsMoreMenuOpen(false); }} className={moreMenuItemClass}>
                    <HelpCircle size={16} /> {t('nav_faq')}
                  </button>
                  <button type="button" onClick={() => { toggleShippingPolicy(); setIsMoreMenuOpen(false); }} className={moreMenuItemClass}>
                    <Truck size={16} /> {t('shipping_policy_title')}
                  </button>
                  <button type="button" onClick={() => { togglePrivacyPolicy(); setIsMoreMenuOpen(false); }} className={moreMenuItemClass}>
                    <Lock size={16} /> {t('privacy_title')}
                  </button>
                  <button type="button" onClick={() => { toggleTermsOfService(); setIsMoreMenuOpen(false); }} className={moreMenuItemClass}>
                    <FileText size={16} /> {t('terms_title')}
                  </button>
                </div>
              )}
            </div>

            <button
              className="lg:hidden w-10 h-10 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-emerald-700 hover:bg-orange-50 dark:hover:bg-slate-800 rounded-xl"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={isMenuOpen ? t('nav_close_menu') : t('nav_open_menu')}
            >
              {isMenuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </div>
        </div>
      </div>


      {isMenuOpen && (
        // This panel is positioned relative to <nav> itself, so top-full
        <div
          className="lg:hidden bg-white border-t border-slate-200 fade-in absolute top-full left-0 w-full overflow-y-auto overscroll-contain z-40"
          style={{ height: `calc(100vh - ${headerHeight}px)` }}
        >
          <div className="p-6 pb-0">
           <div className="relative">
            <button
              type="button"
              onClick={() => submitSearch(navbarSearchQuery)}
              className="absolute left-0 top-0 h-full px-4 flex items-center text-slate-400 hover:text-emerald-700 transition-colors"
              aria-label={t('nav_search_placeholder')}
            >
              <Search size={18} />
            </button>
            <input
              ref={mobileSearchInputRef}
              type="search"
              placeholder={t('nav_search_placeholder')}
              value={navbarSearchQuery}
              onChange={(e) => {
                const value = e.target.value;
                setNavbarSearchQuery(value);
                // Re-open the dropdown the instant there's something to match again
                setShowSuggestions(!!value.trim());
              }}
              onKeyDown={handleSearch}
              onFocus={handleFocus}
              onBlur={handleBlur}
              aria-label={t('nav_search_placeholder')}
              className="w-full pl-12 pr-11 py-3 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-emerald-800 outline-none text-sm transition-all"
            />
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              disabled={isSearchingByImage}
              className="absolute right-0 top-0 h-full px-3 flex items-center text-slate-400 hover:text-emerald-700 transition-colors disabled:opacity-60"
              aria-label={t('nav_search_by_photo')}
            >
              {isSearchingByImage ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
            </button>
            {showSuggestions && suggestions.length > 0 && navbarSearchQuery.trim() && (
              <div className="absolute top-full left-0 right-0 bg-white border border-slate-100 rounded-xl shadow-lg mt-2 overflow-hidden z-50">
                {suggestions.map((suggestion, index) => (
                  <button
                    key={index}
                    onClick={() => handleSuggestionClick(suggestion)}
                    className="block w-full text-left px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
           </div>
          </div>
          <div className="p-6 space-y-6">
            {navLinks.map((link) => {
              const isActive = isLinkActive(link.to, link.exact);
              const mobileLinkClassName = `block text-xl font-black ${isActive ? 'text-emerald-700' : 'text-slate-900'}`;
              if (link.sectionId) {
                return (
                  <button
                    key={link.to}
                    type="button"
                    className={mobileLinkClassName}
                    onClick={(e) => handleNavLinkClick(e, link)}
                  >
                    {t(link.labelKey)}
                  </button>
                );
              }
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  className={mobileLinkClassName}
                  onClick={(e) => handleNavLinkClick(e, link)}
                >
                  {t(link.labelKey)}
                </Link>
              );
            })}

            <div className="pt-2 border-t border-slate-100 space-y-6">
              {!user ? (
                <Link to="/signin" onClick={() => setIsMenuOpen(false)} className={mobileMenuItemClass}>
                  <div className={mobileMenuIconClass}><LogIn size={16} /></div>
                  {t('nav_sign_in')}
                </Link>
              ) : user.role === 'user' ? (
                <Link to="/dashboard" onClick={() => setIsMenuOpen(false)} className={mobileMenuItemClass}>
                  <div className={mobileMenuIconClass}><LayoutDashboard size={16} /></div>
                  {t('nav_my_dashboard')}
                </Link>
              ) : (
                <Link to="/admin" onClick={() => setIsMenuOpen(false)} className={mobileMenuItemClass}>
                  <div className={mobileMenuIconClass}><LayoutDashboard size={16} /></div>
                  {t('nav_admin_dashboard')}
                </Link>
              )}
              <button type="button" onClick={() => { toggleFAQ(); setIsMenuOpen(false); }} className={mobileMenuItemClass}>
                <div className={mobileMenuIconClass}><HelpCircle size={16} /></div>
                {t('nav_faq')}
              </button>
              <button type="button" onClick={() => { toggleShippingPolicy(); setIsMenuOpen(false); }} className={mobileMenuItemClass}>
                <div className={mobileMenuIconClass}><Truck size={16} /></div>
                {t('shipping_policy_title')}
              </button>
              <button type="button" onClick={() => { togglePrivacyPolicy(); setIsMenuOpen(false); }} className={mobileMenuItemClass}>
                <div className={mobileMenuIconClass}><Lock size={16} /></div>
                {t('privacy_title')}
              </button>
              <button type="button" onClick={() => { toggleTermsOfService(); setIsMenuOpen(false); }} className={mobileMenuItemClass}>
                <div className={mobileMenuIconClass}><FileText size={16} /></div>
                {t('terms_title')}
              </button>
            </div>

            <div className="pt-2">
              <LanguageSwitcher dropUp />
            </div>

            {user && user.role === 'user' && (
              <button
                type="button"
                onClick={() => { setIsMenuOpen(false); logout(); navigate('/'); }}
                className={`${mobileMenuItemClass} mt-2`}
              >
                <div className={mobileMenuIconClass}><LogOut size={16} /></div>
                {t('dashboard_logout')}
              </button>
            )}
          </div>
        </div>
      )}
      </nav>
    </div>
  );
};

export default Navbar;
