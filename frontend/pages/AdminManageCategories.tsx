
import React, { useState } from 'react';
import { Plus, Pencil, Trash2, ChevronRight, ChevronDown, X, Wand2, Loader2, Tag } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { CategorySection } from '../constants';
import ConfirmationModal from '../components/ConfirmationModal';
import { apiFetch, ApiError } from '../api';
import { translateCategory } from '../translations';
import { PageHeader, PageBody, Card, Button, Badge, EmptyState, cx } from '../components/admin/ui';

const AdminManageCategories: React.FC = () => {
  const {
    categories,
    categoryHierarchy,
    categoryTranslations,
    addCategory,
    updateCategoryName,
    deleteCategory,
    addCategorySection,
    updateCategorySection,
    deleteCategorySection,
    token,
    showToast,
    products,
  } = useAppContext();
  const totalSections = categories.reduce((n, c) => n + (categoryHierarchy[c]?.length || 0), 0);
  const totalItems = categories.reduce((n, c) => n + (categoryHierarchy[c] || []).reduce((m, s) => m + s.items.length, 0), 0);

  // Fetches Kinyarwanda suggestions for a batch of English strings - a *suggestion* only, never
  // saved on its own. The free translation API is unreliable enough for Kinyarwanda that some
  // results are outright wrong, so this only ever fills the form field for the admin to review
  // (and correct or clear) before actually saving anything.
  const suggestTranslations = async (texts: string[]): Promise<(string | null)[]> => {
    try {
      const { translations } = await apiFetch<{ translations: (string | null)[] }>('/categories/translate', {
        method: 'POST',
        body: JSON.stringify({ texts }),
      }, token);
      return translations;
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not fetch a translation suggestion.', 'error');
      return texts.map(() => null);
    }
  };

  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryNameKin, setNewCategoryNameKin] = useState('');
  const [categoryNameError, setCategoryNameError] = useState('');

  const [showEditCategoryModal, setShowEditCategoryModal] = useState(false);
  const [editingCategoryOldName, setEditingCategoryOldName] = useState('');
  const [editingCategoryNewName, setEditingCategoryNewName] = useState('');
  const [editingCategoryNewNameKin, setEditingCategoryNewNameKin] = useState('');
  const [editingCategoryError, setEditingCategoryError] = useState('');

  const [showAddSubCategorySectionModal, setShowAddSubCategorySectionModal] = useState(false);
  const [currentCategoryForSub, setCurrentCategoryForSub] = useState('');
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newSectionTitleKin, setNewSectionTitleKin] = useState('');
  const [newSectionItems, setNewSectionItems] = useState(''); // Comma separated string
  const [newSectionItemsKin, setNewSectionItemsKin] = useState(''); // Comma separated, same order as newSectionItems
  const [newSectionError, setNewSectionError] = useState('');

  const [showEditSubCategorySectionModal, setShowEditSubCategorySectionModal] = useState(false);
  const [editingSubCategoryCategoryName, setEditingSubCategoryCategoryName] = useState('');
  const [editingSubCategoryOldSectionTitle, setEditingSubCategoryOldSectionTitle] = useState('');
  const [editingSubCategorySectionTitle, setEditingSubCategorySectionTitle] = useState('');
  const [editingSubCategorySectionTitleKin, setEditingSubCategorySectionTitleKin] = useState('');
  const [editingSubCategorySectionItems, setEditingSubCategorySectionItems] = useState('');
  const [editingSubCategorySectionItemsKin, setEditingSubCategorySectionItemsKin] = useState('');
  const [editingSubCategoryError, setEditingSubCategoryError] = useState('');

  const [showDeleteCategoryConfirm, setShowDeleteCategoryConfirm] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState('');

  const [showDeleteSectionConfirm, setShowDeleteSectionConfirm] = useState(false);
  const [categoryForSectionToDelete, setCategoryForSectionToDelete] = useState('');
  const [sectionToDelete, setSectionToDelete] = useState('');

  // Comma-separated lists (items/itemsKin) are entered as free text but need to line up by
  // position - trimming without dropping empty slots keeps "A, , C" translating as ['A','','C'],
  // not silently collapsing to two items and misaligning with the English list.
  const parseCommaList = (value: string): string[] => value.split(',').map(item => item.trim());

  const [isSuggestingNewCategory, setIsSuggestingNewCategory] = useState(false);
  const [isSuggestingEditCategory, setIsSuggestingEditCategory] = useState(false);
  const [isSuggestingNewSection, setIsSuggestingNewSection] = useState(false);
  const [isSuggestingEditSection, setIsSuggestingEditSection] = useState(false);

  const handleSuggestNewCategoryName = async () => {
    if (!newCategoryName.trim()) {
      showToast('Type the English category name first.', 'error');
      return;
    }
    setIsSuggestingNewCategory(true);
    const [suggestion] = await suggestTranslations([newCategoryName.trim()]);
    setIsSuggestingNewCategory(false);
    if (suggestion) setNewCategoryNameKin(suggestion);
    else showToast('No suggestion available for that one - please type it in manually.', 'info');
  };

  const handleSuggestEditCategoryName = async () => {
    if (!editingCategoryNewName.trim()) {
      showToast('Type the English category name first.', 'error');
      return;
    }
    setIsSuggestingEditCategory(true);
    const [suggestion] = await suggestTranslations([editingCategoryNewName.trim()]);
    setIsSuggestingEditCategory(false);
    if (suggestion) setEditingCategoryNewNameKin(suggestion);
    else showToast('No suggestion available for that one - please type it in manually.', 'info');
  };

  // Suggests a translation for the section title + every item in one batch call, then rebuilds
  // the Kinyarwanda comma-list preserving the exact same positions (including any blank slots) as
  // the English one, so the two lists stay aligned the same way zipItemsWithTranslations expects.
  const suggestSectionTranslations = async (
    title: string,
    itemsRaw: string,
    applyTitle: (value: string) => void,
    applyItems: (value: string) => void,
    setBusy: (busy: boolean) => void
  ) => {
    const englishItems = parseCommaList(itemsRaw);
    const nonEmpty = englishItems.map((v, i) => ({ v, i })).filter(x => x.v);
    const trimmedTitle = title.trim();
    if (!trimmedTitle && nonEmpty.length === 0) {
      showToast('Type the English title and/or items first.', 'error');
      return;
    }
    setBusy(true);
    const texts = [...(trimmedTitle ? [trimmedTitle] : []), ...nonEmpty.map(x => x.v)];
    const results = await suggestTranslations(texts);
    setBusy(false);

    let cursor = 0;
    if (trimmedTitle) {
      const titleSuggestion = results[cursor++];
      if (titleSuggestion) applyTitle(titleSuggestion);
    }
    const itemsKinArray = englishItems.map(() => '');
    nonEmpty.forEach(({ i }) => {
      itemsKinArray[i] = results[cursor++] || '';
    });
    applyItems(itemsKinArray.join(', '));
  };

  const handleAddCategoryClick = () => {
    setNewCategoryName('');
    setNewCategoryNameKin('');
    setCategoryNameError('');
    setShowAddCategoryModal(true);
  };

  const handleSaveNewCategory = async () => {
    if (!newCategoryName.trim()) {
      setCategoryNameError('Category name cannot be empty.');
      return;
    }
    if (categories.some(cat => cat.toLowerCase() === newCategoryName.toLowerCase())) {
      setCategoryNameError(`Category "${newCategoryName}" already exists.`);
      return;
    }
    const success = await addCategory(newCategoryName.trim(), newCategoryNameKin.trim() || undefined);
    if (success) setShowAddCategoryModal(false);
  };

  const handleEditCategoryClick = (category: string) => {
    setEditingCategoryOldName(category);
    setEditingCategoryNewName(category);
    setEditingCategoryNewNameKin(categoryTranslations[category] || '');
    setEditingCategoryError('');
    setShowEditCategoryModal(true);
  };

  const handleSaveEditedCategory = async () => {
    if (!editingCategoryNewName.trim()) {
      setEditingCategoryError('Category name cannot be empty.');
      return;
    }
    if (editingCategoryNewName.toLowerCase() !== editingCategoryOldName.toLowerCase() &&
        categories.some(cat => cat.toLowerCase() === editingCategoryNewName.toLowerCase())) {
      setEditingCategoryError(`Category "${editingCategoryNewName}" already exists.`);
      return;
    }
    const success = await updateCategoryName(editingCategoryOldName, editingCategoryNewName.trim(), editingCategoryNewNameKin.trim() || undefined);
    if (success) setShowEditCategoryModal(false);
  };

  const handleDeleteCategoryClick = (category: string) => {
    setCategoryToDelete(category);
    setShowDeleteCategoryConfirm(true);
  };

  const confirmDeleteCategory = async () => {
    await deleteCategory(categoryToDelete);
    setShowDeleteCategoryConfirm(false);
    setCategoryToDelete('');
  };

  // Comma-separated items/itemsKin are entered as two parallel free-text lists - lines them up by
  // position so itemsKin[i] stays the translation of items[i], dropping only slots where the
  // English item itself is blank (same as the original filter(item => item) behavior).
  const zipItemsWithTranslations = (rawItems: string, rawItemsKin: string): { items: string[]; itemsKin: string[] } => {
    const englishParts = parseCommaList(rawItems);
    const kinParts = parseCommaList(rawItemsKin);
    const items: string[] = [];
    const itemsKin: string[] = [];
    englishParts.forEach((item, i) => {
      if (!item) return;
      items.push(item);
      itemsKin.push(kinParts[i] || '');
    });
    return { items, itemsKin };
  };

  const handleAddSubCategorySectionClick = (categoryName: string) => {
    setCurrentCategoryForSub(categoryName);
    setNewSectionTitle('');
    setNewSectionTitleKin('');
    setNewSectionItems('');
    setNewSectionItemsKin('');
    setNewSectionError('');
    setShowAddSubCategorySectionModal(true);
  };

  const handleSaveNewSubCategorySection = async () => {
    if (!newSectionTitle.trim()) {
      setNewSectionError('Section title cannot be empty.');
      return;
    }
    if (categoryHierarchy[currentCategoryForSub]?.some(s => s.title.toLowerCase() === newSectionTitle.toLowerCase())) {
      setNewSectionError(`Section "${newSectionTitle}" already exists in category "${currentCategoryForSub}".`);
      return;
    }

    const { items, itemsKin } = zipItemsWithTranslations(newSectionItems, newSectionItemsKin);
    const success = await addCategorySection(currentCategoryForSub, newSectionTitle.trim(), items, newSectionTitleKin.trim() || undefined, itemsKin);
    if (success) setShowAddSubCategorySectionModal(false);
  };

  const handleEditSubCategorySectionClick = (categoryName: string, section: CategorySection) => {
    setEditingSubCategoryCategoryName(categoryName);
    setEditingSubCategoryOldSectionTitle(section.title);
    setEditingSubCategorySectionTitle(section.title);
    setEditingSubCategorySectionTitleKin(section.titleKin || '');
    setEditingSubCategorySectionItems(section.items.join(', '));
    setEditingSubCategorySectionItemsKin((section.itemsKin || []).join(', '));
    setEditingSubCategoryError('');
    setShowEditSubCategorySectionModal(true);
  };

  const handleSaveEditedSubCategorySection = async () => {
    if (!editingSubCategorySectionTitle.trim()) {
      setEditingSubCategoryError('Section title cannot be empty.');
      return;
    }

    if (editingSubCategorySectionTitle.toLowerCase() !== editingSubCategoryOldSectionTitle.toLowerCase() &&
        categoryHierarchy[editingSubCategoryCategoryName]?.some(s => s.title.toLowerCase() === editingSubCategorySectionTitle.toLowerCase())) {
      setEditingSubCategoryError(`Section "${editingSubCategorySectionTitle}" already exists in category "${editingSubCategoryCategoryName}".`);
      return;
    }

    const { items, itemsKin } = zipItemsWithTranslations(editingSubCategorySectionItems, editingSubCategorySectionItemsKin);
    const success = await updateCategorySection(
      editingSubCategoryCategoryName,
      editingSubCategoryOldSectionTitle,
      { title: editingSubCategorySectionTitle.trim(), titleKin: editingSubCategorySectionTitleKin.trim() || undefined, items, itemsKin }
    );
    if (success) setShowEditSubCategorySectionModal(false);
  };

  const handleDeleteSubCategorySectionClick = (categoryName: string, sectionTitle: string) => {
    setCategoryForSectionToDelete(categoryName);
    setSectionToDelete(sectionTitle);
    setShowDeleteSectionConfirm(true);
  };

  const confirmDeleteSubCategorySection = async () => {
    await deleteCategorySection(categoryForSectionToDelete, sectionToDelete);
    setShowDeleteSectionConfirm(false);
    setCategoryForSectionToDelete('');
    setSectionToDelete('');
  };

  const toggleCategoryExpansion = (categoryName: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [categoryName]: !prev[categoryName]
    }));
  };

  return (
    <>
      <PageHeader
        title="Categories"
        description={`${categories.length} categories · ${totalSections} sections · ${totalItems} sub-categories shoppers can browse`}
        actions={<Button variant="primary" icon={Plus} onClick={handleAddCategoryClick}>Add category</Button>}
      />

      <PageBody>
        {categories.length === 0 ? (
          <Card>
            <EmptyState
              icon={Tag}
              title="No categories yet"
              description="Categories group your products in the shop menu. Add your first one to get started."
              action={<Button variant="primary" icon={Plus} onClick={handleAddCategoryClick}>Add category</Button>}
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {categories.map((category) => {
                const sections = categoryHierarchy[category] || [];
                const itemCount = sections.reduce((n, s) => n + s.items.length, 0);
                const productCount = products.filter(p => p.category === category).length;
                const expanded = !!expandedCategories[category];
                // What shoppers see in Kinyarwanda: the admin-saved name first, else the built-in dictionary.
                const kinName = categoryTranslations[category] ?? translateCategory('kin', category);
                return (
                  <li key={category}>
                    <div className={cx('flex items-center gap-3 px-4 sm:px-5 py-3.5 transition-colors', expanded ? 'bg-slate-50/70 dark:bg-slate-800/30' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30')}>
                      <button
                        onClick={() => toggleCategoryExpansion(category)}
                        aria-expanded={expanded}
                        aria-controls={`subcategories-${category}`}
                        className="flex flex-1 min-w-0 items-center gap-3 text-left"
                      >
                        <span className={cx('w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors', expanded ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500')}>
                          {expanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium text-slate-900 dark:text-white truncate">{category}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                            {kinName && kinName !== category ? kinName : <span className="italic">No Kinyarwanda name</span>}
                          </span>
                        </span>
                      </button>
                      <div className="hidden sm:flex items-center gap-2 shrink-0">
                        <Badge tone={productCount ? 'green' : 'neutral'}>{productCount} product{productCount === 1 ? '' : 's'}</Badge>
                        <Badge>{sections.length} section{sections.length === 1 ? '' : 's'} · {itemCount} item{itemCount === 1 ? '' : 's'}</Badge>
                      </div>
                      <div className="flex items-center shrink-0">
                        <button
                          onClick={() => handleEditCategoryClick(category)}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                          aria-label={`Edit ${category}`}
                          title="Rename category"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          onClick={() => handleDeleteCategoryClick(category)}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 transition-colors"
                          aria-label={`Delete ${category}`}
                          title="Delete category"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    {expanded && (
                      <div id={`subcategories-${category}`} className="px-4 sm:px-5 pb-5 pt-1 bg-slate-50/70 dark:bg-slate-800/30 animate-fade-in">
                        <div className="sm:pl-10">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <p className="text-sm text-slate-500 dark:text-slate-400">
                              <span className="sm:hidden">{productCount} products · </span>
                              Sections appear as columns in the shop's category menu.
                            </p>
                            <Button size="sm" icon={Plus} onClick={() => handleAddSubCategorySectionClick(category)}>Add section</Button>
                          </div>
                          {sections.length > 0 ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {sections.map(section => (
                                <div key={section.title} className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4">
                                  <div className="flex items-start justify-between gap-2 mb-2.5">
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{section.title}</p>
                                      {section.titleKin && <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{section.titleKin}</p>}
                                    </div>
                                    <div className="flex shrink-0 -mr-1.5 -mt-1">
                                      <button
                                        onClick={() => handleEditSubCategorySectionClick(category, section)}
                                        className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 transition-colors"
                                        title="Edit section"
                                        aria-label={`Edit section ${section.title}`}
                                      >
                                        <Pencil size={13} />
                                      </button>
                                      <button
                                        onClick={() => handleDeleteSubCategorySectionClick(category, section.title)}
                                        className="w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 transition-colors"
                                        title="Delete section"
                                        aria-label={`Delete section ${section.title}`}
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {section.items.map(subItem => (
                                      <span key={subItem} className="inline-flex items-center rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs text-slate-700 dark:text-slate-300">
                                        {subItem}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40">
                              <EmptyState title="No sections yet" description="Add a section (e.g. “Gaming Gear”) with the sub-categories under it." />
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </PageBody>

      {showAddCategoryModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-5 pr-10">Add category</h3>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Category name (English)</label>
            <input
              type="text"
              placeholder="Category name"
              value={newCategoryName}
              onChange={(e) => { setNewCategoryName(e.target.value); setCategoryNameError(''); }}
              className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors mb-4"
            />
            <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Category name (Kinyarwanda) <span className="font-normal text-slate-400 dark:text-slate-500">- optional</span>
              </label>
              <button
                type="button"
                onClick={handleSuggestNewCategoryName}
                disabled={isSuggestingNewCategory}
                className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:opacity-50 shrink-0"
              >
                {isSuggestingNewCategory ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                Suggest
              </button>
            </div>
            <input
              type="text"
              placeholder="e.g. Ikoranabuhanga"
              value={newCategoryNameKin}
              onChange={(e) => setNewCategoryNameKin(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors mb-4"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2 mb-4">"Suggest" fills this in automatically via machine translation - always double-check it before saving, since it isn't always accurate.</p>
            {categoryNameError && <p className="text-rose-600 text-sm mb-4">{categoryNameError}</p>}
            <div className="flex flex-wrap justify-end gap-2 mt-2 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowAddCategoryModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNewCategory}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50"
              >
                Add category
              </button>
            </div>
            <button
              onClick={() => setShowAddCategoryModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {showEditCategoryModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-5 pr-10">Rename “{editingCategoryOldName}”</h3>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Category name (English)</label>
            <input
              type="text"
              placeholder="New category name"
              value={editingCategoryNewName}
              onChange={(e) => { setEditingCategoryNewName(e.target.value); setEditingCategoryError(''); }}
              className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors mb-4"
            />
            <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                Category name (Kinyarwanda) <span className="font-normal text-slate-400 dark:text-slate-500">- optional</span>
              </label>
              <button
                type="button"
                onClick={handleSuggestEditCategoryName}
                disabled={isSuggestingEditCategory}
                className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:opacity-50 shrink-0"
              >
                {isSuggestingEditCategory ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                Suggest
              </button>
            </div>
            <input
              type="text"
              placeholder="e.g. Ikoranabuhanga"
              value={editingCategoryNewNameKin}
              onChange={(e) => setEditingCategoryNewNameKin(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors mb-4"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2 mb-4">"Suggest" fills this in automatically via machine translation - always double-check it before saving, since it isn't always accurate.</p>
            {editingCategoryError && <p className="text-rose-600 text-sm mb-4">{editingCategoryError}</p>}
            <div className="flex flex-wrap justify-end gap-2 mt-2 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowEditCategoryModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEditedCategory}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50"
              >
                Save changes
              </button>
            </div>
            <button
              onClick={() => setShowEditCategoryModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {showAddSubCategorySectionModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-lg max-h-[92dvh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-5 pr-10">Add section to {currentCategoryForSub}</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Section Title (English)</label>
                <input
                  type="text"
                  value={newSectionTitle}
                  onChange={(e) => { setNewSectionTitle(e.target.value); setNewSectionError(''); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                  placeholder="e.g. Gaming Gear"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Section Title (Kinyarwanda) <span className="font-normal text-slate-400 dark:text-slate-500">- optional</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => suggestSectionTranslations(newSectionTitle, newSectionItems, setNewSectionTitleKin, setNewSectionItemsKin, setIsSuggestingNewSection)}
                    disabled={isSuggestingNewSection}
                    className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:opacity-50 shrink-0"
                  >
                    {isSuggestingNewSection ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                    Suggest title + items
                  </button>
                </div>
                <input
                  type="text"
                  value={newSectionTitleKin}
                  onChange={(e) => setNewSectionTitleKin(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                  placeholder="e.g. Ibikoresho by'Imikino"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Items (English, comma separated)</label>
                <textarea
                  value={newSectionItems}
                  onChange={(e) => { setNewSectionItems(e.target.value); setNewSectionError(''); }}
                  className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm h-24 resize-y text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Items (Kinyarwanda, comma separated) <span className="font-normal text-slate-400 dark:text-slate-500">- optional</span>
                </label>
                <textarea
                  value={newSectionItemsKin}
                  onChange={(e) => setNewSectionItemsKin(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm h-24 resize-y text-slate-900 dark:text-slate-100"
                />
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">"Suggest title + items" above fills this in automatically - always double-check it before saving, since machine translation isn't always accurate. Must stay in the same order as the English items.</p>
              </div>
            </div>
            {newSectionError && <p className="text-rose-600 text-sm mt-4">{newSectionError}</p>}
            <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowAddSubCategorySectionModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNewSubCategorySection}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50"
              >
                Add section
              </button>
            </div>
            <button
              onClick={() => setShowAddSubCategorySectionModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {showEditSubCategorySectionModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-lg max-h-[92dvh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-5 pr-10">Edit section in {editingSubCategoryCategoryName}</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Section Title (English)</label>
                <input
                  type="text"
                  value={editingSubCategorySectionTitle}
                  onChange={(e) => { setEditingSubCategorySectionTitle(e.target.value); setEditingSubCategoryError(''); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
              </div>
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    Section Title (Kinyarwanda) <span className="font-normal text-slate-400 dark:text-slate-500">- optional</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => suggestSectionTranslations(editingSubCategorySectionTitle, editingSubCategorySectionItems, setEditingSubCategorySectionTitleKin, setEditingSubCategorySectionItemsKin, setIsSuggestingEditSection)}
                    disabled={isSuggestingEditSection}
                    className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 disabled:opacity-50 shrink-0"
                  >
                    {isSuggestingEditSection ? <Loader2 size={12} className="animate-spin" /> : <Wand2 size={12} />}
                    Suggest title + items
                  </button>
                </div>
                <input
                  type="text"
                  value={editingSubCategorySectionTitleKin}
                  onChange={(e) => setEditingSubCategorySectionTitleKin(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Items (English, comma separated)</label>
                <textarea
                  value={editingSubCategorySectionItems}
                  onChange={(e) => { setEditingSubCategorySectionItems(e.target.value); setEditingSubCategoryError(''); }}
                  className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm h-24 resize-y text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Items (Kinyarwanda, comma separated) <span className="font-normal text-slate-400 dark:text-slate-500">- optional</span>
                </label>
                <textarea
                  value={editingSubCategorySectionItemsKin}
                  onChange={(e) => setEditingSubCategorySectionItemsKin(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm h-24 resize-y text-slate-900 dark:text-slate-100"
                />
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">"Suggest title + items" above fills this in automatically - always double-check it before saving, since machine translation isn't always accurate. Must stay in the same order as the English items.</p>
              </div>
            </div>
            {editingSubCategoryError && <p className="text-rose-600 text-sm mt-4">{editingSubCategoryError}</p>}
            <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowEditSubCategorySectionModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEditedSubCategorySection}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50"
              >
                Save changes
              </button>
            </div>
            <button
              onClick={() => setShowEditSubCategorySectionModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={showDeleteCategoryConfirm}
        onClose={() => setShowDeleteCategoryConfirm(false)}
        onConfirm={confirmDeleteCategory}
        title="Delete category?"
        message={`Are you sure you want to delete the category '${categoryToDelete}'? This action cannot be undone.`}
        confirmButtonText="Delete category"
      />

      <ConfirmationModal
        isOpen={showDeleteSectionConfirm}
        onClose={() => setShowDeleteSectionConfirm(false)}
        onConfirm={confirmDeleteSubCategorySection}
        title="Delete section?"
        message={`Are you sure you want to delete the section '${sectionToDelete}' from category '${categoryForSectionToDelete}'? This action cannot be undone.`}
        confirmButtonText="Delete section"
      />
    </>
  );
};

export default AdminManageCategories;
