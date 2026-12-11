import React, { useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { ProductVariant } from '../types';

interface AdminImageStockManagerProps {
  images: string[];
  /** The product's full variant list - filtered internally to just this product's image-stock
   * rows (imageUrl set); color/size rows are passed straight through untouched on every change,
   * so this and AdminVariantManager can safely share one flat array. */
  variants: ProductVariant[];
  onChange: (variants: ProductVariant[]) => void;
  /** The product's own overall stock count - image stock is a breakdown of it, same rule as
   * color/size variants. */
  productStock: number;
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const rowInputClass = 'w-full min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white';

// An alternative to color/size variants for a product that isn't meant to vary by either, but
// still has several photos worth stocking separately (e.g. a few distinct styles shown as plain
// photos). Picking a photo on the product page is the "selection" - there's no separate chip UI,
// UNLESS a given photo also has sizes checked under it (below), in which case that one photo also
// comes in more than one size, each with its own stock.
const AdminImageStockManager: React.FC<AdminImageStockManagerProps> = ({ images, variants, onChange, productStock }) => {
  const [newSizeName, setNewSizeName] = useState('');
  const [newSizeStock, setNewSizeStock] = useState('');
  const [newSizeError, setNewSizeError] = useState('');
  // A size not yet checked on ANY photo has no variant row to live on yet - held here purely so
  // it shows up as a checkbox (with its intended starting stock) before its first photo is picked.
  const [pendingSizes, setPendingSizes] = useState<{ name: string; stock: number }[]>([]);

  if (images.length === 0) return null;

  // A row only belongs to this per-image-stock system when it's PURELY that - imageUrl set with
  // no color and no size at all (a photo's own base stock/price). A row that also has a size (a
  // size checked for this specific photo, below) stays alongside it, keyed by the same imageUrl.
  const otherVariants = variants.filter((v) => !v.imageUrl || v.color?.trim());
  const imageVariants = variants.filter((v) => v.imageUrl && !v.color?.trim());
  const baseVariants = imageVariants.filter((v) => !v.size?.trim());
  const baseVariantForImage = (url: string) => baseVariants.find((v) => v.imageUrl === url);

  // Every distinct size checked on any photo, in first-appearance order - shared across all
  // photos, so a size only needs to be created once and can then be checked on several photos,
  // each getting its own independent stock (see togglePhotoSize below).
  const uniqueSizes: string[] = [];
  imageVariants.forEach((v) => {
    const size = v.size?.trim();
    if (size && !uniqueSizes.includes(size)) uniqueSizes.push(size);
  });

  const photoSizeVariants = (url: string) => imageVariants.filter((v) => v.imageUrl === url && v.size?.trim());

  const setImageStock = (url: string, stock: number) => {
    const existing = baseVariantForImage(url);
    const updated = existing
      ? imageVariants.map((v) => (v.id === existing.id ? { ...v, stock } : v))
      : [...imageVariants, { id: newId(), sku: '', color: '', size: '', imageUrl: url, price: 0, stock }];
    onChange([...otherVariants, ...updated]);
  };

  // A photo left at price 0 means "no override - use the product's own price", same convention as
  // AdminVariantManager's color/size price - not that the photo is free.
  const setImagePrice = (url: string, price: number) => {
    const existing = baseVariantForImage(url);
    const updated = existing
      ? imageVariants.map((v) => (v.id === existing.id ? { ...v, price } : v))
      : [...imageVariants, { id: newId(), sku: '', color: '', size: '', imageUrl: url, price, stock: 0 }];
    onChange([...otherVariants, ...updated]);
  };

  const updateSizeVariant = (id: string, stock: number) => {
    onChange(variants.map((v) => (v.id === id ? { ...v, stock } : v)));
  };

  // Creates a brand-new size, not yet checked on any photo - the counterpart to
  // AdminVariantManager's addSizeWithStock, for a product using per-image stock instead of
  // colors/sizes. It only becomes real stock once checked on a photo below.
  const addNewSize = () => {
    const size = newSizeName.trim();
    if (!size) return;
    if (uniqueSizes.includes(size)) {
      setNewSizeError(`"${size}" already exists below - check it on a photo instead.`);
      return;
    }
    setNewSizeError('');
    setNewSizeName('');
    setNewSizeStock('');
    // Stashed as a pending size until the admin checks it on a photo (togglePhotoSize creates the
    // real row then) - nothing to add to `variants` yet since a size with no photo isn't a variant.
    setPendingSizes((prev) => [...prev, { name: size, stock: newSizeStock.trim() === '' ? 0 : parseInt(newSizeStock, 10) || 0 }]);
  };

  const allSizeNames = [...uniqueSizes, ...pendingSizes.map((p) => p.name).filter((n) => !uniqueSizes.includes(n))];

  // Checking a size for a photo creates its own independently-stocked row for that (photo, size)
  // pair; unchecking removes just that row. Once a photo has one or more sizes checked, its own
  // "Stock for this photo" becomes a cap those sizes' stock can't exceed, rather than being itself
  // directly sellable - a shopper must then pick one of its sizes to buy it.
  const togglePhotoSize = (size: string, url: string) => {
    const existing = imageVariants.find((v) => v.imageUrl === url && v.size?.trim() === size);
    if (existing) {
      onChange(variants.filter((v) => v.id !== existing.id));
      return;
    }
    const pending = pendingSizes.find((p) => p.name === size);
    onChange([...variants, { id: newId(), sku: '', color: '', size, imageUrl: url, price: 0, stock: pending?.stock ?? 0 }]);
    if (pending) setPendingSizes((prev) => prev.filter((p) => p.name !== size));
  };

  const totalImageStock = baseVariants.reduce((sum, v) => sum + (v.stock || 0), 0);
  const overAllocated = imageVariants.length > 0 && totalImageStock > productStock;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h4 className="text-sm font-semibold text-slate-700 dark:text-emerald-300">Per-image stock &amp; price (optional)</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Use this instead of colors/sizes above if this product isn't meant to vary by either, but each photo should still have its own stock and, if you want, its own price - and, optionally, its own sizes too (a photo can come in more than one size, each independently stocked). Leave stock at 0 to skip a photo; leave price at 0 to use the product's own price for that photo.
          </p>
        </div>
        {imageVariants.length > 0 && (
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full flex items-center gap-1 shrink-0 ${overAllocated ? 'bg-rose-50 text-rose-600 dark:bg-rose-950 dark:text-rose-400' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
            {overAllocated && <AlertTriangle size={12} />}
            {totalImageStock} / {productStock} stock allocated
          </span>
        )}
      </div>
      {overAllocated && (
        <p className="text-xs text-rose-600 dark:text-rose-400 -mt-2">
          Per-image stock adds up to more than the product's total stock ({productStock}). Lower some image stock, or raise the product's total stock above, before saving.
        </p>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[140px]">
          <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1 block">New size (optional)</label>
          <input
            type="text"
            value={newSizeName}
            onChange={(e) => { setNewSizeName(e.target.value); setNewSizeError(''); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNewSize(); } }}
            placeholder="e.g. 40 or L"
            className={`w-full ${rowInputClass}`}
          />
        </div>
        <div className="w-24">
          <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1 block">Starting stock</label>
          <input
            type="number"
            value={newSizeStock}
            onChange={(e) => setNewSizeStock(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addNewSize(); } }}
            placeholder="0"
            className={`w-full ${rowInputClass}`}
          />
        </div>
        <button type="button" onClick={addNewSize} className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 shrink-0">
          <Plus size={14} /> Add size
        </button>
      </div>
      {newSizeError && <p className="text-xs text-rose-600 dark:text-rose-400">{newSizeError}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {images.map((url) => {
          const base = baseVariantForImage(url);
          const stock = base?.stock ?? 0;
          const price = base?.price ?? 0;
          const sizesHere = photoSizeVariants(url);
          const hasSizes = sizesHere.length > 0;
          const allocated = sizesHere.reduce((sum, v) => sum + (v.stock || 0), 0);
          const photoOverAllocated = hasSizes && allocated > stock;
          return (
            <div key={url} className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-3">
              <div className="flex gap-3 items-center">
                <img src={url} alt="" className="w-14 h-14 rounded-lg object-contain bg-white border border-slate-100 dark:border-slate-800 shrink-0" />
                <div className="flex-1 min-w-0 grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block">
                      {hasSizes ? 'Stock for this photo (cap for its sizes)' : 'Stock for this photo'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={isNaN(stock) ? '' : stock}
                      onChange={(e) => setImageStock(url, e.target.value === '' ? 0 : parseInt(e.target.value))}
                      className={`w-full ${rowInputClass}`}
                    />
                    {!hasSizes && stock > 0 && <span className="text-[10px] font-bold text-emerald-600">{stock} in stock</span>}
                    {hasSizes && (
                      <span className={`text-[10px] font-bold ${photoOverAllocated ? 'text-rose-600' : 'text-slate-500 dark:text-slate-400'}`}>
                        {allocated} / {stock} allocated to sizes
                      </span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 block">Price for this photo</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Same as product"
                      value={isNaN(price) ? '' : price}
                      onChange={(e) => setImagePrice(url, e.target.value === '' ? 0 : parseFloat(e.target.value))}
                      className={`w-full ${rowInputClass}`}
                    />
                    {price > 0 && <span className="text-[10px] font-bold text-emerald-600">overrides base price</span>}
                  </div>
                </div>
              </div>

              {photoOverAllocated && (
                <p className="text-[10px] text-rose-600 dark:text-rose-400">
                  This photo's sizes add up to more than its own stock ({stock}) above. Lower a size's stock, or raise this photo's stock, before saving.
                </p>
              )}

              {allSizeNames.length > 0 && (
                <div className="flex flex-wrap gap-x-3 gap-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {allSizeNames.map((size) => {
                    const variant = sizesHere.find((v) => v.size?.trim() === size);
                    const checked = !!variant;
                    return (
                      <div key={size} className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePhotoSize(size, url)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-emerald-700 focus:ring-emerald-700 accent-emerald-700"
                          />
                          {size}
                        </label>
                        {checked && variant && (
                          <input
                            type="number"
                            value={isNaN(variant.stock) ? '' : variant.stock}
                            onChange={(e) => updateSizeVariant(variant.id, e.target.value === '' ? 0 : parseInt(e.target.value))}
                            className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default AdminImageStockManager;
