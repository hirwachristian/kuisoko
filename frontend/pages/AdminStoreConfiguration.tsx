
import React, { useState, useEffect, useCallback } from 'react';
import { Globe, Eye, Megaphone, Plus, Pencil, Trash2, X, MapPin, Copyright, Settings, Truck, Phone } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { FooterLink, ShippingZone } from '../types';
import { apiFetch, ApiError } from '../api';
import ConfirmationModal from '../components/ConfirmationModal';
import WhatsAppIcon from '../components/WhatsAppIcon';
import AdminHomepageImages from '../components/AdminHomepageImages';

// LinkForm component for footer links management
const LinkForm: React.FC<{
  initialLink?: FooterLink;
  onSave: (link: FooterLink) => void;
  onCancel: () => void;
  title: string;
  submitLabel: string;
}> = ({ initialLink, onSave, onCancel, title, submitLabel }) => {
  const [label, setLabel] = useState(initialLink?.label || '');
  const [to, setTo] = useState(initialLink?.to || '');
  const canSave = label.trim().length > 0 && to.trim().length > 0;
  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50" onClick={onCancel}>
      <div
        className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-8 w-full max-w-md shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h3>
          <button
            onClick={onCancel}
            className="p-2 -mr-2 rounded-lg text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            aria-label="Close"
          >
            <X size={20} />
          </button>
        </div>
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Label</label>
        <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 mb-4" placeholder="e.g. Shop All" />
        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">URL Path</label>
        <input type="text" value={to} onChange={(e) => setTo(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 mb-6" placeholder="e.g. /shop" />
        <div className="flex gap-3">
          <button onClick={onCancel} className="flex-1 h-10 px-5 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">Cancel</button>
          <button
            onClick={() => canSave && onSave({ label: label.trim(), to: to.trim() })}
            disabled={!canSave}
            className="flex-1 h-10 px-5 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

const AdminStoreConfiguration: React.FC = () => {
  const { showToast, token, footerSettings, updateFooterLocation, updateFooterPhoneNumber, updateFooterWhatsappNumber, updateFooterEmail, updateFooterQuickLinks, updateFooterSupportLinks, updateFooterCopyrightText, updateStoreCoordinates, isMaintenanceMode, toggleMaintenanceMode } = useAppContext();

  const [makeWishlistPublic, setMakeWishlistPublic] = useState(false);
  const [showBrowsingHistory, setShowBrowsingHistory] = useState(true);

  const [locationInput, setLocationInput] = useState(footerSettings.locationLines.join('\n'));
  const [phoneNumberInput, setPhoneNumberInput] = useState(footerSettings.phoneNumber);
  const [whatsappNumberInput, setWhatsappNumberInput] = useState(footerSettings.whatsappNumber);
  const [emailInput, setEmailInput] = useState(footerSettings.emailAddress);
  const [copyrightInput, setCopyrightInput] = useState(footerSettings.copyrightText);
  const [storeLatInput, setStoreLatInput] = useState(footerSettings.storeLat != null ? String(footerSettings.storeLat) : '');
  const [storeLngInput, setStoreLngInput] = useState(footerSettings.storeLng != null ? String(footerSettings.storeLng) : '');

  const handleSaveAll = () => {
    updateFooterLocation(locationInput.split('\n'));
    updateFooterPhoneNumber(phoneNumberInput);
    updateFooterWhatsappNumber(whatsappNumberInput);
    updateFooterEmail(emailInput);
    updateFooterCopyrightText(copyrightInput);
    const lat = parseFloat(storeLatInput);
    const lng = parseFloat(storeLngInput);
    if (!isNaN(lat) && !isNaN(lng)) {
      updateStoreCoordinates(lat, lng);
    }
    showToast('Store configuration saved!', 'success');
  };

  // Unlike the fields above (buffered locally, saved together via "Save configuration"), links are
  // a list - each add/edit/delete is its own discrete action, so it saves immediately, the same
  // way the Shipping Zones list below already works.
  const [linkModal, setLinkModal] = useState<{ type: 'quick' | 'support'; index: number | null } | null>(null);

  const handleSaveLink = (link: FooterLink) => {
    if (!linkModal) return;
    const { type, index } = linkModal;
    const current = type === 'quick' ? footerSettings.quickLinks : footerSettings.supportLinks;
    const next = index === null ? [...current, link] : current.map((l, i) => (i === index ? link : l));
    (type === 'quick' ? updateFooterQuickLinks : updateFooterSupportLinks)(next);
    setLinkModal(null);
  };

  const handleDeleteLink = (type: 'quick' | 'support', index: number) => {
    const current = type === 'quick' ? footerSettings.quickLinks : footerSettings.supportLinks;
    (type === 'quick' ? updateFooterQuickLinks : updateFooterSupportLinks)(current.filter((_, i) => i !== index));
  };

  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [freeShippingThreshold, setFreeShippingThreshold] = useState('');
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneDistricts, setNewZoneDistricts] = useState('');
  const [newZoneFee, setNewZoneFee] = useState('');

  const fetchShipping = useCallback(async () => {
    try {
      const [zonesResp, settingsResp] = await Promise.all([
        apiFetch<{ zones: ShippingZone[] }>('/shipping/zones'),
        apiFetch<{ freeShippingThreshold: number }>('/shipping/settings'),
      ]);
      setZones(zonesResp.zones);
      setFreeShippingThreshold(String(settingsResp.freeShippingThreshold));
    } catch (e) {
      console.error('Error fetching shipping settings:', e);
    }
  }, []);

  useEffect(() => { fetchShipping(); }, [fetchShipping]);

  const handleAddZone = async () => {
    if (!newZoneName.trim()) {
      showToast('Zone name is required.', 'error');
      return;
    }
    const fee = parseFloat(newZoneFee);
    if (isNaN(fee) || fee < 0) {
      showToast('Valid fee is required.', 'error');
      return;
    }
    const districts = newZoneDistricts.split(',').map((d) => d.trim()).filter(Boolean);
    try {
      await apiFetch('/shipping/zones', {
        method: 'POST',
        body: JSON.stringify({ name: newZoneName.trim(), districts, fee }),
      }, token);
      showToast(`Zone "${newZoneName.trim()}" added.`, 'success');
      setNewZoneName('');
      setNewZoneDistricts('');
      setNewZoneFee('');
      fetchShipping();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not add zone.', 'error');
    }
  };

  const handleUpdateZoneFee = async (zone: ShippingZone, fee: number) => {
    try {
      await apiFetch(`/shipping/zones/${zone.id}`, { method: 'PATCH', body: JSON.stringify({ fee }) }, token);
      setZones((prev) => prev.map((z) => (z.id === zone.id ? { ...z, fee } : z)));
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not update fee.', 'error');
      fetchShipping();
    }
  };

  const handleSetDefaultZone = async (zone: ShippingZone) => {
    try {
      await apiFetch(`/shipping/zones/${zone.id}`, { method: 'PATCH', body: JSON.stringify({ isDefault: true }) }, token);
      showToast(`"${zone.name}" is now the default zone.`, 'success');
      fetchShipping();
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not set default zone.', 'error');
    }
  };

  const handleDeleteZone = async (zone: ShippingZone) => {
    try {
      await apiFetch(`/shipping/zones/${zone.id}`, { method: 'DELETE' }, token);
      showToast(`Zone "${zone.name}" deleted.`, 'success');
      setZones((prev) => prev.filter((z) => z.id !== zone.id));
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not delete zone.', 'error');
    }
  };

  const handleSaveThreshold = async () => {
    const value = parseFloat(freeShippingThreshold);
    if (isNaN(value) || value < 0) {
      showToast('Valid threshold is required.', 'error');
      return;
    }
    try {
      await apiFetch('/shipping/settings', { method: 'PATCH', body: JSON.stringify({ freeShippingThreshold: value }) }, token);
      showToast('Free shipping threshold updated.', 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not update threshold.', 'error');
    }
  };

  return (
    <div className="space-y-6">

      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">Localization</h3>
        <div className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-slate-50 dark:bg-slate-900">
          RWF - Rwandan Franc
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">KuISOKO currently operates in Rwandan Francs only.</p>
      </div>

      <AdminHomepageImages />

      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1 flex items-center gap-2"><Truck size={18} className="text-slate-400" /> Shipping zones</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">Set a flat shipping fee per set of districts. Orders from a district not listed in any zone use the default zone's fee.</p>

        <div className="space-y-3 mb-6">
          {zones.map((zone) => (
            <div key={zone.id} className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
              <div className="flex-1 min-w-[160px]">
                <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  {zone.name}
                  {zone.isDefault && <span className="text-[10px] uppercase tracking-wider bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-slate-400 px-2 py-0.5 rounded-full">Default</span>}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{zone.districts.length > 0 ? zone.districts.join(', ') : 'Fallback for any unlisted district'}</p>
              </div>
              <div className="flex items-center gap-1">
                <span className="text-sm text-slate-500 dark:text-slate-400">Rwf</span>
                <input
                  type="number"
                  defaultValue={zone.fee}
                  onBlur={(e) => {
                    const fee = parseFloat(e.target.value);
                    if (!isNaN(fee) && fee >= 0 && fee !== zone.fee) handleUpdateZoneFee(zone, fee);
                  }}
                  className="w-24 px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              {!zone.isDefault && (
                <button onClick={() => handleSetDefaultZone(zone)} className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap">
                  Make Default
                </button>
              )}
              <button onClick={() => handleDeleteZone(zone)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400">
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 items-end p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900">
          <div className="flex-1 min-w-[140px]">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 block mb-1">Zone Name</label>
            <input type="text" value={newZoneName} onChange={(e) => setNewZoneName(e.target.value)} placeholder="e.g. Northern Province" className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 block mb-1">Districts (comma separated)</label>
            <input type="text" value={newZoneDistricts} onChange={(e) => setNewZoneDistricts(e.target.value)} placeholder="e.g. Musanze, Gicumbi" className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <div className="w-28">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 block mb-1">Fee (RWF)</label>
            <input type="number" value={newZoneFee} onChange={(e) => setNewZoneFee(e.target.value)} placeholder="0" className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <button onClick={handleAddZone} className="flex items-center gap-1.5 bg-emerald-600 text-white h-9 px-3.5 rounded-lg text-sm font-medium hover:bg-emerald-700 transition-colors">
            <Plus size={16} /> Add Zone
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3 mt-6 pt-6 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 block mb-1">Free Shipping Threshold (RWF)</label>
            <input type="number" value={freeShippingThreshold} onChange={(e) => setFreeShippingThreshold(e.target.value)} placeholder="0 = disabled" className="w-48 px-3 py-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100" />
          </div>
          <button onClick={handleSaveThreshold} className="h-[42px] px-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors">Save threshold</button>
          <p className="text-xs text-slate-500 dark:text-slate-400">Orders with a subtotal at or above this amount get free shipping, regardless of zone.</p>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 border border-slate-200/80 dark:border-slate-800 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-4">Contact & storefront</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1.5"><Phone size={13} /> Call Number</label>
            <input type="text" value={phoneNumberInput} onChange={(e) => setPhoneNumberInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="Phone Number" />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1.5"><WhatsAppIcon size={13} className="text-green-600 dark:text-green-400" /> WhatsApp Number</label>
            <input type="text" value={whatsappNumberInput} onChange={(e) => setWhatsappNumberInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="WhatsApp Number" />
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2 mb-4">Use two different numbers if your call line and WhatsApp line aren't the same.</p>
        <input type="email" value={emailInput} onChange={(e) => setEmailInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 mb-4 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="Email Address" />
        <textarea rows={3} value={locationInput} onChange={(e) => setLocationInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 mb-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="Location" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-1.5">
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1.5"><MapPin size={13} /> Store Latitude</label>
            <input type="text" inputMode="decimal" value={storeLatInput} onChange={(e) => setStoreLatInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="e.g. -1.9441" />
          </div>
          <div>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-1.5"><MapPin size={13} /> Store Longitude</label>
            <input type="text" inputMode="decimal" value={storeLngInput} onChange={(e) => setStoreLngInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="e.g. 30.0619" />
          </div>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Used to show the store on delivery-tracking maps. Find these by right-clicking your shop on Google Maps and copying the coordinates.
        </p>
        <input type="text" value={copyrightInput} onChange={(e) => setCopyrightInput(e.target.value)} className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500" placeholder="Copyright" />

        {/* Footer Links - the Quick Links and Support Links columns shown in the site footer,
            editable here as two lists (same immediate-save-per-action pattern as Shipping Zones). */}
        <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-6">
          {([['quick', 'Quick Links', footerSettings.quickLinks], ['support', 'Support Links', footerSettings.supportLinks]] as const).map(([type, title, links]) => (
            <div key={type}>
              <h4 className="text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">{title}</h4>
              <div className="space-y-2 mb-3">
                {links.length === 0 ? (
                  <p className="text-xs text-slate-400 dark:text-slate-500 italic">No links yet.</p>
                ) : (
                  links.map((link, index) => (
                    <div key={`${link.label}-${index}`} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{link.label}</p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 truncate">{link.to}</p>
                      </div>
                      <button
                        onClick={() => setLinkModal({ type, index })}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors shrink-0"
                        aria-label={`Edit ${link.label}`}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        onClick={() => handleDeleteLink(type, index)}
                        className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-rose-600 dark:hover:text-rose-400 transition-colors shrink-0"
                        aria-label={`Delete ${link.label}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
              <button
                onClick={() => setLinkModal({ type, index: null })}
                className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <Plus size={14} /> Add Link
              </button>
            </div>
          ))}
        </div>
      </div>

      {linkModal && (
        <LinkForm
          initialLink={
            linkModal.index === null
              ? undefined
              : (linkModal.type === 'quick' ? footerSettings.quickLinks : footerSettings.supportLinks)[linkModal.index]
          }
          onSave={handleSaveLink}
          onCancel={() => setLinkModal(null)}
          title={linkModal.index === null ? 'Add Link' : 'Edit Link'}
          submitLabel={linkModal.index === null ? 'Add Link' : 'Save Changes'}
        />
      )}

      {/* Pinned to the bottom of the viewport so the save action is reachable on this long page. */}
      <div className="sticky bottom-0 -mx-4 sm:mx-0 px-4 sm:px-5 py-3 sm:rounded-xl border-t sm:border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur flex items-center justify-between gap-3 shadow-[0_-4px_12px_rgba(15,23,42,0.04)]">
        <p className="text-xs text-slate-500 dark:text-slate-400">Saves contact details, store location and copyright text.</p>
        <button onClick={handleSaveAll} className="shrink-0 h-10 px-5 rounded-lg text-sm font-medium bg-emerald-600 text-white shadow-sm hover:bg-emerald-700 transition-colors">Save configuration</button>
      </div>
    </div>
  );
};

export default AdminStoreConfiguration;
