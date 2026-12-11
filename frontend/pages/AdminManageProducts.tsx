
import React, { useState, useMemo, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2, X, Image as ImageIcon, Download, Upload, Star, Search, Package } from 'lucide-react';
import { Product, ProductVariant } from '../types';
import { useAppContext } from '../context/AppContext';
import { CategorySection } from '../constants';
import { apiFetch, ApiError, API_BASE_URL } from '../api';
import { getProductThumbnail, getStockLevel } from '../utils';
import ConfirmationModal from '../components/ConfirmationModal';
import AdminPagination from '../components/AdminPagination';
import AdminVariantManager from '../components/AdminVariantManager';
import AdminImageStockManager from '../components/AdminImageStockManager';
import AdminImageDetailsManager from '../components/AdminImageDetailsManager';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';
import {
  PageHeader, PageBody, Card, Button, Badge, SegmentedControl, EmptyState, selectClass, th, td, theadRow, tbodyClass, trHover, cx,
} from '../components/admin/ui';

type StockTier = 'in' | 'low' | 'out';
/** Same thresholds as the dashboard (utils.getStockLevel), collapsed to the three an admin acts on. */
const stockTier = (stock: number): StockTier => {
  const level = getStockLevel(stock);
  return level === 'out' ? 'out' : level === 'low' ? 'low' : 'in';
};

const StockBadge: React.FC<{ stock: number }> = ({ stock }) => {
  const tier = stockTier(stock);
  if (tier === 'out') return <Badge tone="red" dot>Out of stock</Badge>;
  if (tier === 'low') return <Badge tone="amber" dot>{stock} left</Badge>;
  return <Badge tone="green" dot>{stock} in stock</Badge>;
};

const PRODUCTS_PER_PAGE = 10;

// A per-image-stock photo's own stock (imageUrl set, no size) is only real, separately-sellable
// inventory when it has no sizes checked under it - once it does (AdminImageStockManager), that
// number becomes a cap its sizes' stock can't exceed, not additional stock on top of them. Naively
// summing every row's stock double-counts a capped photo (once as its own row, again via its
// sizes), so this counts only the sizes' stock for a photo that has any, and only the photo's own
// row for one that doesn't - color/size rows (no imageUrl) are unaffected either way.
const effectiveVariantStockTotal = (variants: ProductVariant[]): number => {
  const byImage = new Map<string, ProductVariant[]>();
  let total = 0;
  variants.forEach((v) => {
    if (v.imageUrl) {
      if (!byImage.has(v.imageUrl)) byImage.set(v.imageUrl, []);
      byImage.get(v.imageUrl)!.push(v);
    } else {
      total += v.stock || 0;
    }
  });
  byImage.forEach((rows) => {
    const sized = rows.filter((v) => v.size?.trim());
    total += (sized.length > 0 ? sized : rows).reduce((sum, v) => sum + (v.stock || 0), 0);
  });
  return total;
};

