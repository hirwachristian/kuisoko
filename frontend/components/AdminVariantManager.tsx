import React, { useState } from 'react';
import { ProductVariant } from '../types';
import { Plus, Trash2, Wand2, Check, PackageX, AlertTriangle } from 'lucide-react';
import { AVAILABLE_COLORS } from '../constants';

interface AdminVariantManagerProps {
  variants: ProductVariant[];
  onChange: (variants: ProductVariant[]) => void;
  /** Already-uploaded product image URLs, offered as the pool to assign a photo from. */
  images: string[];
  /** Maps a variant color to one of `images` - see Product.colorImages. */
  colorImages: Record<string, string>;
  onColorImagesChange: (colorImages: Record<string, string>) => void;
  /** Same idea, keyed by size instead of color - see Product.sizeImages. */
  sizeImages: Record<string, string[]>;
  onSizeImagesChange: (sizeImages: Record<string, string[]>) => void;
  /** The product's own overall stock count - variant stock is a breakdown of it, so it can never
   * add up to more than this. */
  productStock: number;
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const AdminVariantManager: React.FC<AdminVariantManagerProps> = ({ variants, onChange, images, colorImages, onColorImagesChange, sizeImages, onSizeImagesChange, productStock }) => {
  const [selectedBulkColors, setSelectedBulkColors] = useState<string[]>([]);
  const [bulkSizes, setBulkSizes] = useState('');
  const [newColorName, setNewColorName] = useState('');
  const [newSizeOnlyName, setNewSizeOnlyName] = useState('');
  const [newSizeOnlyStock, setNewSizeOnlyStock] = useState('');
  const [newSizeOnlyError, setNewSizeOnlyError] = useState('');

  // Generates whichever combination the admin actually filled in: both colors and sizes (the
  // full color x size cross product, as before), colors only (one variant per color, no size
  // dimension), or sizes only (one variant per size, no color dimension - falls into the "Sizes
  // without a color" bucket below, same as a manually-added size-only row). Previously this only
  // ever produced anything when BOTH were filled in - selecting colors with no sizes (or vice
  // versa) silently generated nothing, since the inner forEach over an empty list never runs.
  const generateVariants = () => {
    const sizes = bulkSizes.split(',').map(s => s.trim()).filter(s => s !== '');
    const newVariants: ProductVariant[] = [];

    if (selectedBulkColors.length > 0 && sizes.length > 0) {
      selectedBulkColors.forEach(color => {
        sizes.forEach(size => {
          newVariants.push({ id: newId(), sku: `${color}-${size}-${Date.now()}`, color, size, price: 0, stock: 0 });
        });
      });
    } else if (selectedBulkColors.length > 0) {
      selectedBulkColors.forEach(color => {
        newVariants.push({ id: newId(), sku: `${color}-${Date.now()}`, color, size: '', price: 0, stock: 0 });
      });
    } else if (sizes.length > 0) {
      sizes.forEach(size => {
        newVariants.push({ id: newId(), sku: `${size}-${Date.now()}`, color: '', size, price: 0, stock: 0 });
      });
    }

    onChange([...variants, ...newVariants]);
    setSelectedBulkColors([]);
    setBulkSizes('');
  };

  // Keyed by variant id (not array index) so removing one row elsewhere, or a grouped-by-color
  // re-render, can never shift which row an edit lands on.
  const updateVariant = (id: string, field: keyof ProductVariant, value: string | number) => {
    onChange(variants.map(v => (v.id === id ? { ...v, [field]: value } : v)));
  };

  const removeVariant = (id: string) => {
    onChange(variants.filter(v => v.id !== id));
  };

  const addSizeToColor = (color: string) => {
    onChange([...variants, { id: newId(), sku: '', color, size: '', price: 0, stock: 0 }]);
  };

  // A size-only variant (no color at all) - the counterpart to "Add color" below, for a product
  // that varies by size but not color. Lands in the "Sizes without a color" list underneath.
  const addSizeOnlyVariant = () => {
    onChange([...variants, { id: newId(), sku: '', color: '', size: '', price: 0, stock: 0 }]);
  };

  // Same as addSizeOnlyVariant, but with the size name and stock filled in up front - lets a size
  // (and its stock) be created directly from the Photo per size box below, instead of having to
  // first generate it via Bulk Generate above and only then find its row to set stock on. Blocked
  // when the size already exists anywhere (colored or not) so this can never create a confusing
  // second, disconnected row for the same size.
  const addSizeWithStock = () => {
    const size = newSizeOnlyName.trim();
    if (!size) return;
    if (uniqueSizes.includes(size)) {
      setNewSizeOnlyError(`"${size}" already exists above - edit its stock there instead.`);
      return;
    }
    const stock = newSizeOnlyStock.trim() === '' ? 0 : parseInt(newSizeOnlyStock, 10);
    onChange([...variants, { id: newId(), sku: '', color: '', size, price: 0, stock: isNaN(stock) ? 0 : stock }]);
    setNewSizeOnlyName('');
    setNewSizeOnlyStock('');
    setNewSizeOnlyError('');
  };

  const addNewColor = () => {
    const color = newColorName.trim();
    if (!color) return;
    onChange([...variants, { id: newId(), sku: '', color, size: '', price: 0, stock: 0 }]);
    setNewColorName('');
  };

  const removeColor = (color: string) => {
    onChange(variants.filter(v => v.color !== color));
    if (colorImages[color]) {
      const rest = { ...colorImages };
      delete rest[color];
      onColorImagesChange(rest);
    }
  };

  const setColorImage = (color: string, url: string) => {
    onColorImagesChange({ ...colorImages, [color]: url });
  };

  // A size's checkbox toggles independently on every photo - checking it here never affects
  // whether it's also checked on some other photo, and one photo can likewise have any number of
  // its size boxes checked at once. Both directions are genuinely many-to-many.
  const toggleSizeForImage = (size: string, url: string) => {
    const current = sizeImages[size] ?? [];
    const next = current.includes(url) ? current.filter((u) => u !== url) : [...current, url];
    if (next.length === 0) {
      const rest = { ...sizeImages };
      delete rest[size];
      onSizeImagesChange(rest);
    } else {
      onSizeImagesChange({ ...sizeImages, [size]: next });
    }
  };

  // Pure per-image-stock rows (see AdminImageStockManager - imageUrl set, no color, no size) share
  // this same flat array but don't belong here at all. A row with a color and/or size DOES belong
  // here even if it also carries its own imageUrl (a solo size with more than one photo, each
  // independently stocked - see togglePhotoForSize below) - that's just an attribute of the row,
  // not a sign it belongs to the unrelated per-image-stock system.
  const colorSizeVariants = variants.filter((v) => v.color?.trim() || v.size?.trim());

  // Every distinct size across ALL variants (whichever color, or none at all), in first-appearance
  // order - a size can show up under several different colors (e.g. "M" for both Red and Blue), but
  // only needs one photo assignment here, not one per color it happens to appear under.
  const uniqueSizes: string[] = [];
  colorSizeVariants.forEach((v) => {
    const size = v.size?.trim();
    if (size && !uniqueSizes.includes(size)) uniqueSizes.push(size);
  });

  // Total stock for a size across every color/row it appears under - shown next to its checkbox
  // below purely for reference while assigning photos, not something edited from here (stock is
  // still only ever edited in the "Sizes, price & stock" rows above, per color).
  const stockForSize = (size: string) => colorSizeVariants.filter((v) => v.size === size).reduce((sum, v) => sum + (v.stock || 0), 0);

  // True when a size has no color association at all - only such a size can have each of its
  // checked photos independently stocked (splitting stock per photo AND per color at once isn't
  // supported). A size split across colors (e.g. Red-40 and Blue-40) keeps one shared photo and
  // one combined stock number, shown read-only below; its stock stays edited on the rows above.
  const isSoloSize = (size: string) => colorSizeVariants.filter((v) => v.size?.trim() === size).every((v) => !v.color?.trim());

  // Every row for a solo size - normally just one, or more than one once a second (or later)
  // photo has been checked for it, each with its own stock.
  const soloVariantsForSize = (size: string) => colorSizeVariants.filter((v) => !v.color?.trim() && v.size?.trim() === size);

  // Checking a photo for a solo size creates (or tags) its own stock-bearing row - unlike a
  // colored size's checkbox, which only ever toggles which of `sizeImages` a size points at for
  // display, with one shared stock number regardless of how many photos are checked. The first
  // photo checked just tags whatever bare (no-photo-yet) row already exists, preserving its
  // stock; unchecking it goes back to bare rather than deleting the row, for the same reason.
  // A second (or later) photo always gets a brand new row, since it's now a genuinely separate
  // stock line, not just another name for the same one - and unchecking one of several removes
  // only that row.
  const togglePhotoForSize = (size: string, url: string) => {
    const matches = soloVariantsForSize(size);
    const existing = matches.find((v) => v.imageUrl === url);
    if (existing) {
      if (matches.length === 1) {
        onChange(variants.map((v) => (v.id === existing.id ? { ...v, imageUrl: undefined } : v)));
      } else {
        onChange(variants.filter((v) => v.id !== existing.id));
      }
      return;
    }
    const bare = matches.find((v) => !v.imageUrl);
    if (bare) {
      onChange(variants.map((v) => (v.id === bare.id ? { ...v, imageUrl: url } : v)));
    } else {
      onChange([...variants, { id: newId(), sku: '', color: '', size, imageUrl: url, price: 0, stock: 0 }]);
    }
  };

  // Grouped by color, in first-appearance order, so bulk-generated colors don't reshuffle as
  // their rows are edited. Variants with no color (a plain size-only product, or one mid-edit)
  // fall into their own bucket below rather than being lost.
  const colorOrder: string[] = [];
  const grouped = new Map<string, ProductVariant[]>();
  const uncategorized: ProductVariant[] = [];
  colorSizeVariants.forEach((v) => {
    const color = v.color?.trim();
    if (!color) {
      uncategorized.push(v);
      return;
    }
    if (!grouped.has(color)) {
      grouped.set(color, []);
      colorOrder.push(color);
    }
    grouped.get(color)!.push(v);
  });

  const totalVariantStock = colorSizeVariants.reduce((sum, v) => sum + (v.stock || 0), 0);
  const overAllocated = totalVariantStock > productStock;

  const rowInputClass = 'px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white';

  return (
    <div className="space-y-6">
      <div className="p-4 border border-indigo-100 dark:border-indigo-900 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 space-y-4">
        <h4 className="text-sm font-semibold text-indigo-900 dark:text-indigo-300 flex items-center gap-2"><Wand2 size={16} /> Bulk Generate Variants</h4>
        <p className="text-xs text-indigo-700 dark:text-indigo-400 -mt-2">
          Fill in both to generate every color+size combination, or just one side for a product that only varies by color, or only by size.
        </p>
        <div>
          <label className="text-xs text-indigo-700 dark:text-indigo-400 mb-1 block">Select Colors (optional)</label>
          <div className="flex flex-wrap gap-2">
            {AVAILABLE_COLORS.map(color => (
              <button
                key={color}
                type="button"
                onClick={() => setSelectedBulkColors(prev => prev.includes(color) ? prev.filter(c => c !== color) : [...prev, color])}
                className={`px-3 py-1 rounded-full text-xs font-medium border ${selectedBulkColors.includes(color) ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white dark:bg-slate-900 text-indigo-900 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800'}`}
              >
                {color}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs text-indigo-700 dark:text-indigo-400 mb-1 block">Sizes (optional - comma separated: S, M, L or 40, 41)</label>
          <input type="text" value={bulkSizes} onChange={(e) => setBulkSizes(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white" placeholder="e.g., S, M, L" />
        </div>
        <button
          type="button"
          onClick={generateVariants}
          disabled={selectedBulkColors.length === 0 && bulkSizes.trim() === ''}
          className="w-full bg-emerald-600 text-white py-2 rounded-lg text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-600"
        >
          Generate Variants
        </button>
      </div>

      {/* Grouped by color - each card owns its sizes, stock, and representative photo together */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-sm font-semibold text-slate-700 dark:text-emerald-300">Product Variants</h4>
          {colorSizeVariants.length > 0 && (
            <span className={`text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1 ${overAllocated ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
              {overAllocated && <AlertTriangle size={12} />}
              {totalVariantStock} / {productStock} stock allocated
            </span>
          )}
        </div>
        {overAllocated && (
          <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2">
            Variant stock adds up to more than the product's total stock ({productStock}). Lower some variant stock, or raise the product's total stock above, before saving.
          </p>
        )}

        {colorOrder.length === 0 && uncategorized.length === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400">No variants yet - use Bulk Generate above, or add a color below.</p>
        )}

        {colorOrder.map((color) => {
          const colorVariants = grouped.get(color)!;
          const totalStock = colorVariants.reduce((sum, v) => sum + (v.stock || 0), 0);
          return (
            <div key={color} className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" style={{ backgroundColor: color.toLowerCase() }} />
                  <span className="font-bold text-sm text-slate-900 dark:text-white truncate">{color}</span>
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${totalStock > 0 ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400' : 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400'}`}>
                    {totalStock <= 0 && <PackageX size={11} />}
                    {totalStock > 0 ? `${totalStock} in stock` : 'Out of stock'}
                  </span>
                </div>
                <button type="button" onClick={() => removeColor(color)} className="shrink-0 text-xs text-rose-500 hover:text-rose-700 flex items-center gap-1">
                  <Trash2 size={14} /> Remove color
                </button>
              </div>

              {images.length > 0 ? (
                <div>
                  <label className="text-xs text-slate-500 dark:text-slate-400 mb-1.5 block">Photo shown when a customer picks {color}</label>
                  <div className="flex flex-wrap gap-2">
                    {images.map((url) => {
                      const isSelected = colorImages[color] === url;
                      return (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setColorImage(color, url)}
                          title={`Use this photo for ${color}`}
                          className={`relative w-12 h-12 rounded-lg overflow-hidden border-2 shrink-0 ${isSelected ? 'border-emerald-600' : 'border-slate-200 dark:border-slate-800 hover:border-emerald-300'}`}
                        >
                          <img src={url} alt="" className="w-full h-full object-cover" />
                          {isSelected && (
                            <span className="absolute inset-0 bg-emerald-600/30 flex items-center justify-center">
                              <Check size={16} className="text-white" strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400">Upload product images above to assign one to this color.</p>
              )}

              <div className="space-y-2">
                <label className="text-xs text-slate-500 dark:text-slate-400 block">Sizes, price &amp; stock</label>
                {colorVariants.map((variant) => (
                  <div key={variant.id} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
                    <input type="text" placeholder="Size" value={variant.size} onChange={(e) => updateVariant(variant.id, 'size', e.target.value)} className={rowInputClass} />
                    <input type="number" placeholder="Price" value={isNaN(variant.price) ? '' : variant.price} onChange={(e) => updateVariant(variant.id, 'price', e.target.value === '' ? 0 : parseFloat(e.target.value))} className={rowInputClass} />
                    <input type="number" placeholder="Stock" value={isNaN(variant.stock) ? '' : variant.stock} onChange={(e) => updateVariant(variant.id, 'stock', e.target.value === '' ? 0 : parseInt(e.target.value))} className={rowInputClass} />
                    <button type="button" onClick={() => removeVariant(variant.id)} className="text-rose-500 hover:text-rose-700 p-2" aria-label={`Remove ${color} ${variant.size || 'size'}`}>
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => addSizeToColor(color)} className="text-xs text-emerald-600 font-bold flex items-center gap-1">
                  <Plus size={14} /> Add size
                </button>
              </div>
            </div>
          );
        })}

        {/* One photo per distinct size, independent of which color(s) it appears under - mirrors
            the per-color photo picker above, but keyed by size instead. Picking that size on the
            product page jumps the gallery to it, same as a color's own assigned photo does. Laid
            out photo-first (each photo on the left, every size as a checkbox on its right) so one
            photo can be checked for several sizes at once - e.g. a single size-chart photo
            covering S, M and L - and, independently, one size can also be checked on more than
            one photo (checking it here never unchecks it elsewhere) - both directions are
            genuinely many-to-many. Always shown (not just once sizes already exist) so a size can
            be created here directly, with its own stock, instead of only ever being reachable
            after Bulk Generate above has already produced it. */}
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div>
            <h5 className="text-sm font-semibold text-slate-700 dark:text-emerald-300">Photo per size</h5>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              For each photo, check off every size it should represent - a photo can stand for more than one size, and a size can appear on more than one photo.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2 pt-1">
            <div className="flex-1 min-w-[140px]">
              <label className="text-xs text-slate-500 dark:text-slate-400 mb-1 block">New size (no color)</label>
              <input
                type="text"
                value={newSizeOnlyName}
                onChange={(e) => { setNewSizeOnlyName(e.target.value); setNewSizeOnlyError(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSizeWithStock(); } }}
                placeholder="e.g. 40 or L"
                className={`w-full ${rowInputClass}`}
              />
            </div>
            <div className="w-24">
              <label className="text-xs text-slate-500 dark:text-slate-400 mb-1 block">Stock</label>
              <input
                type="number"
                value={newSizeOnlyStock}
                onChange={(e) => setNewSizeOnlyStock(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSizeWithStock(); } }}
                placeholder="0"
                className={`w-full ${rowInputClass}`}
              />
            </div>
            <button type="button" onClick={addSizeWithStock} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-bold flex items-center gap-1 shrink-0">
              <Plus size={16} /> Add size
            </button>
          </div>
          {newSizeOnlyError && <p className="text-xs text-rose-600 dark:text-rose-400">{newSizeOnlyError}</p>}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Its stock counts toward this product's total stock ({productStock}) - currently {totalVariantStock} allocated across every size and color, same as the colored rows above.
          </p>

          {/* A colored size's stock is one shared number belonging to the size itself, not to any
              photo it's checked on - shown once here, separately from its plain checkboxes below.
              A solo size with just one photo (or none yet) works the same way. A solo size with
              more than one photo is different on purpose now: each photo is its own stock-bearing
              item, so there's no single number to show here - it's edited per photo in the grid
              below instead. */}
          {uniqueSizes.length > 0 && (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1 border-t border-slate-100 dark:border-slate-800 mt-1">
              {uniqueSizes.map((size) => {
                if (isSoloSize(size)) {
                  const rows = soloVariantsForSize(size);
                  if (rows.length > 1) {
                    const total = rows.reduce((sum, v) => sum + (v.stock || 0), 0);
                    return (
                      <div key={size} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                        <span>{size}:</span>
                        <span className="text-slate-400 dark:text-slate-500">{total} total - stock set per photo below</span>
                      </div>
                    );
                  }
                  const v = rows[0];
                  if (!v) return null;
                  return (
                    <div key={size} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                      <span>{size} stock:</span>
                      <input
                        type="number"
                        value={isNaN(v.stock) ? '' : v.stock}
                        onChange={(e) => updateVariant(v.id, 'stock', e.target.value === '' ? 0 : parseInt(e.target.value))}
                        className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                      />
                    </div>
                  );
                }
                return (
                  <div key={size} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <span>{size} stock:</span>
                    <span className="text-slate-400 dark:text-slate-500">{stockForSize(size)} (split across colors above)</span>
                  </div>
                );
              })}
            </div>
          )}

          {uniqueSizes.length > 0 && (
            images.length > 0 ? (
              <div className="space-y-3 pt-1">
                {images.map((url) => (
                  <div key={url} className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/40">
                    <img src={url} alt="" className="w-16 h-16 rounded-lg object-cover border border-slate-200 dark:border-slate-800 shrink-0" />
                    <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                      {uniqueSizes.map((size) => {
                        if (isSoloSize(size)) {
                          const rows = soloVariantsForSize(size);
                          const variant = rows.find((v) => v.imageUrl === url);
                          const checked = !!variant;
                          // Once a size has more than one photo, each checked one shows its own
                          // stock right here, since that's now the only place it's edited (the
                          // strip above just shows their total, read-only).
                          const showInlineStock = checked && rows.length > 1 && variant;
                          return (
                            <div key={size} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                              <label className="flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePhotoForSize(size, url)}
                                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-700 accent-emerald-700"
                                />
                                {size}
                              </label>
                              {showInlineStock && variant && (
                                <input
                                  type="number"
                                  value={isNaN(variant.stock) ? '' : variant.stock}
                                  onChange={(e) => updateVariant(variant.id, 'stock', e.target.value === '' ? 0 : parseInt(e.target.value))}
                                  className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                                />
                              )}
                            </div>
                          );
                        }
                        const checked = (sizeImages[size] ?? []).includes(url);
                        return (
                          <label key={size} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSizeForImage(size, url)}
                              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-700 accent-emerald-700"
                            />
                            {size}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-amber-600 dark:text-amber-400 pt-1">Upload product images above to assign one to a size.</p>
            )
          )}
        </div>

        {/* Variants with no color set - a plain size-only product, or a row still being filled in.
            "Add size" is the counterpart to "Add color" below, for a product that varies by size
            but not color - each row's own Color field stays blank on purpose. */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Sizes without a color</h5>
            <button type="button" onClick={addSizeOnlyVariant} className="text-xs text-emerald-600 font-bold flex items-center gap-1 shrink-0">
              <Plus size={14} /> Add size
            </button>
          </div>
          {uncategorized.map((variant) => (
            <div key={variant.id} className="grid grid-cols-5 gap-2">
              <input type="text" placeholder="Color" value={variant.color} onChange={(e) => updateVariant(variant.id, 'color', e.target.value)} className={rowInputClass} />
              <input type="text" placeholder="Size" value={variant.size} onChange={(e) => updateVariant(variant.id, 'size', e.target.value)} className={rowInputClass} />
              <input type="number" placeholder="Price" value={isNaN(variant.price) ? '' : variant.price} onChange={(e) => updateVariant(variant.id, 'price', e.target.value === '' ? 0 : parseFloat(e.target.value))} className={rowInputClass} />
              <input type="number" placeholder="Stock" value={isNaN(variant.stock) ? '' : variant.stock} onChange={(e) => updateVariant(variant.id, 'stock', e.target.value === '' ? 0 : parseInt(e.target.value))} className={rowInputClass} />
              <button type="button" onClick={() => removeVariant(variant.id)} className="text-rose-500 hover:text-rose-700 p-2 justify-self-start"><Trash2 size={18} /></button>
            </div>
          ))}
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newColorName}
            onChange={(e) => setNewColorName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNewColor(); } }}
            placeholder="New color name (e.g. Maroon)"
            className={`flex-1 ${rowInputClass}`}
          />
          <button type="button" onClick={addNewColor} className="px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-bold flex items-center gap-1 shrink-0">
            <Plus size={16} /> Add color
          </button>
        </div>
      </div>
    </div>
  );
};

export default AdminVariantManager;
