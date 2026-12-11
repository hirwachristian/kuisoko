
import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Pencil, Trash2, X, Eye, EyeOff, Search, Users } from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import { User } from '../types';
import { apiFetch, ApiError } from '../api';
import { getInitials } from '../utils';
import ConfirmationModal from '../components/ConfirmationModal';
import AdminPagination from '../components/AdminPagination';
import {
  PageHeader, PageBody, Card, Button, Badge, EmptyState, SegmentedControl, Tone,
  selectClass, th, td, theadRow, tbodyClass, trHover, cx,
} from '../components/admin/ui';

const USERS_PER_PAGE = 10;

type RoleTab = 'all' | User['role'];
const ROLE_TABS: { value: RoleTab; label: string }[] = [
  { value: 'all', label: 'All users' },
  { value: 'user', label: 'Customers' },
  { value: 'rider', label: 'Riders' },
  { value: 'admin', label: 'Admins' },
];

const ROLE_META: Record<User['role'], { label: string; tone: Tone }> = {
  user: { label: 'Customer', tone: 'neutral' },
  rider: { label: 'Rider', tone: 'amber' },
  admin: { label: 'Admin', tone: 'green' },
};

const RoleBadge: React.FC<{ role: User['role'] }> = ({ role }) => (
  <Badge tone={ROLE_META[role]?.tone ?? 'neutral'}>{ROLE_META[role]?.label ?? role}</Badge>
);

const UserAvatar: React.FC<{ user: User }> = ({ user }) =>
  user.profileImage ? (
    <img src={user.profileImage} alt="" className="w-9 h-9 rounded-full object-cover shrink-0 ring-1 ring-slate-200 dark:ring-slate-700" />
  ) : (
    <span className="w-9 h-9 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 ring-1 ring-emerald-100 dark:ring-emerald-900 flex items-center justify-center text-xs font-semibold shrink-0">
      {getInitials(user.name)}
    </span>
  );

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** "12 Mar 2026" plus a relative hint for recent sign-ups. */
const joinedLabel = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days < 1) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString('en-GB', { timeZone: 'Africa/Kigali', day: 'numeric', month: 'short', year: 'numeric' });
};

