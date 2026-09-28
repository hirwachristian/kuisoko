import React, { useEffect, useState } from 'react';
import { ProductVariant } from '../types';
import { compareSizes } from '../utils';

interface VariantSelectorProps {
  variants: ProductVariant[];
  onVariantSelect: (variant: ProductVariant | null) => void;
  /** Fires the moment a color is picked, before a size is - lets the product page jump its
   * gallery to that color's photo right away rather than waiting on a full variant match. */
  onColorChange?: (color: string | null) => void;
  /** Same idea, fired the moment a size is picked. */
  onSizeChange?: (size: string | null) => void;
}

const VariantSelector: React.FC<VariantSelectorProps> = ({ variants, onVariantSelect, onColorChange, onSizeChange }) => {
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<string | null>(null);
  // Only meaningful for a size with no color at all AND more than one photo checked for it (see
  // AdminVariantManager's "Photo per size") - each photo is then its own independently-stocked
  // row, so the shopper must also pick which one, the same way they'd pick a color.
  const [selectedSizePhoto, setSelectedSizePhoto] = useState<string | null>(null);

  // A product's variants can vary by color only, size only, or both - only the dimensions that
  // actually appear among this product's variants are shown/required below. Matches the mobile
  // app's ProductDetailScreen, which already handled this correctly.
  const hasColors = variants.some(v => v.color);
  const hasSizes = variants.some(v => v.size);

  const colors = Array.from(new Set(variants.map(v => v.color).filter((c): c is string => !!c)));
  const sizes = Array.from(new Set(variants.map(v => v.size).filter((s): s is string => !!s))).sort(compareSizes);

  // A color is only pickable if it has any stock left in *some* size - still shown (with its
  // swatch/photo) so the option stays visible, just disabled, rather than quietly disappearing.
  const colorStock = (color: string) => variants.filter(v => v.color === color).reduce((sum, v) => sum + v.stock, 0);

  // Once a color is chosen, a size is only pickable if that specific color+size combination
  // exists and actually has stock - a size with no stock in this color (even if it exists for a
  // *different* color) is shown but disabled, not hidden, so the size grid doesn't reshuffle
  // every time the color changes. For a size-only product (no color dimension at all), a size is
  // matched against its own stock directly instead of waiting on a color that will never come.
  const sizeVariant = (size: string) => {
    if (hasColors && !selectedColor) return undefined;
    return variants.find(v => (hasColors ? v.color === selectedColor : true) && v.size === size);
  };

  // Every row for a bare (colorless) size - normally just one, but more than one when several
  // photos were each given their own stock. Irrelevant once the product has colors at all, since
  // that combination isn't supported (a colored size keeps exactly one row per color+size).
  const bareSizeVariants = (size: string) => variants.filter(v => !v.color && v.size === size);

  // A size chip's own stock: the usual single row for a colored product, or the sum across all of
  // a bare size's rows (whichever photo(s) it has) so the chip reflects "is anything left at all"
  // before the shopper has picked a specific photo.
  const sizeTotalStock = (size: string) => (hasColors ? (sizeVariant(size)?.stock ?? 0) : bareSizeVariants(size).reduce((sum, v) => sum + v.stock, 0));
  const isSizeDisabled = (size: string) => {
    if (hasColors && !selectedColor) return false;
    return sizeTotalStock(size) <= 0;
  };

  // A bare size with more than one row means more than one photo was independently stocked for
  // it - the shopper must choose which one before a specific, stock-bearing variant is resolved.
  const sizePhotoCandidates = !hasColors && selectedSize ? bareSizeVariants(selectedSize) : [];
  const needsSizePhotoChoice = sizePhotoCandidates.length > 1;

  // If the color changes out from under an already-picked size that's no longer valid for it
  // (different color, no stock, or doesn't come in that size), drop the now-invalid size instead
  // of silently leaving an impossible color+size pair selected.
  useEffect(() => {
    if (hasSizes && selectedSize && isSizeDisabled(selectedSize)) {
      setSelectedSize(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedColor]);

  // A stale photo pick from a previously-selected size must never carry over to a new one.
  useEffect(() => {
    setSelectedSizePhoto(null);
  }, [selectedSize]);

  useEffect(() => {
    let variant: ProductVariant | null = null;
    if (hasColors) {
      variant = variants.find(v => v.color === selectedColor && (hasSizes ? v.size === selectedSize : true)) || null;
    } else if (hasSizes && selectedSize) {
      const candidates = bareSizeVariants(selectedSize);
      variant = candidates.length <= 1 ? (candidates[0] ?? null) : (candidates.find(v => v.imageUrl === selectedSizePhoto) ?? null);
    }
    onVariantSelect(variant);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedColor, selectedSize, selectedSizePhoto, variants, onVariantSelect]);

  useEffect(() => {
    onColorChange?.(selectedColor);
  }, [selectedColor, onColorChange]);

  useEffect(() => {
    onSizeChange?.(selectedSize);
  }, [selectedSize, onSizeChange]);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Colors - shown as named text chips (matching the Size chips below, and the mobile app's
          own variant chips) rather than color swatches, since a swatch can't represent a color
          name accurately (e.g. "Navy" vs "Midnight Blue" render identically) and doesn't work at
          all for multi-word/non-CSS color names from admin-entered variant data. Only rendered
          when this product actually has a color dimension - a size-only product has no use for it. */}
      {hasColors && (
        <div>
          <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white mb-2 sm:mb-3">Color</h3>
          <div className="flex flex-wrap gap-2 sm:gap-3">
            {colors.map(color => {
              const outOfStock = colorStock(color) <= 0;
              return (
                <button
                  key={color}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => setSelectedColor(prev => (prev === color ? null : color))}
                  title={outOfStock ? `${color} - out of stock` : color}
                  className={`relative px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium rounded-md border ${
                    selectedColor === color
                      ? 'border-orange-500 bg-orange-100 text-orange-800 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-400'
                      : outOfStock
                      ? 'border-slate-200 text-slate-400 cursor-not-allowed dark:border-slate-800 dark:text-slate-600'
                      : 'border-slate-300 text-slate-900 hover:border-slate-400 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-500'
                  }`}
                >
                  {color}
                  {outOfStock && (
                    <span className="absolute inset-0 flex items-center" aria-hidden="true">
                      <span className="w-full h-[1.5px] bg-slate-300 dark:bg-slate-700" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sizes - only rendered when this product actually has a size dimension. */}
      {hasSizes && (
        <div>
          <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white mb-2 sm:mb-3">Size</h3>
          <div className="grid grid-cols-4 gap-2 sm:gap-3">
            {sizes.map(size => {
              const disabled = isSizeDisabled(size);
              return (
                <button
                  key={size}
                  type="button"
                  disabled={disabled}
                  onClick={() => setSelectedSize(prev => (prev === size ? null : size))}
                  title={disabled ? (hasColors ? `${size} - out of stock in ${selectedColor}` : `${size} - out of stock`) : size}
                  className={`relative py-1.5 sm:py-2 text-xs sm:text-sm font-medium rounded-md border ${
                    selectedSize === size
                      ? 'border-orange-500 bg-orange-100 text-orange-800 dark:bg-orange-500/10 dark:text-orange-300 dark:border-orange-400'
                      : disabled
                      ? 'border-slate-200 text-slate-400 cursor-not-allowed dark:border-slate-800 dark:text-slate-600'
                      : 'border-slate-300 text-slate-900 hover:border-slate-400 dark:border-slate-700 dark:text-slate-200 dark:hover:border-slate-500'
                  }`}
                >
                  {size}
                  {disabled && (
                    <span className="absolute inset-0 flex items-center" aria-hidden="true">
                      <span className="w-full h-[1.5px] bg-slate-300 dark:bg-slate-700" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* A bare size with more than one photo checked for it - each one is its own independently
          stocked item (unlike an ordinary size, or a size with just one photo), so the shopper
          picks which one they want, the same way they'd pick a color, before seeing its stock. */}
      {needsSizePhotoChoice && (
        <div>
          <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white mb-2 sm:mb-3">Choose one</h3>
          <div className="flex flex-wrap gap-2 sm:gap-3">
            {sizePhotoCandidates.map((v) => {
              const outOfStock = v.stock <= 0;
              const selected = selectedSizePhoto === (v.imageUrl ?? null) && !!v.imageUrl;
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => setSelectedSizePhoto(prev => (prev === v.imageUrl ? null : v.imageUrl ?? null))}
                  title={outOfStock ? 'Out of stock' : undefined}
                  className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-lg border overflow-hidden ${
                    selected
                      ? 'border-orange-500 ring-2 ring-orange-300 dark:ring-orange-500/40'
                      : outOfStock
                      ? 'border-slate-200 opacity-40 cursor-not-allowed dark:border-slate-800'
                      : 'border-slate-300 hover:border-slate-400 dark:border-slate-700 dark:hover:border-slate-500'
                  }`}
                >
                  {v.imageUrl && <img src={v.imageUrl} alt="" className="w-full h-full object-cover" />}
                  {outOfStock && (
                    <span className="absolute inset-0 flex items-center" aria-hidden="true">
                      <span className="w-full h-[1.5px] bg-slate-300 dark:bg-slate-700" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default VariantSelector;
