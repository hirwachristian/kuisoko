import React, { useEffect, useRef, useState } from 'react';
import { Send, MessageCircle, ChevronLeft, Paperclip, Loader2, Search, Inbox, CheckCircle2 } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { apiFetch, ApiError } from '../api';
import { ChatMessage, ChatConversation } from '../types';
import ChatAttachment from '../components/ChatAttachment';
import { getInitials } from '../utils';
import { PageHeader, PageBody, Card, EmptyState, SegmentedControl, selectClass, cx } from '../components/admin/ui';

const LIST_POLL_MS = 15000;
const THREAD_POLL_MS = 5000;

const formatTime = (dateString: string) => {
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

const clockTime = (dateString: string) => {
  const d = new Date(dateString);
  return isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
};

const dayLabel = (dateString: string) => {
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const Avatar: React.FC<{ name: string; image: string | null }> = ({ name, image }) =>
  image ? (
    <img src={image} alt="" className="w-10 h-10 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700" />
  ) : (
    <span className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center text-xs font-semibold shrink-0">
      {getInitials(name)}
    </span>
  );

const AdminMessages: React.FC = () => {
  const { token, showToast } = useAppContext();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Conversation list, refreshed periodically so new customer threads show up without a reload.
  useEffect(() => {
    let cancelled = false;
    const fetchConversations = async () => {
      try {
        const { conversations: fetched } = await apiFetch<{ conversations: ChatConversation[] }>('/chat/conversations', {}, token);
        if (!cancelled) setConversations(fetched);
      } catch (e) {
        console.error('Error fetching conversations:', e);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    fetchConversations();
    const interval = setInterval(fetchConversations, LIST_POLL_MS);
    return () => { cancelled = true; clearInterval(interval); };
  }, [token]);

  // Selected thread, refreshed while open - the GET marks the customer's messages as read by admin.
  useEffect(() => {
    if (!selectedUserId) return;
    let cancelled = false;
    const fetchMessages = async () => {
      try {
        const { messages: fetched } = await apiFetch<{ messages: ChatMessage[] }>(`/chat/messages/${selectedUserId}`, {}, token);
        if (!cancelled) {
          setMessages(fetched);
          setConversations(prev => prev.map(c => c.userId === selectedUserId ? { ...c, unreadCount: 0 } : c));
        }
      } catch (e) {
        console.error('Error fetching conversation:', e);
      }
    };
    fetchMessages();
    const interval = setInterval(fetchMessages, THREAD_POLL_MS);
    return () => { cancelled = true; clearInterval(interval); };
  }, [selectedUserId, token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const body = input.trim();
    if (!body || !selectedUserId || isSending) return;
    setIsSending(true);
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    try {
      const { message } = await apiFetch<{ message: ChatMessage }>(`/chat/messages/${selectedUserId}`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      }, token);
      setMessages(prev => [...prev, message]);
      setConversations(prev => prev.map(c => c.userId === selectedUserId
        ? { ...c, lastMessageBody: body, lastMessageAt: message.createdAt, lastMessageSenderRole: 'admin' }
        : c));
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not send the reply.', 'error');
      setInput(body);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedUserId || isUploading || isSending) return;

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { url } = await apiFetch<{ url: string; originalName: string }>('/uploads', {
        method: 'POST',
        body: formData,
      }, token);
      const { message } = await apiFetch<{ message: ChatMessage }>(`/chat/messages/${selectedUserId}`, {
        method: 'POST',
        body: JSON.stringify({ attachmentUrl: url, attachmentType: file.type, attachmentName: file.name }),
      }, token);
      setMessages(prev => [...prev, message]);
      setConversations(prev => prev.map(c => c.userId === selectedUserId
        ? { ...c, lastMessageBody: null, lastMessageAttachmentUrl: url, lastMessageAttachmentType: file.type, lastMessageAt: message.createdAt, lastMessageSenderRole: 'admin' }
        : c));
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not send the attachment.', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  const selectedConversation = conversations.find(c => c.userId === selectedUserId) || null;
  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const q = search.trim().toLowerCase();
  const visibleConversations = conversations
    .filter(c => !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q))
    .filter(c => !unreadOnly || c.unreadCount > 0);

  // Messages grouped under a day divider ("Today", "Yesterday", "9 Dec 2026").
  const groupedMessages: { day: string; items: ChatMessage[] }[] = [];
  messages.forEach(m => {
    const day = dayLabel(m.createdAt);
    const last = groupedMessages[groupedMessages.length - 1];
    if (last && last.day === day) last.items.push(m);
    else groupedMessages.push({ day, items: [m] });
  });

  return (
    <>
      <PageHeader
        title="Messages"
        description={totalUnread
          ? `${totalUnread} unread message${totalUnread === 1 ? '' : 's'} across ${conversations.filter(c => c.unreadCount > 0).length} conversation${conversations.filter(c => c.unreadCount > 0).length === 1 ? '' : 's'}`
          : `Live chat with customers · ${conversations.length} conversation${conversations.length === 1 ? '' : 's'}`}
      />

      <PageBody>
        <Card className="overflow-hidden flex h-[calc(100dvh_-_190px)] min-h-[520px]">
          {/* Conversation list - on narrow screens the list and the thread take turns (master-detail). */}
          <div className={cx(selectedUserId ? 'hidden md:flex' : 'flex', 'w-full md:w-80 flex-col border-r border-slate-100 dark:border-slate-800 shrink-0')}>
            <div className="p-3 border-b border-slate-100 dark:border-slate-800 flex flex-col gap-2">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customers"
                  className={cx(selectClass, 'w-full pl-9')}
                />
              </div>
              <div className="self-start"><SegmentedControl
                size="sm"
                value={unreadOnly ? 'unread' : 'all'}
                onChange={(v) => setUnreadOnly(v === 'unread')}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'unread', label: <>Unread{totalUnread ? <span className="ml-1 tabular-nums text-emerald-600 dark:text-emerald-400">{totalUnread}</span> : null}</> },
                ]}
              /></div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {isLoading ? (
                <div className="p-4 space-y-4" aria-label="Loading conversations">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex gap-3 animate-pulse">
                      <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800" />
                      <div className="flex-1 space-y-2"><div className="h-3 w-28 rounded bg-slate-100 dark:bg-slate-800" /><div className="h-3 w-40 rounded bg-slate-100 dark:bg-slate-800" /></div>
                    </div>
                  ))}
                </div>
              ) : visibleConversations.length === 0 ? (
                <EmptyState
                  icon={unreadOnly ? CheckCircle2 : Inbox}
                  title={conversations.length === 0 ? 'No conversations yet' : unreadOnly ? 'All caught up' : 'No matches'}
                  description={conversations.length === 0
                    ? 'When a customer opens the chat on the shop, the conversation appears here.'
                    : unreadOnly ? 'Every customer message has been read.' : 'Try a different name or email.'}
                />
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleConversations.map(c => {
                    const active = selectedUserId === c.userId;
                    const unread = c.unreadCount > 0;
                    return (
                      <li key={c.userId}>
                        <button
                          onClick={() => setSelectedUserId(c.userId)}
                          className={cx(
                            'relative w-full text-left px-4 py-3.5 flex gap-3 transition-colors',
                            active ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          )}
                        >
                          {active && <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-emerald-600" />}
                          <Avatar name={c.name} image={c.profileImage} />
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center justify-between gap-2">
                              <span className={cx('text-sm truncate text-slate-900 dark:text-white', unread ? 'font-semibold' : 'font-medium')}>{c.name}</span>
                              <span className={cx('text-xs shrink-0', unread ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400')}>{formatTime(c.lastMessageAt)}</span>
                            </span>
                            <span className="flex items-center justify-between gap-2 mt-0.5">
                              <span className={cx('text-xs truncate', unread ? 'text-slate-700 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400')}>
                                {c.lastMessageSenderRole === 'admin' && <span className="text-slate-400">You: </span>}
                                {c.lastMessageBody || (c.lastMessageAttachmentUrl ? (c.lastMessageAttachmentType?.startsWith('image/') ? 'Photo' : 'Attachment') : '')}
                              </span>
                              {unread && (
                                <span className="shrink-0 min-w-[20px] h-5 px-1.5 bg-emerald-600 text-white text-[11px] font-semibold flex items-center justify-center rounded-full tabular-nums">
                                  {c.unreadCount > 9 ? '9+' : c.unreadCount}
                                </span>
                              )}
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

          {/* Thread */}
          <div className={cx(selectedUserId ? 'flex' : 'hidden md:flex', 'flex-1 flex-col min-w-0')}>
            {!selectedConversation ? (
              <div className="flex-1 flex items-center justify-center bg-slate-50/50 dark:bg-slate-950/30">
                <EmptyState icon={MessageCircle} title="Select a conversation" description="Pick a customer on the left to read and reply." />
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3 px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                  <button
                    onClick={() => setSelectedUserId(null)}
                    className="md:hidden -ml-1 p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Back to conversations"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <Avatar name={selectedConversation.name} image={selectedConversation.profileImage} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">{selectedConversation.name}</p>
                    <a href={`mailto:${selectedConversation.email}`} className="block text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 truncate">
                      {selectedConversation.email}
                    </a>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 bg-slate-50/70 dark:bg-slate-950/40">
                  {groupedMessages.map(group => (
                    <div key={group.day} className="space-y-1.5">
                      <div className="flex justify-center mb-3">
                        <span className="px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {group.day}
                        </span>
                      </div>
                      {group.items.map((msg, i) => {
                        const mine = msg.senderRole === 'admin';
                        const nextSame = group.items[i + 1]?.senderRole === msg.senderRole;
                        return (
                          <div key={msg.id} className={cx('flex', mine ? 'justify-end' : 'justify-start', nextSame ? '' : 'mb-3', i === group.items.length - 1 && 'mb-0')}>
                            <div className={cx(
                              'max-w-[80%] sm:max-w-[65%] rounded-2xl px-3.5 py-2 text-sm shadow-[0_1px_1px_rgba(15,23,42,0.04)]',
                              mine
                                ? cx('bg-emerald-600 text-white', !nextSame && 'rounded-br-md')
                                : cx('bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700', !nextSame && 'rounded-bl-md')
                            )}>
                              {msg.attachmentUrl && (
                                <ChatAttachment url={msg.attachmentUrl} type={msg.attachmentType} name={msg.attachmentName} />
                              )}
                              {msg.body && <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.body}</p>}
                              <p className={cx('text-[10px] mt-0.5 text-right tabular-nums', mine ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500')}>
                                {clockTime(msg.createdAt)}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  <div ref={messagesEndRef} />
                </div>

                <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
                  <div className="flex items-end gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-1.5 focus-within:ring-2 focus-within:ring-emerald-500/40 focus-within:border-emerald-500 transition-colors">
                    <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileSelected} />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading || isSending}
                      className="shrink-0 w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
                      aria-label="Attach a file"
                      title="Attach a photo or file"
                    >
                      {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Paperclip size={18} />}
                    </button>
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={input}
                      onChange={(e) => {
                        setInput(e.target.value);
                        e.target.style.height = 'auto';
                        e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                      }}
                      onKeyDown={handleKeyDown}
                      placeholder={`Reply to ${selectedConversation.name.split(' ')[0]}…`}
                      disabled={isSending}
                      className="flex-1 min-w-0 py-2 bg-transparent outline-none resize-none text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 disabled:opacity-60 max-h-[140px]"
                    />
                    <button
                      onClick={handleSend}
                      disabled={isSending || !input.trim()}
                      className="shrink-0 h-9 px-3 flex items-center gap-1.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 transition-colors disabled:opacity-40"
                      aria-label="Send reply"
                    >
                      <Send size={16} /> <span className="hidden sm:inline">Send</span>
                    </button>
                  </div>
                  <p className="hidden sm:block mt-1.5 text-[11px] text-slate-400">Enter to send · Shift + Enter for a new line</p>
                </div>
              </>
            )}
          </div>
        </Card>
      </PageBody>
    </>
  );
};

export default AdminMessages;