/** On/off switch for whether the account may sign in. Admins can't switch themselves off. */
const ActiveSwitch: React.FC<{ user: User; isSelf: boolean; onToggle: (u: User) => void }> = ({ user, isSelf, onToggle }) => {
  const on = user.isActive !== false;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={isSelf}
      onClick={() => onToggle(user)}
      title={isSelf ? 'You cannot deactivate your own account.' : on ? 'Deactivate: this user will no longer be able to sign in' : 'Reactivate this user'}
      className="inline-flex items-center gap-2 disabled:cursor-not-allowed group"
    >
      <span className={cx(
        'relative w-8 h-[18px] rounded-full transition-colors',
        on ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600',
        isSelf && 'opacity-60'
      )}>
        <span className={cx('absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-all', on ? 'left-[16px]' : 'left-[2px]')} />
      </span>
      <span className={cx('text-xs font-medium', on ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400')}>{on ? 'Active' : 'Deactivated'}</span>
    </button>
  );
};

const AdminManageUsers: React.FC = () => {
  const context = useAppContext();
  const { token, user: loggedInUser } = context;
  const showToast = context.showToast;

  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { users: fetched } = await apiFetch<{ users: User[] }>('/users', {}, token);
        if (cancelled) return;
        setAllUsers(fetched);

        // Mark any unread registrations as read now that the admin is viewing them
        const unread = fetched.filter(u => u.unread);
        unread.forEach(u => {
          apiFetch(`/users/${u.id}/read`, { method: 'PATCH' }, token).catch(() => {});
        });
        if (unread.length > 0) {
          const unreadIds = new Set(unread.map(u => u.id));
          setAllUsers(prev => prev.map(u => unreadIds.has(u.id) ? { ...u, unread: false } : u));
        }
      } catch (e) {
        showToast(e instanceof ApiError ? e.message : 'Could not load users.', 'error');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleTab>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [currentPage, setCurrentPage] = useState(1);

  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'admin' | 'rider'>('user');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);
  const [addUserFormErrors, setAddUserFormErrors] = useState<Record<string, string>>({});

  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUserName, setEditingUserName] = useState('');
  const [editingUserEmail, setEditingUserEmail] = useState('');
  const [editingUserPhoneNumber, setEditingUserPhoneNumber] = useState('');
  const [editingUserAddress, setEditingUserAddress] = useState('');
  const [editingUserRole, setEditingUserRole] = useState<'user' | 'admin' | 'rider'>('user');
  const [editUserFormErrors, setEditUserFormErrors] = useState<Record<string, string>>({});

  const [showDeleteUserConfirm, setShowDeleteUserConfirm] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);

  const roleCounts = useMemo(() => {
    const counts = { all: allUsers.length, user: 0, rider: 0, admin: 0 };
    allUsers.forEach(u => { counts[u.role] += 1; });
    return counts;
  }, [allUsers]);
  const inactiveCount = useMemo(() => allUsers.filter(u => u.isActive === false).length, [allUsers]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allUsers.filter(u => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && u.isActive === false) return false;
      if (statusFilter === 'inactive' && u.isActive !== false) return false;
      if (!q) return true;
      return [u.name, u.email, u.username, u.phoneNumber, u.role].some(v => v?.toLowerCase().includes(q));
    });
    const time = (u: User) => (u.registrationDate ? new Date(u.registrationDate).getTime() : 0) || 0;
    if (sortBy === 'name') return list.sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === 'oldest') return list.sort((a, b) => time(a) - time(b));
    return list.sort((a, b) => time(b) - time(a));
  }, [allUsers, searchQuery, roleFilter, statusFilter, sortBy]);

  const totalPages = Math.ceil(filteredUsers.length / USERS_PER_PAGE);
  const paginatedUsers = filteredUsers.slice(
    (currentPage - 1) * USERS_PER_PAGE,
    currentPage * USERS_PER_PAGE
  );

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  const handleAddUserClick = () => {
    setNewUserName('');
    setNewUserEmail('');
    setNewUserRole('user');
    setNewUserPassword('');
    setShowNewUserPassword(false);
    setAddUserFormErrors({});
    setShowAddUserModal(true);
  };

  const validateAddUserForm = () => {
    const errors: Record<string, string> = {};
    if (!newUserName.trim()) errors.name = 'Full name is required.';
    if (!newUserEmail.trim()) errors.email = 'Email is required.';
    else if (!/\S+@\S+\.\S+/.test(newUserEmail)) errors.email = 'Invalid email format.';
    else if (allUsers.some(u => u.email.toLowerCase() === newUserEmail.toLowerCase())) errors.email = 'Email already exists.';
    if (!newUserPassword) errors.password = 'Password is required.';
    else if (newUserPassword.length < 6) errors.password = 'Password must be at least 6 characters.';

    setAddUserFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveNewUser = async () => {
    if (!validateAddUserForm()) {
      showToast('Please correct the form errors first.', 'error');
      return;
    }

    try {
      const { user: created } = await apiFetch<{ user: User }>('/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newUserName.trim(),
          email: newUserEmail.trim(),
          role: newUserRole,
          password: newUserPassword,
        }),
      }, token);
      setAllUsers(prev => [...prev, created]);
      showToast(`User "${created.name}" added.`, 'success');
      setShowAddUserModal(false);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not add user.', 'error');
    }
  };

  const handleEditUserClick = (user: User) => {
    setEditingUserId(user.id);
    setEditingUserName(user.name);
    setEditingUserEmail(user.email);
    setEditingUserPhoneNumber(user.phoneNumber || '');
    setEditingUserAddress(user.address || '');
    setEditingUserRole(user.role);
    setEditUserFormErrors({});
    setShowEditUserModal(true);
  };

  const validateEditUserForm = () => {
    const errors: Record<string, string> = {};
    if (!editingUserName.trim()) errors.name = 'Full name is required.';
    if (!editingUserEmail.trim()) errors.email = 'Email is required.';
    else if (!/\S+@\S+\.\S+/.test(editingUserEmail)) errors.email = 'Invalid email format.';
    else if (allUsers.some(u => u.email.toLowerCase() === editingUserEmail.toLowerCase() && u.id !== editingUserId)) errors.email = 'Email already exists.';

    setEditUserFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveEditedUser = async () => {
    if (!validateEditUserForm()) {
      showToast('Please correct the form errors first.', 'error');
      return;
    }

    if (!editingUserId) {
      showToast('No user selected for editing.', 'error');
      return;
    }

    try {
      const { user: updated } = await apiFetch<{ user: User }>(`/users/${editingUserId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editingUserName.trim(),
          email: editingUserEmail.trim(),
          phoneNumber: editingUserPhoneNumber.trim(),
          address: editingUserAddress.trim(),
          role: editingUserRole,
        }),
      }, token);
      setAllUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
      showToast(`User "${updated.name}" updated.`, 'success');
      setShowEditUserModal(false);
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not update user.', 'error');
    }
  };

  const handleDeleteUserClick = (user: User) => {
    // Prevent admin from deleting their own account
    if (loggedInUser && loggedInUser.id === user.id) {
      showToast('You cannot delete your own account.', 'error');
      return;
    }
    setUserToDelete(user);
    setShowDeleteUserConfirm(true);
  };

  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    try {
      await apiFetch(`/users/${userToDelete.id}`, { method: 'DELETE' }, token);
      setAllUsers(prev => prev.filter(u => u.id !== userToDelete.id));
      showToast(`User "${userToDelete.name}" deleted.`, 'success');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not delete user.', 'error');
    } finally {
      setShowDeleteUserConfirm(false);
      setUserToDelete(null);
    }
  };

  const handleToggleActive = async (targetUser: User) => {
    if (loggedInUser && loggedInUser.id === targetUser.id) {
      showToast('You cannot deactivate your own account.', 'error');
      return;
    }
    const nextIsActive = targetUser.isActive === false;
    try {
      const { user: updated } = await apiFetch<{ user: User }>(`/users/${targetUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: nextIsActive }),
      }, token);
      setAllUsers(prev => prev.map(u => (u.id === updated.id ? updated : u)));
      showToast(`User "${updated.name}" ${nextIsActive ? 'activated' : 'deactivated'}.`, nextIsActive ? 'success' : 'info');
    } catch (e) {
      showToast(e instanceof ApiError ? e.message : 'Could not update user status.', 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="Users"
        description={[
          plural(roleCounts.all, 'account'), plural(roleCounts.user, 'customer'), plural(roleCounts.rider, 'rider'), plural(roleCounts.admin, 'admin'),
          ...(inactiveCount ? [`${inactiveCount} deactivated`] : []),
        ].join(' · ')}
        actions={<Button variant="primary" icon={Plus} onClick={handleAddUserClick}>Add user</Button>}
      >
        {/* Role tabs with live counts */}
        <div className="-mb-5 flex gap-1 overflow-x-auto no-scrollbar">
          {ROLE_TABS.map(tab => {
            const active = roleFilter === tab.value;
            return (
              <button
                key={tab.value}
                onClick={() => { setRoleFilter(tab.value); setCurrentPage(1); }}
                className={cx(
                  'relative flex items-center gap-2 px-3 pb-3 pt-1 text-sm font-medium whitespace-nowrap transition-colors',
                  active ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                )}
              >
                {tab.label}
                <span className={cx(
                  'min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center tabular-nums',
                  active ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                )}>
                  {roleCounts[tab.value]}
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
                placeholder="Search name, email, phone or username"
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
            <div className="flex flex-wrap items-center gap-2">
              <SegmentedControl
                size="sm"
                value={statusFilter}
                onChange={(v) => { setStatusFilter(v); setCurrentPage(1); }}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Active' },
                  { value: 'inactive', label: 'Deactivated' },
                ]}
              />
              <select
                value={sortBy}
                onChange={(e) => { setSortBy(e.target.value as typeof sortBy); setCurrentPage(1); }}
                className={cx(selectClass, 'flex-1 sm:flex-none')}
                aria-label="Sort users"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="name">Name A–Z</option>
              </select>
            </div>
          </div>

          {isLoading ? (
            <div className="p-4 space-y-3" aria-label="Loading users">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 animate-pulse">
                  <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-slate-800" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-40 rounded bg-slate-100 dark:bg-slate-800" />
                    <div className="h-3 w-24 rounded bg-slate-100 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : paginatedUsers.length === 0 ? (
            <EmptyState
              icon={Users}
              title={searchQuery || roleFilter !== 'all' || statusFilter !== 'all' ? 'No users match these filters' : 'No users yet'}
              description={searchQuery || roleFilter !== 'all' || statusFilter !== 'all' ? 'Try another search or clear the filters.' : 'Accounts appear here as customers sign up.'}
              action={(searchQuery || roleFilter !== 'all' || statusFilter !== 'all') ? (
                <Button size="sm" onClick={() => { setSearchQuery(''); setRoleFilter('all'); setStatusFilter('all'); setCurrentPage(1); }}>Clear filters</Button>
              ) : undefined}
            />
          ) : (
            <>
              {/* Phones: one card per user */}
              <ul className="lg:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedUsers.map(user => {
                  const isSelf = loggedInUser?.id === user.id;
                  return (
                    <li key={user.id} className="p-4 flex flex-col gap-3">
                      <div className="flex items-start gap-3">
                        <UserAvatar user={user} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{user.name}</p>
                            {isSelf && <Badge tone="sky">You</Badge>}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
                          {user.phoneNumber && <p className="text-xs text-slate-500 dark:text-slate-400">{user.phoneNumber}</p>}
                        </div>
                        <RoleBadge role={user.role} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <ActiveSwitch user={user} isSelf={isSelf} onToggle={handleToggleActive} />
                          <span className="text-xs text-slate-400">Joined {joinedLabel(user.registrationDate)}</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button size="sm" icon={Pencil} onClick={() => handleEditUserClick(user)}>Edit</Button>
                          {!isSelf && (
                            <button onClick={() => handleDeleteUserClick(user)} className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40" aria-label={`Delete ${user.name}`}>
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="hidden lg:block overflow-x-auto">
                <table className="min-w-full">
                  <thead>
                    <tr className={theadRow}>
                      <th className={th}>User</th>
                      <th className={th}>Contact</th>
                      <th className={th}>Role</th>
                      <th className={th}>Joined</th>
                      <th className={th}>Status</th>
                      <th className={cx(th, 'text-right')}><span className="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody className={tbodyClass}>
                    {paginatedUsers.map(user => {
                      const isSelf = loggedInUser?.id === user.id;
                      return (
                        <tr key={user.id} className={cx(trHover, user.isActive === false && 'opacity-60')}>
                          <td className={td}>
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar user={user} />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="font-medium text-slate-900 dark:text-white truncate max-w-[150px]" title={user.name}>{user.name}</p>
                                  {isSelf && <Badge tone="sky">You</Badge>}
                                </div>
                                <p className="text-xs text-slate-400 truncate max-w-[150px]">@{user.username}</p>
                              </div>
                            </div>
                          </td>
                          <td className={td}>
                            <a href={`mailto:${user.email}`} className="block truncate max-w-[190px] hover:text-emerald-700 dark:hover:text-emerald-400" title={user.email}>{user.email}</a>
                            <p className="text-xs text-slate-400 truncate max-w-[190px]" title={user.address || undefined}>
                              {[user.phoneNumber, user.address].filter(Boolean).join(' · ') || 'No phone or address'}
                            </p>
                          </td>
                          <td className={td}><RoleBadge role={user.role} /></td>
                          <td className={cx(td, 'whitespace-nowrap')}>{joinedLabel(user.registrationDate)}</td>
                          <td className={td}><ActiveSwitch user={user} isSelf={isSelf} onToggle={handleToggleActive} /></td>
                          <td className={cx(td, 'text-right')}>
                            <div className="flex items-center justify-end gap-1">
                              <Button size="sm" icon={Pencil} onClick={() => handleEditUserClick(user)}>Edit</Button>
                              {isSelf ? (
                                <span className="p-2 text-slate-300 dark:text-slate-700 cursor-not-allowed" title="You cannot delete your own account.">
                                  <Trash2 size={16} />
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleDeleteUserClick(user)}
                                  className="p-2 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors"
                                  aria-label={`Delete ${user.name}`}
                                  title={`Delete ${user.name}`}
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <AdminPagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={handlePageChange}
            totalItems={filteredUsers.length}
            itemsPerPage={USERS_PER_PAGE}
            itemLabel="users"
          />
        </Card>
      </PageBody>

      {showAddUserModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-5 pr-10">Add user</h3>
            <p className="-mt-4 mb-5 text-sm text-slate-500 dark:text-slate-400">Create an account for a customer, rider or another admin. Share the password with them so they can sign in.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
              <div className="col-span-full">
                <label htmlFor="newUserName" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Full name</label>
                <input
                  id="newUserName"
                  type="text"
                  placeholder="Enter user's full name"
                  value={newUserName}
                  onChange={(e) => { setNewUserName(e.target.value); setAddUserFormErrors(prev => ({ ...prev, name: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {addUserFormErrors.name && <p className="text-rose-600 text-xs mt-1">{addUserFormErrors.name}</p>}
              </div>

              <div>
                <label htmlFor="newUserEmail" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Email address</label>
                <input
                  id="newUserEmail"
                  type="email"
                  placeholder="example@kuisoko.com"
                  value={newUserEmail}
                  onChange={(e) => { setNewUserEmail(e.target.value); setAddUserFormErrors(prev => ({ ...prev, email: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {addUserFormErrors.email && <p className="text-rose-600 text-xs mt-1">{addUserFormErrors.email}</p>}
              </div>

              <div>
                <label htmlFor="newUserRole" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Role</label>
                <select
                  id="newUserRole"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as 'user' | 'admin' | 'rider')}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                >
                  <option value="user">Customer</option>
                  <option value="admin">Admin</option>
                  <option value="rider">Rider</option>
                </select>
              </div>

              <div className="col-span-full">
                <label htmlFor="newUserPassword" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    id="newUserPassword"
                    type={showNewUserPassword ? 'text' : 'password'}
                    placeholder="Enter a password for the user"
                    value={newUserPassword}
                    onChange={(e) => { setNewUserPassword(e.target.value); setAddUserFormErrors(prev => ({ ...prev, password: '' })); }}
                    className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewUserPassword(prev => !prev)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                    aria-label={showNewUserPassword ? 'Hide password' : 'Show password'}
                  >
                    {showNewUserPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {addUserFormErrors.password && <p className="text-rose-600 text-xs mt-1">{addUserFormErrors.password}</p>}
              </div>

            </div>

            <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowAddUserModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveNewUser}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50"
              >
                Add user
              </button>
            </div>
            <button
              onClick={() => setShowAddUserModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {showEditUserModal && editingUserId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4 z-50 animate-fade-in">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200 dark:border-slate-800 relative">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white mb-5 pr-10">Edit user</h3>
            <p className="-mt-4 mb-5 text-sm text-slate-500 dark:text-slate-400 truncate">{editingUserEmail}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-4">
              <div className="col-span-full">
                <label htmlFor="editUserName" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Full name</label>
                <input
                  id="editUserName"
                  type="text"
                  placeholder="Enter user's full name"
                  value={editingUserName}
                  onChange={(e) => { setEditingUserName(e.target.value); setEditUserFormErrors(prev => ({ ...prev, name: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {editUserFormErrors.name && <p className="text-rose-600 text-xs mt-1">{editUserFormErrors.name}</p>}
              </div>

              <div>
                <label htmlFor="editUserEmail" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Email address</label>
                <input
                  id="editUserEmail"
                  type="email"
                  placeholder="example@kuisoko.com"
                  value={editingUserEmail}
                  onChange={(e) => { setEditingUserEmail(e.target.value); setEditUserFormErrors(prev => ({ ...prev, email: '' })); }}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
                {editUserFormErrors.email && <p className="text-rose-600 text-xs mt-1">{editUserFormErrors.email}</p>}
              </div>

              <div>
                <label htmlFor="editUserPhoneNumber" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Phone number</label>
                <input
                  id="editUserPhoneNumber"
                  type="tel"
                  placeholder="e.g. 0783655163"
                  value={editingUserPhoneNumber}
                  onChange={(e) => setEditingUserPhoneNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="editUserRole" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Role</label>
                <select
                  id="editUserRole"
                  value={editingUserRole}
                  onChange={(e) => setEditingUserRole(e.target.value as 'user' | 'admin' | 'rider')}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                >
                  <option value="user">Customer</option>
                  <option value="admin">Admin</option>
                  <option value="rider">Rider</option>
                </select>
              </div>

              <div className="col-span-full">
                <label htmlFor="editUserAddress" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">Address</label>
                <input
                  id="editUserAddress"
                  type="text"
                  placeholder="Enter user's address"
                  value={editingUserAddress}
                  onChange={(e) => setEditingUserAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 text-sm text-slate-900 dark:text-slate-100 disabled:bg-slate-50 disabled:text-slate-400 dark:disabled:bg-slate-900 transition-colors"
                />
              </div>

            </div>

            <div className="flex flex-wrap justify-end gap-2 mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                onClick={() => setShowEditUserModal(false)}
                className="h-9 px-4 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEditedUser}
                className="h-9 px-4 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm shadow-emerald-600/20 transition-colors disabled:opacity-50"
              >
                Save changes
              </button>
            </div>
            <button
              onClick={() => setShowEditUserModal(false)}
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={showDeleteUserConfirm}
        onClose={() => setShowDeleteUserConfirm(false)}
        onConfirm={confirmDeleteUser}
        title="Delete user?"
        message={`Are you sure you want to delete the user "${userToDelete?.name}"? This action cannot be undone.`}
        confirmButtonText="Delete user"
        confirmButtonClass="bg-rose-600 text-white hover:bg-rose-700"
      />
    </>
  );
};

export default AdminManageUsers;
