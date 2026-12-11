import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getPageNumbers } from '../utils';

interface AdminPaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  totalItems: number;
  itemsPerPage: number;
  itemLabel: string; // e.g. "orders", "users", "products"
}

/** Shared pagination bar for admin list pages (Orders/Users/Products) - a "Showing X-Y of Z"
 * label plus Previous/Next and a truncated page-number row, all in one consistent, mobile-sized
 * component instead of each page re-implementing (and subtly re-diverging on) its own version. */
const AdminPagination: React.FC<AdminPaginationProps> = ({ currentPage, totalPages, onPageChange, totalItems, itemsPerPage, itemLabel }) => {
  if (totalItems === 0) return null;
  const startItem = Math.min(totalItems, (currentPage - 1) * itemsPerPage + 1);
  const endItem = Math.min(totalItems, currentPage * itemsPerPage);
  const pages = getPageNumbers(currentPage, totalPages);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 py-3.5 border-t border-slate-100 dark:border-slate-800">
      <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 order-2 sm:order-1">
        Showing <span className="font-medium text-slate-700 dark:text-slate-200">{startItem}–{endItem}</span> of{' '}
        <span className="font-medium text-slate-700 dark:text-slate-200">{totalItems}</span> {itemLabel}
      </span>
      <div className="flex items-center gap-1 order-1 sm:order-2 flex-wrap justify-center">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
        </button>
        {pages.map((p, i) =>
          p === 'ellipsis' ? (
            <span key={`ellipsis-${i}`} className="w-8 h-8 flex items-center justify-center text-sm text-slate-400 dark:text-slate-600">
              &hellip;
            </span>
          ) : (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              aria-current={currentPage === p ? 'page' : undefined}
              className={`min-w-[32px] h-8 px-2 flex items-center justify-center rounded-lg text-sm font-medium tabular-nums transition-colors ${
                currentPage === p
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {p}
            </button>
          )
        )}
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          aria-label="Next page"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
};

export default AdminPagination;
