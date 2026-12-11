import React, { useState, useMemo } from 'react';
import { Search, X, Eye, Trash2, ShoppingBag, Download, Send, CheckCircle2, MapPin, Phone, Mail, User as UserIcon, Truck, CreditCard } from 'lucide-react';
import { formatDate } from '../utils';
import { useAppContext } from '../context/AppContext';
import { Order } from '../types';
import ConfirmationModal from '../components/ConfirmationModal';
import AdminPagination from '../components/AdminPagination';
import KuISOKOLogoSVG from '../components/KuISOKOLogoSVG';
import { apiFetch, ApiError } from '../api';
import {
  PageHeader, PageBody, Card, Button, OrderStatusBadge, PaymentStatusBadge, EmptyState, ORDER_STATUS_HEX,
  selectClass, th, td, theadRow, tbodyClass, trHover, cx,
} from '../components/admin/ui';

const ORDERS_PER_PAGE = 10;

const STATUS_SELECT_TONE: Record<string, string> = {
  Pending: 'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:ring-amber-900',
  Processing: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:ring-blue-900',
  Shipped: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-950 dark:text-violet-300 dark:ring-violet-900',
  Delivered: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:ring-emerald-900',
  Cancelled: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950 dark:text-rose-300 dark:ring-rose-900',
  Returned: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
};

/** Compact date for table rows: "9 Sep 2026", with the time on a second line. */
const rowDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { day: '', time: '' };
  return {
    day: d.toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric' }),
    time: d.toLocaleTimeString('en-GB', { timeZone: 'Africa/Kigali', hour: '2-digit', minute: '2-digit' }),
  };
};

