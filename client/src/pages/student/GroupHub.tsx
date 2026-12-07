import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Compass, Copy, Plus, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { ShopIcon } from '../../components/ShopIcon';
import { useToast } from '../../context/ToastContext';
import { Alert, Button, Card, EmptyState, Input, PageHeader, PageSkeleton, SectionHeader } from '../../components/ui';

interface MyGroup {
  id: string;
  code: string;
  status: string;
  shop: { name: string; slug: string; icon: string } | null;
  itemCount: number;
  createdAt: string;
}

export function GroupHub() {
  const [code, setCode] = useState('');
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const groupsQuery = useQuery({
    queryKey: ['my-groups'],
    queryFn: () => api.get<{ groups: MyGroup[] }>('/groups/mine'),
  });

  const join = useMutation({
    mutationFn: (inviteCode: string) => api.post<{ group: { code: string } }>('/groups/join', { code: inviteCode }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['my-groups'] });
      queryClient.invalidateQueries({ queryKey: ['group', data.group.code] });
      toast.success('Joined group order', 'Add your items to the shared cart.');
      navigate(`/app/group/${data.group.code}`);
    },
    onError: (error) => toast.error('Could not join group', errorMessage(error)),
  });

  const groups = groupsQuery.data?.groups ?? [];

  if (groupsQuery.isLoading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Order together"
        title="Group orders"
        description="Start a shared cart with friends, add your own items, then let the host place one combined pickup order."
        actions={
          <Link to="/app/explore">
            <Button leftIcon={<Plus className="h-4 w-4" />}>Start from a canteen</Button>
          </Link>
        }
      />

      {groupsQuery.error ? <Alert tone="red" title="Could not load your groups">{errorMessage(groupsQuery.error)}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <SectionHeader title="Your open groups" description="Shared carts you are part of right now." />
          {groups.length ? (
            <div className="space-y-3">
              {groups.map((group) => (
                <Link
                  key={group.id}
                  to={`/app/group/${group.code}`}
                  className="group card flex items-center gap-3.5 p-4 transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lift"
                >
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-violet-100 bg-violet-50 text-violet-700">
                    <ShopIcon name={group.shop?.icon} type="canteen" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13.5px] font-bold text-navy-900">{group.shop?.name || 'Group order'}</p>
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide text-slate-600">
                        {group.code}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {group.shop?.name ? `Shared with ${group.itemCount} item${group.itemCount === 1 ? '' : 's'} · ` : ''}
                      opened {relativeTime(group.createdAt)}
                    </p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:text-violet-600" />
                </Link>
              ))}
            </div>
          ) : (
            <Card>
              <EmptyState
                icon={Users}
                title="No open group orders"
                description="Open any canteen and choose “Start group order” to create a shared cart, or join one with an invite code."
                action={<Link to="/app/explore"><Button leftIcon={<Compass className="h-4 w-4" />}>Explore canteens</Button></Link>}
              />
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-violet-500" />
              <h2 className="text-sm font-bold text-navy-900">Join with a code</h2>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
              Ask the group host for their six-character invite code. The seed demo group uses <strong className="font-mono text-navy-800">FLOW25</strong>.
            </p>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (code.trim().length >= 4) join.mutate(code.trim().toUpperCase());
              }}
            >
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="e.g. FLOW25"
                maxLength={10}
                aria-label="Group invite code"
                className="flex-1 [&_input]:h-10 [&_input]:font-mono [&_input]:font-bold [&_input]:uppercase [&_input]:tracking-wider"
              />
              <Button type="submit" size="sm" className="h-10 shrink-0" loading={join.isPending} disabled={code.trim().length < 4}>
                Join
              </Button>
            </form>
          </Card>

          <Card className="bg-navy-950 p-5 text-white">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-cyan-300">How group ordering works</p>
            <ol className="mt-3 space-y-2.5 text-[12px] leading-relaxed text-slate-300">
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-white">1</span> The host starts a group from any canteen and shares the invite code.</li>
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-white">2</span> Everyone adds their own items to the shared cart.</li>
              <li className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-white">3</span> The host reserves one pickup slot and places the combined order.</li>
            </ol>
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-[10px] text-slate-400">
              <Copy className="h-3.5 w-3.5" /> Everyone gets a notification when the order is placed.
            </div>
          </Card>

          <Card className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-[12px] font-semibold text-navy-900">Prefer ordering solo?</p>
              <p className="mt-0.5 text-[10.5px] text-slate-500">Reserve a normal pickup slot in seconds.</p>
            </div>
            <Link to="/app/explore"><Button size="sm" variant="secondary" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>Shops</Button></Link>
          </Card>
        </div>
      </div>
    </div>
  );
}
