import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Edit3,
  GraduationCap,
  Mail,
  Search,
  ShieldCheck,
  ShieldOff,
  Store,
  UserRound,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminUser, Role } from '../../lib/types';
import { formatDate, relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  PageSkeleton,
  SearchField,
  Tabs,
  cn,
  useDebouncedValue,
} from '../../components/ui';

const ROLES: { value: Role; label: string; icon: typeof Users; description: string }[] = [
  { value: 'student', label: 'Students', icon: GraduationCap, description: 'Campus buyers' },
  { value: 'merchant', label: 'Merchants', icon: Store, description: 'Shop operators' },
  { value: 'admin', label: 'Admins', icon: ShieldCheck, description: 'Campus staff' },
];

export function AdminUsers() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<Role>('student');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 250);
  const [renaming, setRenaming] = useState<AdminUser | null>(null);
  const [name, setName] = useState('');

  const query = useQuery({
    queryKey: ['admin-users', role, debounced],
    queryFn: () => api.get<{ users: AdminUser[] }>(`/admin/users?role=${role}${debounced ? `&search=${encodeURIComponent(debounced)}` : ''}`),
  });

  const updateUser = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) => api.patch(`/admin/users/${id}`, payload),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.payload.status === 'suspended'
          ? 'Account suspended'
          : variables.payload.status === 'active'
            ? 'Account reactivated'
            : 'Account updated',
        typeof variables.payload.status === 'string' ? 'The user has been notified.' : undefined,
      );
      setRenaming(null);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['admin-merchants'] });
      queryClient.invalidateQueries({ queryKey: ['admin-shops'] });
    },
    onError: (error) => toast.error('Could not update user', errorMessage(error)),
  });

  const users = query.data?.users ?? [];
  const active = users.filter((user) => user.status === 'active').length;
  const suspended = users.filter((user) => user.status !== 'active').length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="People & access"
        title="Users"
        description="Search every campus account, audit activity and suspend access without deleting order history."
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          tabs={ROLES.map((entry) => ({ value: entry.value, label: entry.label }))}
          value={role}
          onChange={(value) => {
            setRole(value as Role);
            setSearch('');
          }}
        />
        <SearchField value={search} onChange={setSearch} placeholder={`Search ${role}s by name or email…`} className="lg:w-80" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {ROLES.map((entry) => (
          <button
            key={entry.value}
            type="button"
            onClick={() => setRole(entry.value)}
            className={cn(
              'flex items-center gap-3 rounded-2xl border p-4 text-left transition',
              role === entry.value ? 'border-brand-300 bg-brand-50/60 shadow-card' : 'border-slate-200 bg-white hover:border-slate-300',
            )}
          >
            <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', role === entry.value ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500')}>
              <entry.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[13px] font-bold text-navy-900">{entry.label}</p>
              <p className="text-[10.5px] text-slate-500">{entry.description}</p>
            </div>
          </button>
        ))}
      </div>

      {query.isLoading ? <PageSkeleton /> : null}
      {query.error ? <Alert tone="red" title="Could not load users">{errorMessage(query.error)}</Alert> : null}

      {!query.isLoading && !query.error ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
            <Badge tone="slate">{users.length} result{users.length === 1 ? '' : 's'}</Badge>
            <Badge tone="green" dot>{active} active</Badge>
            {suspended ? <Badge tone="red" dot>{suspended} suspended</Badge> : null}
            {debounced ? <span>matching “{debounced}”</span> : null}
          </div>

          {users.length ? (
            <Card className="overflow-hidden">
              <div className="hidden grid-cols-[1.5fr_1fr_0.7fr_0.8fr_auto] gap-3 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-[10px] font-bold uppercase tracking-wide text-slate-400 lg:grid">
                <span>Account</span>
                <span>Contact</span>
                <span>Status</span>
                <span>Activity</span>
                <span className="text-right">Actions</span>
              </div>
              <div className="divide-y divide-slate-50">
                {users.map((user) => {
                  const suspendedUser = user.status !== 'active';
                  return (
                    <div key={user.id} className="grid gap-2 px-4 py-3 lg:grid-cols-[1.5fr_1fr_0.7fr_0.8fr_auto] lg:items-center lg:gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white', role === 'student' ? 'bg-brand-500' : role === 'merchant' ? 'bg-violet-500' : 'bg-navy-800')}>
                          {user.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-bold text-navy-900">{user.name}</p>
                          <p className="truncate text-[10.5px] text-slate-400">Joined {formatDate(user.createdAt)} · {relativeTime(user.createdAt)}</p>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="flex items-center gap-1.5 truncate text-[11px] text-slate-600">
                          <Mail className="h-3 w-3 shrink-0 text-slate-400" /> {user.email}
                        </p>
                        {user.phone ? <p className="mt-0.5 text-[10px] text-slate-400">{user.phone}</p> : null}
                      </div>
                      <div>
                        <Badge tone={suspendedUser ? 'red' : 'green'} dot>{suspendedUser ? 'Suspended' : 'Active'}</Badge>
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {role === 'student' ? (
                          <>
                            <p>{user.orderCount} order{user.orderCount === 1 ? '' : 's'}</p>
                            <p className="text-slate-400">{user.complaintCount} report{user.complaintCount === 1 ? '' : 's'}</p>
                          </>
                        ) : (
                          <p className="capitalize">{user.role}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 lg:justify-end">
                        <Button
                          size="sm"
                          variant="ghost"
                          leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                          onClick={() => {
                            setRenaming(user);
                            setName(user.name);
                          }}
                        >
                          Rename
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className={suspendedUser ? 'text-emerald-600 hover:bg-emerald-50' : 'text-rose-600 hover:bg-rose-50'}
                          leftIcon={suspendedUser ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
                          loading={updateUser.isPending && updateUser.variables?.id === user.id}
                          onClick={() => {
                            if (suspendedUser) {
                              updateUser.mutate({ id: user.id, payload: { status: 'active' } });
                            } else if (window.confirm(`Suspend ${user.name}? They will be signed out of new activity and, for merchants, their shop will close.`)) {
                              updateUser.mutate({ id: user.id, payload: { status: 'suspended' } });
                            }
                          }}
                        >
                          {suspendedUser ? 'Reactivate' : 'Suspend'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : (
            <Card>
              <EmptyState
                icon={search ? Search : role === 'student' ? Users : role === 'merchant' ? Store : ShieldCheck}
                title={search ? 'No accounts match your search' : `No ${role}s yet`}
                description={
                  search
                    ? 'Try a different name or email address.'
                    : role === 'merchant'
                      ? 'Create a merchant from the Merchants page — they get a linked shop automatically.'
                      : 'Accounts appear here as soon as they register on campus.'
                }
                action={search ? <Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button> : undefined}
              />
            </Card>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-[10.5px] leading-relaxed text-slate-500">
            <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
            Suspending an account pauses access immediately but preserves its order, complaint and payment history. Suspending a merchant also closes their linked shop.
          </div>
        </>
      ) : null}

      <Modal
        open={Boolean(renaming)}
        onClose={() => setRenaming(null)}
        title="Rename account"
        description={renaming ? `${renaming.email} · ${renaming.role}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
            <Button
              loading={updateUser.isPending}
              disabled={name.trim().length < 2}
              onClick={() => {
                if (renaming) updateUser.mutate({ id: renaming.id, payload: { name: name.trim() } });
              }}
            >
              Save name
            </Button>
          </>
        }
      >
        <Input label="Display name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        <p className="mt-2 text-[10.5px] leading-relaxed text-slate-400">This name appears on orders, notifications and merchant dashboards.</p>
      </Modal>
    </div>
  );
}