const AdminManageProducts: React.FC = () => {
  const context = useAppContext();
  const { categories, products, categoryHierarchy, addProduct, updateProduct, deleteProduct, getFormattedPrice, token, refreshProducts } = context;
  const showToast = context.showToast;

  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  const csvFileInputRef = useRef<HTMLInputElement>(null);
  const [isImportingCsv, setIsImportingCsv] = useState(false);
  const [csvImportResult, setCsvImportResult] = useState<{ created: number; updated: number; errors: { row: number; message: string }[] } | null>(null);

  const handleExportCsv = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/products/export/csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error('Export failed.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'kuisoko-products.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      showToast('Could not export products.', 'error');
    }
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsImportingCsv(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const result = await apiFetch<{ created: number; updated: number; errors: { row: number; message: string }[] }>(
        '/products/import/csv',
        { method: 'POST', body: formData },
        token
      );
      setCsvImportResult(result);
      await refreshProducts();
      if (result.errors.length === 0) {
        showToast(`Import complete: ${result.created} created, ${result.updated} updated.`, 'success');
      } else {
        showToast(`Imported ${result.created + result.updated} row(s) with ${result.errors.length} error(s) - see details.`, 'info');
      }
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not import CSV.', 'error');
    } finally {
      setIsImportingCsv(false);
    }
  };

  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newProductDescription, setNewProductDescription] = useState('');
  const [newProductPrice, setNewProductPrice] = useState<string>(''); // Keep as string for input control
  const [newProductCategory, setNewProductCategory] = useState<string>('');
  const [newProductSubCategory, setNewProductSubCategory] = useState<string>('');
  const [newProductImagePreviews, setNewProductImagePreviews] = useState<string[]>([]); // Uploaded image URLs
  const [isUploadingNewImages, setIsUploadingNewImages] = useState(false);
  const [newProductVideoUrls, setNewProductVideoUrls] = useState<string[]>([]);
  const [isUploadingNewVideo, setIsUploadingNewVideo] = useState(false);
  const [newProductStock, setNewProductStock] = useState<string>('');
  const [newProductDiscount, setNewProductDiscount] = useState<string>('0');
  const [newProductFeatured, setNewProductFeatured] = useState(false);
  const [newProductGroupBuyEnabled, setNewProductGroupBuyEnabled] = useState(false);
  // Checked by default: a fresh product's photos are assumed to be angles of one item until the
  // admin sets up real color/size or per-image-stock variants below.
  const [newProductIsSingleProduct, setNewProductIsSingleProduct] = useState(true);
  const [newProductVariants, setNewProductVariants] = useState<ProductVariant[]>([]);
  // Subset of newProductImagePreviews chosen as the card/listing thumbnail(s) - independent of
  // variants, so it works even for a product with no color/size/image-stock variants at all.
  const [newProductThumbnailImages, setNewProductThumbnailImages] = useState<string[]>([]);
  const [newProductColorImages, setNewProductColorImages] = useState<Record<string, string>>({});
  const [newProductSizeImages, setNewProductSizeImages] = useState<Record<string, string[]>>({});
  const [newProductImageDetails, setNewProductImageDetails] = useState<Record<string, { name?: string; description?: string }>>({});
  const [addFormErrors, setAddFormErrors] = useState<Record<string, string>>({});

  const [showEditProductModal, setShowEditProductModal] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editingProductName, setEditingProductName] = useState('');
  const [editingProductDescription, setEditingProductDescription] = useState('');
  const [editingProductPrice, setEditingProductPrice] = useState<string>(''); // Keep as string for input control
  const [editingProductCategory, setEditingProductCategory] = useState<string>('');
  const [editingProductSubCategory, setEditingProductSubCategory] = useState<string>('');
  const [editingProductImagePreviews, setEditingProductImagePreviews] = useState<string[]>([]); // Existing + newly uploaded image URLs
  const [isUploadingEditImages, setIsUploadingEditImages] = useState(false);
  const [editingProductVideoUrls, setEditingProductVideoUrls] = useState<string[]>([]);
  const [isUploadingEditVideo, setIsUploadingEditVideo] = useState(false);
  const [editingProductStock, setEditingProductStock] = useState<string>('');
  const [editingProductDiscount, setEditingProductDiscount] = useState<string>('0');
  const [editingProductFeatured, setEditingProductFeatured] = useState(false);
  const [editingProductGroupBuyEnabled, setEditingProductGroupBuyEnabled] = useState(false);
  const [editingProductIsSingleProduct, setEditingProductIsSingleProduct] = useState(true);
  const [editingProductVariants, setEditingProductVariants] = useState<ProductVariant[]>([]);
  const [editingProductThumbnailImages, setEditingProductThumbnailImages] = useState<string[]>([]);
  const [editingProductColorImages, setEditingProductColorImages] = useState<Record<string, string>>({});
  const [editingProductSizeImages, setEditingProductSizeImages] = useState<Record<string, string[]>>({});
  const [editingProductImageDetails, setEditingProductImageDetails] = useState<Record<string, { name?: string; description?: string }>>({});
  const [editFormErrors, setEditFormErrors] = useState<Record<string, string>>({});

  const [showDeleteProductConfirm, setShowDeleteProductConfirm] = useState(false);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  // Locks background scroll while any full-screen modal in this page is open - without it, a
  // touch scroll/drag on mobile can "leak" into the page behind the fixed overlay, which is what
  // made the Add/Edit Product forms feel like they were shaking or shifting side to side.
  useBodyScrollLock(showAddProductModal || showEditProductModal || !!csvImportResult);


  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | StockTier>('all');

  const productStats = useMemo(() => {
    let low = 0, out = 0;
    for (const p of products) {
      const t = stockTier(p.stock);
      if (t === 'low') low++;
      else if (t === 'out') out++;
    }
    return { low, out };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter(p => {
      if (activeCategory && p.category !== activeCategory) return false;
      if (stockFilter !== 'all' && stockTier(p.stock) !== stockFilter) return false;
      if (q && !(
        p.name.toLowerCase().includes(q) ||
        (p.subCategory || '').toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      )) return false;
      return true;
    });
  }, [activeCategory, products, stockFilter, searchQuery]);

  const totalPages = Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE);
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * PRODUCTS_PER_PAGE,
    currentPage * PRODUCTS_PER_PAGE
  );

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };


  // Generic image upload handler for both add/edit - uploads real files, stores back the URLs
  const handleImageFileChange = useCallback(async (
    e: React.ChangeEvent<HTMLInputElement>,
    setPreviews: React.Dispatch<React.SetStateAction<string[]>>,
    setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    setIsUploading: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = ''; // allow re-selecting the same file later
    if (files.length === 0) return;

    setErrors(prev => ({ ...prev, images: '' }));
    setIsUploading(true);
    try {
      const uploadedUrls = await Promise.all(files.map(async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        const { url } = await apiFetch<{ url: string }>('/uploads', { method: 'POST', body: formData }, token);
        return url;
      }));
      setPreviews(prev => [...prev, ...uploadedUrls]);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not upload one or more images.', 'error');
    } finally {
      setIsUploading(false);
    }
  }, [token, showToast]);

  // Generic video upload handler for both add/edit - mirrors handleImageFileChange, just for videos.
  const handleVideoFileChange = useCallback(async (
    e: React.ChangeEvent<HTMLInputElement>,
    setVideoUrls: React.Dispatch<React.SetStateAction<string[]>>,
    setIsUploading: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = ''; // allow re-selecting the same file later
    if (files.length === 0) return;

    setIsUploading(true);
    try {
      const uploadedUrls = await Promise.all(files.map(async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        const { url } = await apiFetch<{ url: string }>('/uploads', { method: 'POST', body: formData }, token);
        return url;
      }));
      setVideoUrls(prev => [...prev, ...uploadedUrls]);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not upload one or more videos.', 'error');
    } finally {
      setIsUploading(false);
    }
  }, [token, showToast]);

  // Generic image removal handler for both add/edit. Also strips the removed image out of its
  // thumbnail selection, if one is tracked here - otherwise a removed image could stay "selected"
  // as a thumbnail while no longer being one of the product's own images.
  const handleRemoveImage = useCallback((
    indexToRemove: number,
    setPreviews: React.Dispatch<React.SetStateAction<string[]>>,
    setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>,
    setThumbnails?: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setPreviews(prev => {
      const removedUrl = prev[indexToRemove];
      const updated = prev.filter((_, index) => index !== indexToRemove);
      if (updated.length === 0) {
        setErrors(errPrev => ({ ...errPrev, images: 'At least one product image is required.' }));
      }
      if (setThumbnails && removedUrl) {
        setThumbnails(prevThumbs => prevThumbs.filter((url) => url !== removedUrl));
      }
      return updated;
    });
  }, []);

  // Toggles one image in/out of a thumbnailImages list - shared by the add and edit forms' image
  // preview grids.
  const toggleThumbnailImage = useCallback((
    url: string,
    setThumbnails: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setThumbnails(prev => (prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url]));
  }, []);

  // Video removal (no validation needed - videos are always optional). Also strips the removed
  // video out of its thumbnail selection, if starred - same reasoning as handleRemoveImage above.
  const handleRemoveVideo = useCallback((
    indexToRemove: number,
    setVideoUrls: React.Dispatch<React.SetStateAction<string[]>>,
    setThumbnails?: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setVideoUrls(prev => {
      const removedUrl = prev[indexToRemove];
      const updated = prev.filter((_, index) => index !== indexToRemove);
      if (setThumbnails && removedUrl) {
        setThumbnails(prevThumbs => prevThumbs.filter((url) => url !== removedUrl));
      }
      return updated;
    });
  }, []);



  const handleAddProductClick = () => {
    setNewProductName('');
    setNewProductDescription('');
    setNewProductPrice('');
    setNewProductCategory('');
    setNewProductSubCategory('');
    setNewProductImagePreviews([]);
    setNewProductThumbnailImages([]);
    setNewProductVideoUrls([]);
    setNewProductStock('');
    setNewProductDiscount('0');
    setNewProductFeatured(false);
    setNewProductGroupBuyEnabled(false);
    setNewProductIsSingleProduct(true);
    setNewProductVariants([]);
    setNewProductImageDetails({});
    setAddFormErrors({});
    setShowAddProductModal(true);
  };

  const validateAddForm = () => {
    const errors: Record<string, string> = {};
    if (!newProductName.trim()) errors.name = 'Product name is required.';
    if (!newProductDescription.trim()) errors.description = 'Product description is required.';
    if (!newProductCategory) errors.category = 'Category is required.';
    if (!newProductSubCategory) errors.subCategory = 'Sub-category is required.';
    if (newProductImagePreviews.length === 0) errors.images = 'At least one product image is required.';
    const priceNum = parseFloat(newProductPrice);
    if (isNaN(priceNum) || priceNum <= 0) errors.price = 'Valid price is required.';
    const stockNum = parseInt(newProductStock);
    if (isNaN(stockNum) || stockNum < 0) errors.stock = 'Valid stock quantity is required.';
    
    const discountNum = parseFloat(newProductDiscount);
    if (isNaN(discountNum) || discountNum < 0 || discountNum > 100) errors.discount = 'Discount must be between 0 and 100.';

    // Variant stock is a breakdown of the product's total stock, so it can't add up to more.
    const variantStockTotal = effectiveVariantStockTotal(newProductVariants);
    if (!isNaN(stockNum) && variantStockTotal > stockNum) {
      errors.variants = `Variant stock adds up to ${variantStockTotal}, more than the product's total stock (${stockNum}).`;
    }

    setAddFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveNewProduct = async () => {
    if (!validateAddForm()) {
      showToast('Please correct the form errors first.', 'error');
      return;
    }

    const newProduct: Omit<Product, 'id' | 'rating' | 'reviews'> = {
      name: newProductName.trim(),
      description: newProductDescription.trim(),
      price: parseFloat(newProductPrice), // Store as USD base price
      discount: parseFloat(newProductDiscount),
      category: newProductCategory,
      subCategory: newProductSubCategory,
      images: newProductImagePreviews, // Uploaded image URLs
      thumbnailImages: newProductThumbnailImages,
      videoUrls: newProductVideoUrls,
      stock: parseInt(newProductStock),
      featured: newProductFeatured,
      groupBuyEnabled: newProductGroupBuyEnabled,
      isSingleProduct: newProductIsSingleProduct,
      variants: newProductVariants,
      colorImages: newProductColorImages,
      sizeImages: newProductSizeImages,
      imageDetails: newProductImageDetails,
    };

    const success = await addProduct(newProduct);
    if (success) setShowAddProductModal(false);
  };

  const availableSubCategoriesForAdd = useMemo(() => {
    if (!newProductCategory) return [];
    return categoryHierarchy[newProductCategory]?.flatMap(section => section.items) || [];
  }, [newProductCategory, categoryHierarchy]);


  const handleEditProductClick = (product: Product) => {
    setEditingProductId(product.id);
    setEditingProductName(product.name);
    setEditingProductDescription(product.description);
    setEditingProductPrice(product.price.toString()); // Display USD base price in input
    setEditingProductDiscount((product.discount || 0).toString());
    setEditingProductCategory(product.category);
    setEditingProductSubCategory(product.subCategory);
    setEditingProductImagePreviews(product.images); // Pre-fill with existing images
    setEditingProductThumbnailImages(product.thumbnailImages ?? []);
    setEditingProductVideoUrls(product.videoUrls ?? []);
    setEditingProductStock(product.stock.toString());
    setEditingProductFeatured(!!product.featured); // Ensure boolean
    setEditingProductGroupBuyEnabled(!!product.groupBuyEnabled);
    setEditingProductIsSingleProduct(product.isSingleProduct ?? true);
    setEditingProductVariants(product.variants || []);
    setEditingProductColorImages(product.colorImages || {});
    setEditingProductSizeImages(product.sizeImages || {});
    setEditingProductImageDetails(product.imageDetails || {});
    setEditFormErrors({});
    setShowEditProductModal(true);
  };

  const validateEditForm = () => {
    const errors: Record<string, string> = {};
    if (!editingProductName.trim()) errors.name = 'Product name is required.';
    if (!editingProductDescription.trim()) errors.description = 'Product description is required.';
    if (!editingProductCategory) errors.category = 'Category is required.';
    if (!editingProductSubCategory) errors.subCategory = 'Sub-category is required.';
    if (editingProductImagePreviews.length === 0) errors.images = 'At least one product image is required.';
    const priceNum = parseFloat(editingProductPrice);
    if (isNaN(priceNum) || priceNum <= 0) errors.price = 'Valid price is required.';
    const stockNum = parseInt(editingProductStock);
    if (isNaN(stockNum) || stockNum < 0) errors.stock = 'Valid stock quantity is required.';
    
    const discountNum = parseFloat(editingProductDiscount);
    if (isNaN(discountNum) || discountNum < 0 || discountNum > 100) errors.discount = 'Discount must be between 0 and 100.';

    // Variant stock is a breakdown of the product's total stock, so it can't add up to more.
    const variantStockTotal = effectiveVariantStockTotal(editingProductVariants);
    if (!isNaN(stockNum) && variantStockTotal > stockNum) {
      errors.variants = `Variant stock adds up to ${variantStockTotal}, more than the product's total stock (${stockNum}).`;
    }

    setEditFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveEditedProduct = async () => {
    if (!validateEditForm()) {
      showToast('Please correct the form errors first.', 'error');
      return;
    }

    if (!editingProductId) {
      showToast('No product selected.', 'error');
      return;
    }

    const updatedProduct: Product = {
      id: editingProductId,
      name: editingProductName.trim(),
      description: editingProductDescription.trim(),
      price: parseFloat(editingProductPrice), // Store as USD base price
      discount: parseFloat(editingProductDiscount),
      category: editingProductCategory,
      subCategory: editingProductSubCategory,
      images: editingProductImagePreviews, // This array already contains existing + new images
      thumbnailImages: editingProductThumbnailImages,
      videoUrls: editingProductVideoUrls,
      stock: parseInt(editingProductStock),
      featured: editingProductFeatured,
      groupBuyEnabled: editingProductGroupBuyEnabled,
      isSingleProduct: editingProductIsSingleProduct,
      variants: editingProductVariants,
      colorImages: editingProductColorImages,
      sizeImages: editingProductSizeImages,
      imageDetails: editingProductImageDetails,
      rating: products.find(p => p.id === editingProductId)?.rating || 4.5, // Preserve existing rating
      reviews: products.find(p => p.id === editingProductId)?.reviews || 0, // Preserve existing reviews
    };

    const success = await updateProduct(updatedProduct);
    if (success) setShowEditProductModal(false);
  };

  const availableSubCategoriesForEdit = useMemo(() => {
    if (!editingProductCategory) return [];
    return categoryHierarchy[editingProductCategory]?.flatMap(section => section.items) || [];
  }, [editingProductCategory, categoryHierarchy]);


  const handleDeleteProductClick = (product: Product) => {
    setProductToDelete(product);
    setShowDeleteProductConfirm(true);
  };

  const confirmDeleteProduct = async () => {
    if (productToDelete) {
      await deleteProduct(productToDelete.id);
      setShowDeleteProductConfirm(false);
      setProductToDelete(null);
    }
  };


  return (
    <>
      <PageHeader
        title="Products"
        description={`${products.length} products · ${productStats.low} low on stock · ${productStats.out} out of stock`}
        actions={
          <>
            <input ref={csvFileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportCsvFile} />
            <Button icon={Download} onClick={handleExportCsv} title="Download the full catalog as a CSV file">
              <span className="hidden sm:inline">Export</span>
            </Button>
            <Button icon={Upload} onClick={() => csvFileInputRef.current?.click()} disabled={isImportingCsv} title="Bulk create or update products from a CSV file">
              <span className="hidden sm:inline">{isImportingCsv ? 'Importing…' : 'Import'}</span>
            </Button>
            <Button variant="primary" icon={Plus} onClick={handleAddProductClick}>Add product</Button>
          </>
        }
      />

      {csvImportResult && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full max-h-[80vh] flex flex-col">
            <div className="flex justify-between items-center px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-semibold text-slate-900 dark:text-white">CSV import results</h3>
              <button onClick={() => setCsvImportResult(null)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto overscroll-contain space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge tone="green">{csvImportResult.created} created</Badge>
                <Badge tone="blue">{csvImportResult.updated} updated</Badge>
                {csvImportResult.errors.length > 0 && <Badge tone="red">{csvImportResult.errors.length} error(s)</Badge>}
              </div>
              {csvImportResult.errors.length > 0 && (
                <ul className="space-y-1.5 text-sm">
                  {csvImportResult.errors.map((e, i) => (
                    <li key={i} className="text-rose-600 dark:text-rose-400">Row {e.row}: {e.message}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <PageBody>
        <Card className="overflow-hidden">
          {/* Category tabs */}
          <div className="flex gap-1 overflow-x-auto no-scrollbar px-4 pt-3 border-b border-slate-100 dark:border-slate-800">
            {[null, ...categories].map(category => {
              const active = activeCategory === category;
              const count = category ? products.filter(p => p.category === category).length : products.length;
              return (
                <button
                  key={category ?? '__all'}
                  onClick={() => { setActiveCategory(category); setCurrentPage(1); }}
                  className={cx(
                    'relative flex items-center gap-1.5 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                    active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  )}
                >
                  {category ?? 'All products'}
                  <span className="text-xs text-slate-400 tabular-nums">{count}</span>
                  {active && <span className="absolute left-2 right-2 bottom-0 h-0.5 rounded-full bg-emerald-600" />}
                </button>
              );
            })}
          </div>

          {/* Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-slate-100 dark:border-slate-800">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search by name, sub-category or SKU"
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className={cx(selectClass, 'w-full pl-9 pr-8')}
              />
              {searchQuery && (
                <button onClick={() => { setSearchQuery(''); setCurrentPage(1); }} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-600" aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>
            <SegmentedControl
              size="sm"
              value={stockFilter}
              onChange={(v) => { setStockFilter(v); setCurrentPage(1); }}
              options={[
                { value: 'all', label: 'All stock' },
                { value: 'in', label: 'In stock' },
                { value: 'low', label: <>Low <span className="text-amber-500 ml-0.5">{productStats.low}</span></> },
                { value: 'out', label: <>Out <span className="text-rose-500 ml-0.5">{productStats.out}</span></> },
              ]}
            />
          </div>

          {/* Phones: card list */}
          <ul className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedProducts.length === 0 && (
              <li><EmptyState icon={Package} title="No products match" description="Try another category, stock filter or search." /></li>
            )}
            {paginatedProducts.map(product => (
              <li key={product.id} className="p-4 flex gap-3">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center shrink-0">
                  {product.images?.length ? (
                    <img src={getProductThumbnail(product) ?? product.images[0]} alt="" className="w-full h-full object-contain p-1" loading="lazy" />
                  ) : <ImageIcon size={20} className="text-slate-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">{product.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{product.category} · {product.subCategory}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {getFormattedPrice(product.price * (1 - (product.discount || 0) / 100))}
                      </span>
                      <StockBadge stock={product.stock} />
                    </div>
                    <div className="flex items-center shrink-0">
                      <button onClick={() => handleEditProductClick(product)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Edit ${product.name}`}>
                        <Pencil size={15} />
                      </button>
                      <button onClick={() => handleDeleteProductClick(product)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={`Delete ${product.name}`}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {/* Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className={theadRow}>
                  <th className={th}>Product</th>
                  <th className={th}>Category</th>
                  <th className={cx(th, 'text-right')}>Price</th>
                  <th className={cx(th, 'hidden lg:table-cell')}>Variants</th>
                  <th className={th}>Stock</th>
                  <th className={cx(th, 'text-right')}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className={tbodyClass}>
                {paginatedProducts.length > 0 ? paginatedProducts.map(product => {
                  const uniqueColors = Array.from(new Set((product.variants || []).map(v => v.color))).filter(c => c);
                  const uniqueSizes = Array.from(new Set((product.variants || []).map(v => v.size))).filter(s => s);
                  const discount = product.discount || 0;
                  return (
                    <tr key={product.id} className={trHover}>
                      <td className={cx(td, 'max-w-[360px]')}>
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex items-center justify-center shrink-0">
                            {product.images?.length ? (
                              <img src={getProductThumbnail(product) ?? product.images[0]} alt="" className="w-full h-full object-contain p-0.5" loading="lazy" />
                            ) : <ImageIcon size={18} className="text-slate-400" />}
                          </div>
                          <div className="min-w-0">
                            <button onClick={() => handleEditProductClick(product)} className="text-left font-medium text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 line-clamp-2">
                              {product.name}
                            </button>
                            <p className="text-xs text-slate-400 dark:text-slate-500 font-mono" title={`SKU ${product.id.toUpperCase()}`}>
                              {product.id.slice(0, 8).toUpperCase()}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className={td}>
                        <p className="text-slate-800 dark:text-slate-200 whitespace-nowrap">{product.category}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">{product.subCategory}</p>
                      </td>
                      <td className={cx(td, 'text-right whitespace-nowrap')}>
                        <p className="font-semibold text-slate-900 dark:text-white tabular-nums">{getFormattedPrice(product.price * (1 - discount / 100))}</p>
                        {discount > 0 && (
                          <p className="text-xs">
                            <span className="text-slate-400 line-through tabular-nums">{getFormattedPrice(product.price)}</span>
                            <span className="ml-1.5 font-medium text-rose-600 dark:text-rose-400">−{discount}%</span>
                          </p>
                        )}
                      </td>
                      <td className={cx(td, 'hidden lg:table-cell text-xs text-slate-500 dark:text-slate-400')}>
                        {uniqueColors.length || uniqueSizes.length ? (
                          <div className="flex flex-col gap-0.5">
                            {uniqueColors.length > 0 && <span title={uniqueColors.join(', ')}>{uniqueColors.length} colour{uniqueColors.length === 1 ? '' : 's'}</span>}
                            {uniqueSizes.length > 0 && <span title={uniqueSizes.join(', ')}>{uniqueSizes.length} size{uniqueSizes.length === 1 ? '' : 's'}</span>}
                          </div>
                        ) : <span className="text-slate-300 dark:text-slate-600">—</span>}
                      </td>
                      <td className={td}><StockBadge stock={product.stock} /></td>
                      <td className={cx(td, 'text-right whitespace-nowrap')}>
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" icon={Pencil} onClick={() => handleEditProductClick(product)}>Edit</Button>
                          <button
                            onClick={() => handleDeleteProductClick(product)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 transition-colors"
                            aria-label={`Delete ${product.name}`}
                            title="Delete product"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={6}><EmptyState icon={Package} title="No products match" description="Try another category, stock filter or search." /></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            totalItems={filteredProducts.length}
            itemsPerPage={PRODUCTS_PER_PAGE}
            itemLabel="products"
          />
        </Card>
      </PageBody>

      {showAddProductModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl w-full max-w-3xl max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 relative overflow-hidden">
            <h3 className="shrink-0 text-lg font-semibold text-slate-900 dark:text-white px-5 sm:px-6 py-4 pr-14 border-b border-slate-100 dark:border-slate-800">Add product</h3>
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 content-start gap-x-5 gap-y-4 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5">
              <div className="col-span-full">
                <label htmlFor="productName" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product Name</label>
                <input
                  id="productName"
                  type="text"
                  placeholder="e.g. Gaming Mouse"
                  value={newProductName}
                  onChange={(e) => { setNewProductName(e.target.value); setAddFormErrors(prev => ({ ...prev, name: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {addFormErrors.name && <p className="text-rose-600 text-xs mt-1">{addFormErrors.name}</p>}
              </div>

              <div className="col-span-full">
                <label htmlFor="productDescription" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                <textarea
                  id="productDescription"
                  placeholder="A detailed description of the product."
                  value={newProductDescription}
                  onChange={(e) => { setNewProductDescription(e.target.value); setAddFormErrors(prev => ({ ...prev, description: '' })); }}
                  className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm h-28 resize-y text-slate-900 dark:text-slate-100"
                />
                {addFormErrors.description && <p className="text-rose-600 text-xs mt-1">{addFormErrors.description}</p>}
              </div>

              <div>
                <label htmlFor="productPrice" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Price (RWF)</label>
                <input
                  id="productPrice"
                  type="text" // avoids browser locale issues with type="number"
                  inputMode="numeric"
                  pattern="[0-9]*[.]?[0-9]*"
                  placeholder="0.00"
                  value={newProductPrice}
                  onChange={(e) => { setNewProductPrice(e.target.value); setAddFormErrors(prev => ({ ...prev, price: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {addFormErrors.price && <p className="text-rose-600 text-xs mt-1">{addFormErrors.price}</p>}
              </div>

              <div>
                <label htmlFor="productStock" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Stock Quantity</label>
                <input
                  id="productStock"
                  type="number"
                  step="1"
                  placeholder="0"
                  value={newProductStock}
                  onChange={(e) => { setNewProductStock(e.target.value); setAddFormErrors(prev => ({ ...prev, stock: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {addFormErrors.stock && <p className="text-rose-600 text-xs mt-1">{addFormErrors.stock}</p>}
              </div>

              <div>
                <label htmlFor="productDiscount" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Discount (%)</label>
                <input
                  id="productDiscount"
                  type="number"
                  placeholder="0"
                  value={newProductDiscount}
                  onChange={(e) => { setNewProductDiscount(e.target.value); setAddFormErrors(prev => ({ ...prev, discount: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {addFormErrors.discount && <p className="text-rose-600 text-xs mt-1">{addFormErrors.discount}</p>}
              </div>

              <div>
                <label htmlFor="productCategory" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Category</label>
                <select
                  id="productCategory"
                  value={newProductCategory}
                  onChange={(e) => {
                    setNewProductCategory(e.target.value);
                    setNewProductSubCategory(''); // Reset sub-category when category changes
                    setAddFormErrors(prev => ({ ...prev, category: '' }));
                  }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                >
                  <option value="">Select category</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                {addFormErrors.category && <p className="text-rose-600 text-xs mt-1">{addFormErrors.category}</p>}
              </div>

              <div>
                <label htmlFor="productSubCategory" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Sub-category</label>
                <select
                  id="productSubCategory"
                  value={newProductSubCategory}
                  onChange={(e) => { setNewProductSubCategory(e.target.value); setAddFormErrors(prev => ({ ...prev, subCategory: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                  disabled={!newProductCategory}
                >
                  <option value="">Select sub-category</option>
                  {availableSubCategoriesForAdd.map(subCat => (
                    <option key={subCat} value={subCat}>{subCat}</option>
                  ))}
                </select>
                {addFormErrors.subCategory && <p className="text-rose-600 text-xs mt-1">{addFormErrors.subCategory}</p>}
              </div>

              <div className="col-span-full">
                <label htmlFor="productImages" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product Images</label>
                <input
                  id="productImages"
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => handleImageFileChange(e, setNewProductImagePreviews, setAddFormErrors, setIsUploadingNewImages)}
                  disabled={isUploadingNewImages}
                  className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 p-3 text-sm text-slate-600 dark:text-slate-300 outline-none focus:ring-2 focus:ring-emerald-500/40 file:mr-3 file:h-8 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-white dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 file:shadow-sm file:ring-1 file:ring-slate-200 dark:file:ring-slate-700 hover:file:bg-slate-50 disabled:opacity-60 cursor-pointer"
                />
                {isUploadingNewImages && <p className="text-emerald-600 text-xs mt-1.5">Uploading...</p>}
                {addFormErrors.images && <p className="text-rose-600 text-xs mt-1">{addFormErrors.images}</p>}

                {newProductImagePreviews.length > 0 && (
                  <>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">Click the star on one or more images to use them as this product's card/listing thumbnail. No thumbnail selected uses the first image.</p>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {newProductImagePreviews.map((preview, index) => {
                        const isThumbnail = newProductThumbnailImages.includes(preview);
                        return (
                          <div key={index} className="relative w-24 h-24 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 group">
                            <img src={preview} alt={`Product Preview ${index + 1}`} className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => toggleThumbnailImage(preview, setNewProductThumbnailImages)}
                              className={`absolute bottom-1 left-1 rounded-full p-0.5 backdrop-blur-sm transition-all ${isThumbnail ? 'bg-amber-400 text-white opacity-100' : 'bg-white/70 text-slate-500 hover:text-amber-500 hover:bg-white opacity-0 group-hover:opacity-100'}`}
                              title={isThumbnail ? 'Used as thumbnail' : 'Set as thumbnail'}
                            >
                              <Star size={14} fill={isThumbnail ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveImage(index, setNewProductImagePreviews, setAddFormErrors, setNewProductThumbnailImages)}
                              className="absolute top-1 right-1 bg-white/70 backdrop-blur-sm rounded-full p-0.5 text-slate-500 hover:text-rose-600 hover:bg-white transition-all opacity-0 group-hover:opacity-100"
                              title="Remove image"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="col-span-full">
                <label htmlFor="productVideo" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product Videos (Optional)</label>
                <input
                  id="productVideo"
                  type="file"
                  multiple
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => handleVideoFileChange(e, setNewProductVideoUrls, setIsUploadingNewVideo)}
                  disabled={isUploadingNewVideo}
                  className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 p-3 text-sm text-slate-600 dark:text-slate-300 outline-none focus:ring-2 focus:ring-emerald-500/40 file:mr-3 file:h-8 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-white dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 file:shadow-sm file:ring-1 file:ring-slate-200 dark:file:ring-slate-700 hover:file:bg-slate-50 disabled:opacity-60 cursor-pointer"
                />
                {isUploadingNewVideo && <p className="text-emerald-600 text-xs mt-1.5">Uploading...</p>}

                {newProductVideoUrls.length > 0 && (
                  <>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">Click the star on a video to open the product on it first instead of a photo - Add to Cart/Buy Now stay hidden while it's playing, same as a starred cover photo.</p>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {newProductVideoUrls.map((url, index) => {
                        const isThumbnail = newProductThumbnailImages.includes(url);
                        return (
                          <div key={index} className="relative w-40 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 group">
                            <video src={url} controls className="w-full h-24 bg-black object-contain" />
                            <button
                              type="button"
                              onClick={() => toggleThumbnailImage(url, setNewProductThumbnailImages)}
                              className={`absolute bottom-1 left-1 rounded-full p-0.5 backdrop-blur-sm transition-all ${isThumbnail ? 'bg-amber-400 text-white opacity-100' : 'bg-white/70 text-slate-500 hover:text-amber-500 hover:bg-white opacity-0 group-hover:opacity-100'}`}
                              title={isThumbnail ? 'Used as thumbnail' : 'Set as thumbnail'}
                            >
                              <Star size={14} fill={isThumbnail ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveVideo(index, setNewProductVideoUrls, setNewProductThumbnailImages)}
                              className="absolute top-1 right-1 bg-white/70 backdrop-blur-sm rounded-full p-0.5 text-slate-500 hover:text-rose-600 hover:bg-white transition-all opacity-0 group-hover:opacity-100"
                              title="Remove video"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="col-span-full flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <input
                  id="productFeatured"
                  type="checkbox"
                  checked={newProductFeatured}
                  onChange={(e) => setNewProductFeatured(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                />
                <label htmlFor="productFeatured" className="text-sm font-medium text-slate-800 dark:text-slate-200">Featured Product</label>
              </div>

              <div className="col-span-full flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <input
                  id="productGroupBuyEnabled"
                  type="checkbox"
                  checked={newProductGroupBuyEnabled}
                  onChange={(e) => setNewProductGroupBuyEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                />
                <label htmlFor="productGroupBuyEnabled" className="text-sm font-medium text-slate-800 dark:text-slate-200">Allow Group Buying ("Buy Together")</label>
              </div>

              <div className="col-span-full rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <input
                    id="productIsSingleProduct"
                    type="checkbox"
                    checked={newProductIsSingleProduct}
                    onChange={(e) => setNewProductIsSingleProduct(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                  />
                  <label htmlFor="productIsSingleProduct" className="text-sm font-medium text-slate-800 dark:text-slate-200">Single product (multiple angles)</label>
                </div>
                <p className="mt-1.5 pl-7 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Checked (default): these photos are all views of one item - Add to Cart/Buy Now always use the first photo, no matter which one the shopper is looking at. Uncheck only if this product has no colors/sizes or per-image stock below, but you still want whichever photo is on screen to be the one added to the cart.
                </p>
              </div>

              <div className="col-span-full">
                <AdminVariantManager
                  variants={newProductVariants}
                  onChange={setNewProductVariants}
                  images={newProductImagePreviews}
                  colorImages={newProductColorImages}
                  onColorImagesChange={setNewProductColorImages}
                  sizeImages={newProductSizeImages}
                  onSizeImagesChange={setNewProductSizeImages}
                  productStock={parseInt(newProductStock) || 0}
                />
              </div>

              <div className="col-span-full">
                <AdminImageStockManager
                  images={newProductImagePreviews}
                  variants={newProductVariants}
                  onChange={setNewProductVariants}
                  productStock={parseInt(newProductStock) || 0}
                />
              </div>

              <div className="col-span-full">
                <AdminImageDetailsManager
                  images={newProductImagePreviews}
                  imageDetails={newProductImageDetails}
                  onChange={setNewProductImageDetails}
                  defaultName={newProductName || 'Product name'}
                  defaultDescription={newProductDescription}
                />
              </div>

            </div>

            <div className="shrink-0 flex flex-wrap justify-end gap-2 px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <button
                onClick={() => setShowAddProductModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNewProduct}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors"
              >
                Add product
              </button>
            </div>
            <button
              onClick={() => setShowAddProductModal(false)}
              className="absolute top-3.5 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {showEditProductModal && editingProductId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl w-full max-w-3xl max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 relative overflow-hidden">
            <h3 className="shrink-0 text-lg font-semibold text-slate-900 dark:text-white px-5 sm:px-6 py-4 pr-14 border-b border-slate-100 dark:border-slate-800"><span className="block text-xs font-medium text-slate-500 dark:text-slate-400">Edit product</span><span className="block truncate">{editingProductName}</span></h3>
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 content-start gap-x-5 gap-y-4 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5">
              <div className="col-span-full">
                <label htmlFor="editProductName" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product Name</label>
                <input
                  id="editProductName"
                  type="text"
                  placeholder="e.g. Gaming Mouse"
                  value={editingProductName}
                  onChange={(e) => { setEditingProductName(e.target.value); setEditFormErrors(prev => ({ ...prev, name: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {editFormErrors.name && <p className="text-rose-600 text-xs mt-1">{editFormErrors.name}</p>}
              </div>

              <div className="col-span-full">
                <label htmlFor="editProductDescription" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Description</label>
                <textarea
                  id="editProductDescription"
                  placeholder="A detailed description of the product."
                  value={editingProductDescription}
                  onChange={(e) => { setEditingProductDescription(e.target.value); setEditFormErrors(prev => ({ ...prev, description: '' })); }}
                  className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm h-28 resize-y text-slate-900 dark:text-slate-100"
                />
                {editFormErrors.description && <p className="text-rose-600 text-xs mt-1">{editFormErrors.description}</p>}
              </div>

              <div>
                <label htmlFor="editProductPrice" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Price (RWF)</label>
                <input
                  id="editProductPrice"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*[.]?[0-9]*"
                  placeholder="0.00"
                  value={editingProductPrice}
                  onChange={(e) => { setEditingProductPrice(e.target.value); setEditFormErrors(prev => ({ ...prev, price: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {editFormErrors.price && <p className="text-rose-600 text-xs mt-1">{editFormErrors.price}</p>}
              </div>

              <div>
                <label htmlFor="editProductStock" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Stock Quantity</label>
                <input
                  id="editProductStock"
                  type="number"
                  step="1"
                  placeholder="0"
                  value={editingProductStock}
                  onChange={(e) => { setEditingProductStock(e.target.value); setEditFormErrors(prev => ({ ...prev, stock: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {editFormErrors.stock && <p className="text-rose-600 text-xs mt-1">{editFormErrors.stock}</p>}
              </div>

              <div>
                <label htmlFor="editProductDiscount" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Discount (%)</label>
                <input
                  id="editProductDiscount"
                  type="number"
                  placeholder="0"
                  value={editingProductDiscount}
                  onChange={(e) => { setEditingProductDiscount(e.target.value); setEditFormErrors(prev => ({ ...prev, discount: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {editFormErrors.discount && <p className="text-rose-600 text-xs mt-1">{editFormErrors.discount}</p>}
              </div>

              <div>
                <label htmlFor="editProductCategory" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Category</label>
                <select
                  id="editProductCategory"
                  value={editingProductCategory}
                  onChange={(e) => {
                    setEditingProductCategory(e.target.value);
                    setEditingProductSubCategory('');
                    setEditFormErrors(prev => ({ ...prev, category: '' }));
                  }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                >
                  <option value="">Select category</option>
                  {categories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
                {editFormErrors.category && <p className="text-rose-600 text-xs mt-1">{editFormErrors.category}</p>}
              </div>

              <div>
                <label htmlFor="editProductSubCategory" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Sub-category</label>
                <select
                  id="editProductSubCategory"
                  value={editingProductSubCategory}
                  onChange={(e) => { setEditingProductSubCategory(e.target.value); setEditFormErrors(prev => ({ ...prev, subCategory: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                  disabled={!editingProductCategory}
                >
                  <option value="">Select sub-category</option>
                  {availableSubCategoriesForEdit.map(subCat => (
                    <option key={subCat} value={subCat}>{subCat}</option>
                  ))}
                </select>
                {editFormErrors.subCategory && <p className="text-rose-600 text-xs mt-1">{editFormErrors.subCategory}</p>}
              </div>

              <div className="col-span-full">
                <label htmlFor="editProductImages" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product Images</label>
                <input
                  id="editProductImages"
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(e) => handleImageFileChange(e, setEditingProductImagePreviews, setEditFormErrors, setIsUploadingEditImages)}
                  disabled={isUploadingEditImages}
                  className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 p-3 text-sm text-slate-600 dark:text-slate-300 outline-none focus:ring-2 focus:ring-emerald-500/40 file:mr-3 file:h-8 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-white dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 file:shadow-sm file:ring-1 file:ring-slate-200 dark:file:ring-slate-700 hover:file:bg-slate-50 disabled:opacity-60 cursor-pointer"
                />
                {isUploadingEditImages && <p className="text-emerald-600 text-xs mt-1.5">Uploading...</p>}
                {editFormErrors.images && <p className="text-rose-600 text-xs mt-1">{editFormErrors.images}</p>}

                {editingProductImagePreviews.length > 0 && (
                  <>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">Click the star on one or more images to use them as this product's card/listing thumbnail. No thumbnail selected uses the first image.</p>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {editingProductImagePreviews.map((preview, index) => {
                        const isThumbnail = editingProductThumbnailImages.includes(preview);
                        return (
                          <div key={index} className="relative w-24 h-24 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 group">
                            <img src={preview} alt={`Product Preview ${index + 1}`} className="w-full h-full object-cover" />
                            <button
                              type="button"
                              onClick={() => toggleThumbnailImage(preview, setEditingProductThumbnailImages)}
                              className={`absolute bottom-1 left-1 rounded-full p-0.5 backdrop-blur-sm transition-all ${isThumbnail ? 'bg-amber-400 text-white opacity-100' : 'bg-white/70 text-slate-500 hover:text-amber-500 hover:bg-white opacity-0 group-hover:opacity-100'}`}
                              title={isThumbnail ? 'Used as thumbnail' : 'Set as thumbnail'}
                            >
                              <Star size={14} fill={isThumbnail ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveImage(index, setEditingProductImagePreviews, setEditFormErrors, setEditingProductThumbnailImages)}
                              className="absolute top-1 right-1 bg-white/70 backdrop-blur-sm rounded-full p-0.5 text-slate-500 hover:text-rose-600 hover:bg-white transition-all opacity-0 group-hover:opacity-100"
                              title="Remove image"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="col-span-full">
                <label htmlFor="editProductVideo" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Product Videos (Optional)</label>
                <input
                  id="editProductVideo"
                  type="file"
                  multiple
                  accept="video/mp4,video/webm,video/quicktime"
                  onChange={(e) => handleVideoFileChange(e, setEditingProductVideoUrls, setIsUploadingEditVideo)}
                  disabled={isUploadingEditVideo}
                  className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950 p-3 text-sm text-slate-600 dark:text-slate-300 outline-none focus:ring-2 focus:ring-emerald-500/40 file:mr-3 file:h-8 file:px-3 file:rounded-md file:border-0 file:text-sm file:font-medium file:bg-white dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 file:shadow-sm file:ring-1 file:ring-slate-200 dark:file:ring-slate-700 hover:file:bg-slate-50 disabled:opacity-60 cursor-pointer"
                />
                {isUploadingEditVideo && <p className="text-emerald-600 text-xs mt-1.5">Uploading...</p>}

                {editingProductVideoUrls.length > 0 && (
                  <>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">Click the star on a video to open the product on it first instead of a photo - Add to Cart/Buy Now stay hidden while it's playing, same as a starred cover photo.</p>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {editingProductVideoUrls.map((url, index) => {
                        const isThumbnail = editingProductThumbnailImages.includes(url);
                        return (
                          <div key={index} className="relative w-40 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 group">
                            <video src={url} controls className="w-full h-24 bg-black object-contain" />
                            <button
                              type="button"
                              onClick={() => toggleThumbnailImage(url, setEditingProductThumbnailImages)}
                              className={`absolute bottom-1 left-1 rounded-full p-0.5 backdrop-blur-sm transition-all ${isThumbnail ? 'bg-amber-400 text-white opacity-100' : 'bg-white/70 text-slate-500 hover:text-amber-500 hover:bg-white opacity-0 group-hover:opacity-100'}`}
                              title={isThumbnail ? 'Used as thumbnail' : 'Set as thumbnail'}
                            >
                              <Star size={14} fill={isThumbnail ? 'currentColor' : 'none'} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveVideo(index, setEditingProductVideoUrls, setEditingProductThumbnailImages)}
                              className="absolute top-1 right-1 bg-white/70 backdrop-blur-sm rounded-full p-0.5 text-slate-500 hover:text-rose-600 hover:bg-white transition-all opacity-0 group-hover:opacity-100"
                              title="Remove video"
                            >
                              <X size={16} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="col-span-full flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <input
                  id="editProductFeatured"
                  type="checkbox"
                  checked={editingProductFeatured}
                  onChange={(e) => setEditingProductFeatured(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                />
                <label htmlFor="editProductFeatured" className="text-sm font-medium text-slate-800 dark:text-slate-200">Featured Product</label>
              </div>

              <div className="col-span-full flex items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <input
                  id="editProductGroupBuyEnabled"
                  type="checkbox"
                  checked={editingProductGroupBuyEnabled}
                  onChange={(e) => setEditingProductGroupBuyEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                />
                <label htmlFor="editProductGroupBuyEnabled" className="text-sm font-medium text-slate-800 dark:text-slate-200">Allow Group Buying ("Buy Together")</label>
              </div>

              <div className="col-span-full rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <input
                    id="editProductIsSingleProduct"
                    type="checkbox"
                    checked={editingProductIsSingleProduct}
                    onChange={(e) => setEditingProductIsSingleProduct(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600"
                  />
                  <label htmlFor="editProductIsSingleProduct" className="text-sm font-medium text-slate-800 dark:text-slate-200">Single product (multiple angles)</label>
                </div>
                <p className="mt-1.5 pl-7 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Checked (default): these photos are all views of one item - Add to Cart/Buy Now always use the first photo, no matter which one the shopper is looking at. Uncheck only if this product has no colors/sizes or per-image stock below, but you still want whichever photo is on screen to be the one added to the cart.
                </p>
              </div>

              <div className="col-span-full">
                <AdminVariantManager
                  variants={editingProductVariants}
                  onChange={setEditingProductVariants}
                  images={editingProductImagePreviews}
                  colorImages={editingProductColorImages}
                  onColorImagesChange={setEditingProductColorImages}
                  sizeImages={editingProductSizeImages}
                  onSizeImagesChange={setEditingProductSizeImages}
                  productStock={parseInt(editingProductStock) || 0}
                />
              </div>

              <div className="col-span-full">
                <AdminImageStockManager
                  images={editingProductImagePreviews}
                  variants={editingProductVariants}
                  onChange={setEditingProductVariants}
                  productStock={parseInt(editingProductStock) || 0}
                />
              </div>

              <div className="col-span-full">
                <AdminImageDetailsManager
                  images={editingProductImagePreviews}
                  imageDetails={editingProductImageDetails}
                  onChange={setEditingProductImageDetails}
                  defaultName={editingProductName || 'Product name'}
                  defaultDescription={editingProductDescription}
                />
              </div>

            </div>

            <div className="shrink-0 flex flex-wrap justify-end gap-2 px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
              <button
                onClick={() => setShowEditProductModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEditedProduct}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors"
              >
                Save changes
              </button>
            </div>
            <button
              onClick={() => setShowEditProductModal(false)}
              className="absolute top-3.5 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={showDeleteProductConfirm}
        onClose={() => setShowDeleteProductConfirm(false)}
        onConfirm={confirmDeleteProduct}
        title="Delete product?"
        message={`Are you sure you want to delete the product "${productToDelete?.name}"? This action cannot be undone.`}
        confirmButtonText="Delete product"
      />
    </>
  );
};

export default AdminManageProducts;