const AdminManageOrders: React.FC = () => {
  const context = useAppContext();
  const { orders, updateOrder, deleteOrder, confirmOrderPayment, assignRider, getFormattedPrice, user, token, markOrderAsRead, allUsers } = context;
  const riders = allUsers.filter(u => u.role === 'rider');
  const showToast = context.showToast;
  const [isSendingInvoice, setIsSendingInvoice] = useState(false);
  const [isConfirmingPayment, setIsConfirmingPayment] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'All' | Order['status']>('All');
  const [sortBy, setSortBy] = useState<'date' | 'total'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc'); // Default to newest first
  const [currentPage, setCurrentPage] = useState(1);

  const [showOrderDetailsModal, setShowOrderDetailsModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [showDeleteOrderConfirm, setShowDeleteOrderConfirm] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);

  const availableStatuses: ('All' | Order['status'])[] = ['All', 'Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Returned'];

  // Orders matching the search only - status counts on the tabs are computed from this, so each
  // tab shows how many results it would give for the current search.
  const searchedOrders = useMemo(() => {
    const all = orders || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(order =>
      (order.orderNumber || order.id).toLowerCase().includes(q) ||
      (order.customerName || '').toLowerCase().includes(q) ||
      (order.deliveryAddress?.phoneNumber || '').toLowerCase().includes(q) ||
      (order.deliveryAddress?.email || '').toLowerCase().includes(q) ||
      order.items.some(item => item.name.toLowerCase().includes(q))
    );
  }, [orders, searchQuery]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { All: searchedOrders.length };
    for (const o of searchedOrders) counts[o.status] = (counts[o.status] ?? 0) + 1;
    return counts;
  }, [searchedOrders]);

  const filteredAndSortedOrders = useMemo(() => {
    const currentOrders = filterStatus === 'All' ? [...searchedOrders] : searchedOrders.filter(order => order.status === filterStatus);
    currentOrders.sort((a, b) => {
      const comparison = sortBy === 'date' ? new Date(a.date).getTime() - new Date(b.date).getTime() : a.total - b.total;
      return sortDirection === 'asc' ? comparison : -comparison;
    });
    return currentOrders;
  }, [searchedOrders, filterStatus, sortBy, sortDirection]);

  const totalPages = Math.ceil(filteredAndSortedOrders.length / ORDERS_PER_PAGE);
  const paginatedOrders = filteredAndSortedOrders.slice((currentPage - 1) * ORDERS_PER_PAGE, currentPage * ORDERS_PER_PAGE);

  const handleViewDetails = (order: Order) => {
    setSelectedOrder(order);
    setShowOrderDetailsModal(true);
    if (order.unread) {
      markOrderAsRead(order.id);
    }
    if (order.status === 'Pending') {
      updateOrder({ ...order, status: 'Processing' });
    }
  };

  const handleStatusChange = (orderId: string, newStatus: Order['status']) => {
    const orderToUpdate = orders.find(o => o.id === orderId);
    if (orderToUpdate) {
      updateOrder({ ...orderToUpdate, status: newStatus });
    }
  };

  const handleDeleteOrderClick = (order: Order) => {
    setOrderToDelete(order);
    setShowDeleteOrderConfirm(true);
  };

  const confirmDeleteOrder = async () => {
    if (orderToDelete) {
      const success = await deleteOrder(orderToDelete.id);
      if (success) {
        setShowDeleteOrderConfirm(false);
        setOrderToDelete(null);
      }
    }
  };

  const pendingCount = (orders || []).filter(o => o.status === 'Pending').length;
  const unpaidOpen = (orders || []).filter(o => o.paymentStatus !== 'paid' && o.status !== 'Cancelled' && o.status !== 'Returned').length;

  return (
    <>
      <PageHeader
        title="Orders"
        description={`${orders.length} orders · ${pendingCount} waiting to be processed · ${unpaidOpen} open orders unpaid`}
      >
        {/* Status tabs with live counts */}
        <div className="-mb-5 flex gap-1 overflow-x-auto no-scrollbar">
          {availableStatuses.map(status => {
            const active = filterStatus === status;
            const count = statusCounts[status] ?? 0;
            return (
              <button
                key={status}
                onClick={() => { setFilterStatus(status); setCurrentPage(1); }}
                className={cx(
                  'relative flex items-center gap-2 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {status !== 'All' && <span className="w-2 h-2 rounded-full" style={{ background: ORDER_STATUS_HEX[status] }} />}
                {status === 'All' ? 'All orders' : status}
                <span className={cx(
                  'min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums',
                  active ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                )}>
                  {count}
                </span>
                {active && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-emerald-600" />}
              </button>
            );
          })}
        </div>
      </PageHeader>

      <PageBody>
        <Card className="overflow-hidden">
          {/* Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-slate-100 dark:border-slate-800">
            <div className="relative w-full sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search order #, customer, phone or product"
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
            <select
              value={`${sortBy}-${sortDirection}`}
              onChange={(e) => {
                const [key, direction] = e.target.value.split('-');
                setSortBy(key as 'date' | 'total');
                setSortDirection(direction as 'asc' | 'desc');
                setCurrentPage(1);
              }}
              className={selectClass}
              aria-label="Sort orders"
            >
              <option value="date-desc">Newest first</option>
              <option value="date-asc">Oldest first</option>
              <option value="total-desc">Total: high to low</option>
              <option value="total-asc">Total: low to high</option>
            </select>
          </div>

          {/* Phones: one card per order instead of a wide table */}
          <ul className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedOrders.length === 0 && (
              <li>
                <EmptyState
                  icon={ShoppingBag}
                  title={searchQuery || filterStatus !== 'All' ? 'No orders match' : 'No orders yet'}
                  description={searchQuery || filterStatus !== 'All' ? 'Try a different search or status.' : 'Orders will appear here as soon as customers check out.'}
                />
              </li>
            )}
            {paginatedOrders.map(order => {
              const isNew = order.unread || order.status === 'Pending';
              const { day, time } = rowDate(order.date);
              return (
                <li key={order.id} className={cx('p-4 flex flex-col gap-3', isNew && 'bg-emerald-50/40 dark:bg-emerald-950/20')}>
                  <div className="flex items-start justify-between gap-3">
                    <button onClick={() => handleViewDetails(order)} className="text-left min-w-0">
                      <span className="flex items-center gap-2">
                        {isNew && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-label="New" />}
                        <span className="font-semibold text-slate-900 dark:text-white">#{order.orderNumber || order.id.slice(0, 8)}</span>
                      </span>
                      <span className="block text-xs text-slate-500 dark:text-slate-400">{day} · {time}</span>
                    </button>
                    <div className="text-right shrink-0">
                      <p className="font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">{getFormattedPrice(order.total)}</p>
                      <div className="mt-1"><PaymentStatusBadge status={order.paymentStatus} /></div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <p className="min-w-0 truncate text-slate-700 dark:text-slate-300">
                      {order.customerName}
                      <span className="text-slate-400"> · {order.items.length} item{order.items.length === 1 ? '' : 's'}</span>
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" icon={Eye} onClick={() => handleViewDetails(order)}>View</Button>
                      <button
                        onClick={() => handleDeleteOrderClick(order)}
                        className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Delete order #${order.orderNumber || order.id}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={order.status}
                      onChange={(e) => handleStatusChange(order.id, e.target.value as Order['status'])}
                      className={cx('w-full h-9 rounded-lg pl-3 pr-7 text-sm font-medium ring-1 ring-inset border-0 outline-none', STATUS_SELECT_TONE[order.status])}
                      aria-label={`Status for order ${order.orderNumber || order.id}`}
                    >
                      {availableStatuses.filter(s => s !== 'All').map(statusOption => (
                        <option key={statusOption} value={statusOption}>{statusOption}</option>
                      ))}
                    </select>
                    <select
                      value={order.riderId || ''}
                      onChange={(e) => assignRider(order.id, e.target.value || null)}
                      className={cx(selectClass, 'w-full')}
                      aria-label={`Rider for order ${order.orderNumber || order.id}`}
                    >
                      <option value="">No rider</option>
                      {riders.map(rider => <option key={rider.id} value={rider.id}>{rider.name}</option>)}
                    </select>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="hidden md:block overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className={theadRow}>
                  <th className={th}>Order</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Payment</th>
                  <th className={cx(th, 'text-right')}>Total</th>
                  <th className={th}>Status</th>
                  <th className={cx(th, 'hidden lg:table-cell')}>Rider</th>
                  <th className={cx(th, 'text-right')}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className={tbodyClass}>
                {paginatedOrders.length > 0 ? paginatedOrders.map(order => {
                  const isNew = order.unread || order.status === 'Pending';
                  const { day, time } = rowDate(order.date);
                  return (
                    <tr key={order.id} className={cx(trHover, isNew && 'bg-emerald-50/40 dark:bg-emerald-950/20')}>
                      <td className={cx(td, 'whitespace-nowrap')}>
                        <div className="flex items-center gap-2">
                          {isNew && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="New - not yet checked" aria-label="New" />}
                          <button onClick={() => handleViewDetails(order)} className="font-semibold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400">
                            #{order.orderNumber || order.id.slice(0, 8)}
                          </button>
                        </div>
                        <p className={cx('text-xs text-slate-500 dark:text-slate-400', isNew && 'pl-4')}>{day} · {time}</p>
                      </td>
                      <td className={cx(td, 'max-w-[220px]')}>
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{order.customerName}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {order.items.length} item{order.items.length === 1 ? '' : 's'}
                          {order.deliveryAddress?.cityTown ? ` · ${order.deliveryAddress.cityTown}` : ''}
                        </p>
                      </td>
                      <td className={td}>
                        <PaymentStatusBadge status={order.paymentStatus} />
                        {order.paymentMethod && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate max-w-[140px]">{order.paymentMethod}</p>}
                      </td>
                      <td className={cx(td, 'text-right font-semibold text-slate-900 dark:text-white whitespace-nowrap tabular-nums')}>{getFormattedPrice(order.total)}</td>
                      <td className={td}>
                        <select
                          value={order.status}
                          onChange={(e) => handleStatusChange(order.id, e.target.value as Order['status'])}
                          className={cx('h-7 rounded-full pl-2.5 pr-7 text-xs font-medium ring-1 ring-inset border-0 outline-none cursor-pointer focus:ring-2 focus:ring-emerald-500', STATUS_SELECT_TONE[order.status])}
                          aria-label={`Status for order ${order.orderNumber || order.id}`}
                        >
                          {availableStatuses.filter(s => s !== 'All').map(statusOption => (
                            <option key={statusOption} value={statusOption}>{statusOption}</option>
                          ))}
                        </select>
                      </td>
                      <td className={cx(td, 'hidden lg:table-cell')}>
                        <select
                          value={order.riderId || ''}
                          onChange={(e) => assignRider(order.id, e.target.value || null)}
                          className={cx(selectClass, 'h-8 text-xs max-w-[150px]', !order.riderId && 'text-slate-400 dark:text-slate-500')}
                          aria-label={`Rider for order ${order.orderNumber || order.id}`}
                        >
                          <option value="">Unassigned</option>
                          {riders.map(rider => (
                            <option key={rider.id} value={rider.id}>{rider.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className={cx(td, 'text-right whitespace-nowrap')}>
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" variant="secondary" icon={Eye} onClick={() => handleViewDetails(order)}>
                            <span className="hidden sm:inline">View</span>
                          </Button>
                          <button
                            onClick={() => handleDeleteOrderClick(order)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-600 transition-colors"
                            aria-label={`Delete order #${order.orderNumber || order.id}`}
                            title="Delete order"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }) : (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={ShoppingBag}
                        title={searchQuery || filterStatus !== 'All' ? 'No orders match' : 'No orders yet'}
                        description={searchQuery || filterStatus !== 'All' ? 'Try a different search or status.' : 'Orders will appear here as soon as customers check out.'}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <AdminPagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            totalItems={filteredAndSortedOrders.length}
            itemsPerPage={ORDERS_PER_PAGE}
            itemLabel="orders"
          />
        </Card>
      </PageBody>

      {showOrderDetailsModal && selectedOrder && (
        <div
          id="print-modal"
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in"
          onClick={(e) => { if (e.target === e.currentTarget) setShowOrderDetailsModal(false); }}
        >
          <div id="invoice-content" className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 dark:border-slate-800 relative overflow-hidden">
            <div id="pdf-wrapper" className="absolute top-0 left-0 w-full opacity-0 pointer-events-none">
              <div id="invoice-content-for-pdf" className="w-[800px] p-8 text-black bg-white">
              <div className="invoice" style={{ maxWidth: '760px', margin: '0 auto', background: '#ffffff', padding: '64px 56px 48px', color: '#1a1a1a', fontFamily: 'sans-serif', position: 'relative' }}>
                <div style={{ marginBottom: '36px' }}>
                  <KuISOKOLogoSVG className="h-10 w-auto block" />
                </div>
                <div className="top" style={{ marginBottom: '28px' }}>
                  <div className="date-block" style={{ fontSize: '15px' }}>
                    <div>{formatDate(selectedOrder.date)}</div>
                    <div className="inv-no"><strong>Invoice No. {selectedOrder.orderNumber || selectedOrder.id}</strong></div>
                  </div>
                </div>
                <hr style={{ borderTop: '1px solid #1a1a1a', border: 'none' }} />

                <div className="bill-to">
                  <h2 style={{ fontSize: '22px', fontWeight: '800', margin: '0 0 18px' }}>BILL TO:</h2>
                  <p style={{ fontSize: '17px', margin: '0 0 4px' }}>{selectedOrder.customerName}</p>
                  {selectedOrder.deliveryAddress?.phoneNumber && <p className="phone" style={{ fontSize: '17px', margin: '0 0 4px' }}>{selectedOrder.deliveryAddress.phoneNumber}</p>}
                  {selectedOrder.deliveryAddress && (
                    <p style={{ fontSize: '17px', margin: '0 0 4px' }}>{selectedOrder.deliveryAddress.streetAddress}, {selectedOrder.deliveryAddress.cityTown}</p>
                  )}
                </div>

                <table className="items" style={{ width: '100%', borderCollapse: 'collapse', marginTop: '44px' }}>
                  <thead>
                    <tr>
                      <th colSpan={2} style={{ textAlign: 'left', borderBottom: '2px solid #1a1a1a', paddingBottom: '14px', fontSize: '21px' }}>DESCRIPTION</th>
                      <th style={{ textAlign: 'left', borderBottom: '2px solid #1a1a1a', paddingBottom: '14px', fontSize: '21px' }}>PRICE</th>
                      <th style={{ textAlign: 'right', borderBottom: '2px solid #1a1a1a', paddingBottom: '14px', fontSize: '21px' }}>SUBTOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedOrder.items.map(item => (
                      <tr key={item.id}>
                        <td className="qty" style={{ width: '40px', padding: '12px 0', fontSize: '16px', borderBottom: '1px solid #eee' }}>{item.quantity}x</td>
                        <td style={{ padding: '12px 0', fontSize: '16px', borderBottom: '1px solid #eee' }}>{item.name} {item.selectedSize && `(${item.selectedSize})`} {item.selectedColor && `(${item.selectedColor})`}</td>
                        <td style={{ padding: '12px 0', fontSize: '16px', borderBottom: '1px solid #eee' }}>{getFormattedPrice(item.price)}</td>
                        <td style={{ textAlign: 'right', padding: '12px 0', fontSize: '16px', borderBottom: '1px solid #eee' }}>{getFormattedPrice(item.price * item.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <table className="totals-table" style={{ width: '100%', borderCollapse: 'collapse', marginTop: '44px' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', borderBottom: '2px solid #1a1a1a', paddingBottom: '14px', fontSize: '21px' }}>SUBTOTAL</th>
                      <th style={{ textAlign: 'left', borderBottom: '2px solid #1a1a1a', paddingBottom: '14px', fontSize: '21px' }}>DELIVERY FEE</th>
                      <th style={{ textAlign: 'right', borderBottom: '2px solid #1a1a1a', paddingBottom: '14px', fontSize: '21px' }}>TOTAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ paddingTop: '14px', fontSize: '17px' }}>{getFormattedPrice(selectedOrder.subtotal ?? selectedOrder.total)}</td>
                      <td style={{ paddingTop: '14px', fontSize: '17px' }}>{getFormattedPrice(selectedOrder.shippingFee ?? 0)}</td>
                      <td style={{ textAlign: 'right', fontWeight: '800', fontSize: '18px', paddingTop: '14px' }}>{getFormattedPrice(selectedOrder.total)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Company stamp sits beside the "Issued by" block, not on top of it - a flex
                    row rather than an absolute-positioned guess, so it can never end up
                    overlapping (and obscuring) any of that text no matter how tall the items
                    table above pushed this block down. */}
                <div style={{ marginTop: '40px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '24px' }}>
                  <div style={{ fontSize: '14px', color: '#666' }}>
                    <p><strong>Issued by:</strong> {user?.name || 'Admin'}</p>
                    <p><strong>Email:</strong> {user?.email || 'admin@example.com'}</p>
                    <p><strong>Date Issued:</strong> {new Date().toLocaleDateString()} {new Date().toLocaleTimeString()}</p>
                  </div>
                  <img
                    src="/branding/stamp.png?v=2"
                    alt=""
                    style={{
                      width: '120px',
                      height: 'auto',
                      opacity: 0.9,
                      transform: 'rotate(-14deg)',
                      flexShrink: 0,
                      pointerEvents: 'none',
                    }}
                  />
                </div>
                <div style={{ marginTop: '56px', paddingTop: '32px', borderTop: '2px solid #0B5D3B', textAlign: 'center' }}>
                  <p style={{ fontSize: '26px', fontWeight: '900', margin: '0 0 6px', color: '#0B5D3B', letterSpacing: '0.02em' }}>
                    Thank you for choosing KuISOKO!
                  </p>
                  <p style={{ fontSize: '14px', margin: 0, color: '#888' }}>
                    We're grateful for your trust. See you again soon.
                  </p>
                </div>
              </div>
            </div>
            </div>

            {/* Header */}
            <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Order #{selectedOrder.orderNumber || selectedOrder.id}</h3>
                  <OrderStatusBadge status={selectedOrder.status} />
                  <PaymentStatusBadge status={selectedOrder.paymentStatus} />
                </div>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">Placed {formatDate(selectedOrder.date)}</p>
              </div>
              <button
                onClick={() => setShowOrderDetailsModal(false)}
                className="shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 flex flex-col gap-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Customer</p>
                  <div className="flex flex-col gap-1.5 text-sm text-slate-700 dark:text-slate-300">
                    <p className="flex items-center gap-2 font-medium text-slate-900 dark:text-white"><UserIcon size={14} className="text-slate-400" />{selectedOrder.customerName}</p>
                    {selectedOrder.deliveryAddress?.phoneNumber && (
                      <a href={`tel:${selectedOrder.deliveryAddress.phoneNumber}`} className="flex items-center gap-2 hover:text-emerald-700"><Phone size={14} className="text-slate-400" />{selectedOrder.deliveryAddress.phoneNumber}</a>
                    )}
                    {selectedOrder.deliveryAddress?.email && (
                      <a href={`mailto:${selectedOrder.deliveryAddress.email}`} className="flex items-center gap-2 hover:text-emerald-700 min-w-0"><Mail size={14} className="text-slate-400 shrink-0" /><span className="truncate">{selectedOrder.deliveryAddress.email}</span></a>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Delivery address</p>
                  {selectedOrder.deliveryAddress ? (
                    <div className="flex gap-2 text-sm text-slate-700 dark:text-slate-300">
                      <MapPin size={14} className="text-slate-400 mt-0.5 shrink-0" />
                      <div>
                        <p>{selectedOrder.deliveryAddress.streetAddress}{selectedOrder.deliveryAddress.houseBuildingNumber ? `, ${selectedOrder.deliveryAddress.houseBuildingNumber}` : ''}</p>
                        <p>{selectedOrder.deliveryAddress.cityTown}, {selectedOrder.deliveryAddress.district}</p>
                        <p>{selectedOrder.deliveryAddress.country}</p>
                        {selectedOrder.deliveryAddress.additionalInfo && (
                          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 italic">“{selectedOrder.deliveryAddress.additionalInfo}”</p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500">Not provided</p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Payment</p>
                  <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <CreditCard size={14} className="text-slate-400" />
                    {selectedOrder.paymentMethod || 'Not specified'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">Rider</p>
                  <p className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <Truck size={14} className="text-slate-400" />
                    {selectedOrder.riderId ? <span className="font-medium text-slate-900 dark:text-white">{selectedOrder.riderName || 'Assigned'}</span> : <span className="text-slate-500">Not assigned</span>}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white mb-2">Items ({selectedOrder.items.length})</p>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  {selectedOrder.items.map(item => (
                    <li key={item.id} className="flex items-center gap-3 p-3">
                      <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800 border border-slate-100 dark:border-slate-700 flex-shrink-0">
                        {(item.selectedImage || item.images?.[0]) && <img src={item.selectedImage || item.images[0]} alt="" className="w-full h-full object-contain p-1" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white line-clamp-2">{item.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {[item.selectedSize && `Size ${item.selectedSize}`, item.selectedColor, `Qty ${item.quantity}`, `${getFormattedPrice(item.price)} each`].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">{getFormattedPrice(item.price * item.quantity)}</p>
                    </li>
                  ))}
                </ul>
              </div>

              <dl className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-4 flex flex-col gap-2 text-sm">
                <div className="flex justify-between text-slate-600 dark:text-slate-300"><dt>Subtotal</dt><dd className="tabular-nums">{getFormattedPrice(selectedOrder.subtotal ?? selectedOrder.total)}</dd></div>
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <dt>Delivery{selectedOrder.shippingZone ? ` · ${selectedOrder.shippingZone}` : ''}</dt>
                  <dd className="tabular-nums">{getFormattedPrice(selectedOrder.shippingFee ?? 0)}</dd>
                </div>
                {!!selectedOrder.discountAmount && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <dt>Discount{selectedOrder.couponCode ? ` · ${selectedOrder.couponCode}` : ''}</dt>
                    <dd className="tabular-nums">−{getFormattedPrice(selectedOrder.discountAmount)}</dd>
                  </div>
                )}
                <div className="flex justify-between pt-2 mt-1 border-t border-slate-200 dark:border-slate-700 text-base font-semibold text-slate-900 dark:text-white">
                  <dt>Total</dt><dd className="tabular-nums">{getFormattedPrice(selectedOrder.total)}</dd>
                </div>
              </dl>
            </div>

            {/* Footer actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 px-5 sm:px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 no-print">
              <Button variant="ghost" onClick={() => setShowOrderDetailsModal(false)} className="mr-auto">Close</Button>
              <Button
                variant="secondary"
                icon={Download}
                onClick={() => {
                  const element = document.getElementById('invoice-content-for-pdf');
                  if (!element) return;
                  import('html2pdf.js').then((html2pdf) => {
                    const opt = {
                      margin: 0.5,
                      filename: `Invoice-${selectedOrder.orderNumber || selectedOrder.id}.pdf`,
                      image: { type: 'jpeg' as const, quality: 0.98 },
                      html2canvas: { scale: 2 },
                      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' as const }
                    };
                    html2pdf.default().set(opt).from(element as HTMLElement).save();
                  });
                }}
              >
                Invoice
              </Button>
              <Button
                variant="secondary"
                icon={Send}
                disabled={isSendingInvoice}
                onClick={async () => {
                  const email = selectedOrder.deliveryAddress?.email;
                  if (!email) {
                    showToast('This order has no email address on file.', 'error');
                    return;
                  }
                  const element = document.getElementById('invoice-content-for-pdf');
                  if (!element) return;
                  setIsSendingInvoice(true);
                  try {
                    const html2pdf = await import('html2pdf.js');
                    const opt = {
                      margin: 0.5,
                      filename: `Invoice-${selectedOrder.orderNumber || selectedOrder.id}.pdf`,
                      image: { type: 'jpeg' as const, quality: 0.98 },
                      html2canvas: { scale: 2 },
                      jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' as const }
                    };
                    const dataUri: string = await html2pdf.default().set(opt).from(element as HTMLElement).outputPdf('datauristring');
                    const pdfBase64 = dataUri.split(',')[1];
                    await apiFetch(`/orders/${selectedOrder.id}/send-invoice`, {
                      method: 'POST',
                      body: JSON.stringify({ pdfBase64 }),
                    }, token);
                    showToast(`Invoice sent to ${email}.`, 'success');
                  } catch (e) {
                    showToast(e instanceof ApiError ? e.message : 'Could not send the invoice email.', 'error');
                  } finally {
                    setIsSendingInvoice(false);
                  }
                }}
              >
                {isSendingInvoice ? 'Sending…' : 'Email invoice'}
              </Button>
              {selectedOrder.paymentStatus !== 'paid' && (
                <Button
                  variant="primary"
                  icon={CheckCircle2}
                  disabled={isConfirmingPayment}
                  onClick={async () => {
                    setIsConfirmingPayment(true);
                    const success = await confirmOrderPayment(selectedOrder.id);
                    setIsConfirmingPayment(false);
                    if (success) {
                      setSelectedOrder(prev => prev ? { ...prev, paymentStatus: 'paid' } : prev);
                    }
                  }}
                >
                  {isConfirmingPayment ? 'Confirming…' : 'Confirm payment'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={showDeleteOrderConfirm}
        onClose={() => setShowDeleteOrderConfirm(false)}
        onConfirm={confirmDeleteOrder}
        title="Delete order?"
        message={`Are you sure you want to delete order #${orderToDelete?.orderNumber || orderToDelete?.id}? This action cannot be undone.`}
        confirmButtonText="Delete order"
        confirmButtonClass="bg-rose-600 text-white hover:bg-rose-700"
      />
    </>
  );
};

export default AdminManageOrders;
