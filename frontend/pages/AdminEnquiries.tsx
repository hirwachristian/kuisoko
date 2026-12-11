import React, { useEffect, useMemo, useState } from 'react';
import { Mail, ChevronLeft, Send, Trash2, CheckCircle2, Search, Inbox, CornerUpLeft } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { apiFetch, ApiError } from '../api';
import { Enquiry } from '../types';
import { getInitials } from '../utils';
import ConfirmationModal from '../components/ConfirmationModal';
import { PageHeader, PageBody, Card, Button, Badge, EmptyState, selectClass, cx } from '../components/admin/ui';

const LIST_POLL_MS = 15000;

type Tab = 'new' | 'replied' | 'all';
const TABS: { value: Tab; label: string }[] = [
  { value: 'new', label: 'Awaiting reply' },
  { value: 'replied', label: 'Replied' },
  { value: 'all', label: 'All' },
];

const fullDate = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** "5m ago", "3h ago", "2d ago", then a short date. */
const timeAgo = (iso: string) => {
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms)) return '';
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short' });
};

const AdminEnquiries: React.FC = () => {
  const { token, showToast } = useAppContext();
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('new');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [toDelete, setToDelete] = useState<Enquiry | null>(null);

  // List, refreshed periodically so new submissions show up without a reload.
  useEffect(() => {
    let cancelled = false;
    const fetchEnquiries = async () => {
      try {
        const { enquiries: fetched } = await apiFetch<{ enquiries: Enquiry[] }>('/enquiries', {}, token);
        if (!cancelled) setEnquiries(fetched);
      } catch (e) {
        console.error('Error fetching enquiries:', e);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchEnquiries();
    const interval = setInterval(fetchEnquiries, LIST_POLL_MS);
    return () => { cancelled = true; clearInterval(interval); };
  }, [token]);

  const counts = useMemo(() => ({
    new: enquiries.filter(e => e.status !== 'replied').length,
    replied: enquiries.filter(e => e.status === 'replied').length,
    all: enquiries.length,
  }), [enquiries]);
  const unreadCount = enquiries.filter(e => e.unread).length;

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enquiries
      .filter(e => tab === 'all' || (tab === 'replied' ? e.status === 'replied' : e.status !== 'replied'))
      .filter(e => !q || [e.name, e.email, e.subject, e.message].some(v => v?.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [enquiries, tab, search]);

  // Opening one marks it read on the backend - reflect that locally right away.
  const handleSelect = async (id: string) => {
    setSelectedId(id);
    setReplyBody('');
    setEnquiries(prev => prev.map(e => (e.id === id ? { ...e, unread: false } : e)));
    try {
      await apiFetch(`/enquiries/${id}`, {}, token);
    } catch (e) {
      console.error('Error marking enquiry as read:', e);
    }
  };

  const selected = enquiries.find(e => e.id === selectedId) || null;

  const handleSendReply = async () => {
    const body = replyBody.trim();
    if (!body || !selectedId || isSending) return;
    setIsSending(true);
    try {
      const { enquiry } = await apiFetch<{ enquiry: Enquiry }>(`/enquiries/${selectedId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ replyBody: body }),
      }, token);
      setEnquiries(prev => prev.map(e => (e.id === selectedId ? enquiry : e)));
      setReplyBody('');
      showToast('Reply sent.', 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not send the reply.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const confirmDelete = async () => {
    const target = toDelete;
    setToDelete(null);
    if (!target) return;
    try {
      await apiFetch(`/enquiries/${target.id}`, { method: 'DELETE' }, token);
      setEnquiries(prev => prev.filter(e => e.id !== target.id));
      if (selectedId === target.id) setSelectedId(null);
      showToast('Enquiry deleted.', 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not delete the enquiry.', 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Enquiries"
        description={counts.new
          ? `${counts.new} awaiting a reply${unreadCount ? ` · ${unreadCount} unread` : ''} · replies are emailed to the sender`
          : 'Messages from the Contact Us form. Replies are emailed straight to the sender.'}
      >
        <div className="-mb-5 flex gap-1 overflow-x-auto no-scrollbar">
          {TABS.map(t => {
            const active = tab === t.value;
            return (
              <button
                key={t.value}
                onClick={() => setTab(t.value)}
                className={cx(
                  'relative flex items-center gap-2 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {t.label}
                <span className={cx(
                  'min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums',
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : t.value === 'new' && counts.new > 0
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                )}>
                  {counts[t.value]}
                </span>
                {active && <span className="absolute left-2 right-2 -bottom-px h-0.5 rounded-full bg-emerald-600" />}
              </button>
            );
          })}
        </div>
      </PageHeader>

      <PageBody>
        <Card className="overflow-hidden flex h-[calc(100vh_-_230px)] min-h-[520px]">
          {/* List - master-detail on narrow screens, side by side from md. */}
          <div className={cx(selectedId ? 'hidden md:flex' : 'flex', 'w-full md:w-80 lg:w-96 flex-col border-r border-slate-100 dark:border-slate-800 shrink-0')}>
            <div className="p-3 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email or subject"
                  className={cx(selectClass, 'w-full pl-9')}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {isLoading ? (
                <div className="p-4 space-y-4" aria-label="Loading enquiries">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="flex gap-3 animate-pulse">
                      <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800" />
                      <div className="flex-1 space-y-2"><div className="h-3 w-32 rounded bg-slate-100 dark:bg-slate-800" /><div className="h-3 w-44 rounded bg-slate-100 dark:bg-slate-800" /></div>
                    </div>
                  ))}
                </div>
              ) : visible.length === 0 ? (
                <EmptyState
                  icon={tab === 'new' && !search ? CheckCircle2 : Inbox}
                  title={search ? 'No matches' : tab === 'new' ? 'All caught up' : enquiries.length === 0 ? 'No enquiries yet' : 'Nothing here'}
                  description={search
                    ? 'Try a different name, email or subject.'
                    : tab === 'new' ? 'Every enquiry has been answered.' : 'Messages sent through the Contact Us form appear here.'}
                  action={!search && tab !== 'all' && enquiries.length > 0 ? <Button size="sm" onClick={() => setTab('all')}>View all enquiries</Button> : undefined}
                />
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visible.map(e => {
                    const active = selectedId === e.id;
                    return (
                      <li key={e.id}>
                        <button
                          onClick={() => handleSelect(e.id)}
                          className={cx(
                            'relative w-full text-left px-4 py-3.5 flex gap-3 transition-colors',
                            active ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          )}
                        >
                          {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-emerald-600" />}
                          <span className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-xs font-semibold shrink-0">
                            {getInitials(e.name)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className={cx('text-sm truncate text-slate-900 dark:text-white', e.unread ? 'font-semibold' : 'font-medium')}>{e.name}</span>
                              <span className="text-xs text-slate-400 shrink-0">{timeAgo(e.createdAt)}</span>
                            </span>
                            <span className={cx('block text-xs truncate mt-0.5', e.unread ? 'text-slate-800 dark:text-slate-200 font-medium' : 'text-slate-600 dark:text-slate-300')}>{e.subject}</span>
                            <span className="flex items-center justify-between gap-2 mt-1">
                              <span className="text-xs text-slate-400 truncate">{e.message}</span>
                              {e.unread
                                ? <span className="shrink-0 w-2 h-2 rounded-full bg-emerald-500" aria-label="Unread" />
                                : e.status === 'replied' && <CornerUpLeft size={13} className="shrink-0 text-slate-400" aria-label="Replied" />}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Detail */}
          <div className={cx(selectedId ? 'flex' : 'hidden md:flex', 'flex-1 flex-col min-w-0')}>
            {!selected ? (
              <div className="flex-1 flex items-center justify-center bg-slate-50/50 dark:bg-slate-950/30">
                <EmptyState icon={Mail} title="Select an enquiry" description="Pick a message on the left to read it and reply by email." />
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <button
                    onClick={() => setSelectedId(null)}
                    className="md:hidden -ml-1 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Back to enquiries"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">{selected.subject}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{fullDate(selected.createdAt)}</p>
                  </div>
                  <Badge tone={selected.status === 'replied' ? 'green' : 'amber'} dot>{selected.status === 'replied' ? 'Replied' : 'Awaiting reply'}</Badge>
                  <button
                    onClick={() => setToDelete(selected)}
                    className="shrink-0 p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors"
                    aria-label="Delete enquiry"
                    title="Delete enquiry"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 bg-slate-50/50 dark:bg-slate-950/30">
                  {/* Original message */}
                  <article className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl">
                    <header className="flex items-center gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                      <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold shrink-0">
                        {getInitials(selected.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{selected.name}</p>
                        <a href={`mailto:${selected.email}`} className="block text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 truncate">{selected.email}</a>
                      </div>
                    </header>
                    <p className="px-4 py-4 text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">{selected.message}</p>
                  </article>

                  {/* Our reply */}
                  {selected.status === 'replied' && selected.replyBody && (
                    <article className="ml-6 sm:ml-12 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900 rounded-xl">
                      <header className="flex items-center gap-1.5 px-4 pt-3 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={14} /> Your reply · emailed {selected.repliedAt ? fullDate(selected.repliedAt) : ''}
                      </header>
                      <p className="px-4 pt-2 pb-4 text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">{selected.replyBody}</p>
                    </article>
                  )}
                </div>

                {selected.status !== 'replied' && (
                  <div className="p-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus-within:ring-2 focus-within:ring-emerald-500/40 focus-within:border-emerald-500 transition-colors">
                      <p className="px-3.5 pt-2.5 text-xs text-slate-400 truncate">To: {selected.name} &lt;{selected.email}&gt;</p>
                      <textarea
                        rows={4}
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder={`Write your reply to ${selected.name.split(' ')[0]}…`}
                        disabled={isSending}
                        className="w-full px-3.5 py-2 bg-transparent outline-none resize-none text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 disabled:opacity-60"
                      />
                      <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
                        <p className="text-[11px] text-slate-400 pl-1 hidden sm:block">Sent by email from the store address</p>
                        <Button variant="primary" icon={Send} onClick={handleSendReply} disabled={isSending || !replyBody.trim()} className="ml-auto">
                          {isSending ? 'Sending…' : 'Send reply'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      </PageBody>

      <ConfirmationModal
        isOpen={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete enquiry?"
        message={`The message from ${toDelete?.name ?? 'this sender'} will be removed for good.`}
        confirmButtonText="Delete"
        confirmButtonClass="bg-rose-600 text-white hover:bg-rose-700"
      />
    </>
  );
};

export default AdminEnquiries;
