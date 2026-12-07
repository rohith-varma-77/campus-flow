import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Inbox,
  MessageSquareWarning,
  Search,
  Send,
  Store,
  UserRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { Complaint } from '../../lib/types';
import { formatDateTime, relativeTime } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PageSkeleton,
  SearchField,
  SectionHeader,
  Tabs,
  Textarea,
  cn,
  useDebouncedValue,
} from '../../components/ui';

type Filter = 'all' | 'open' | 'in_review' | 'resolved';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'in_review', label: 'In review' },
  { value: 'resolved', label: 'Resolved' },
];

const STATUS_TONE: Record<string, 'amber' | 'blue' | 'green'> = {
  open: 'amber',
  in_review: 'blue',
  resolved: 'green',
};

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  in_review: 'In review',
  resolved: 'Resolved',
};

export function AdminReports() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search, 200);
  const [selected, setSelected] = useState<string | null>(null);
  const [response, setResponse] = useState('');
  const [status, setStatus] = useState<'open' | 'in_review' | 'resolved'>('in_review');

  const query = useQuery({
    queryKey: ['admin-complaints'],
    queryFn: () => api.get<{ complaints: Complaint[] }>('/admin/complaints?status=all'),
    refetchInterval: 45_000,
  });

  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { status: string; response?: string } }) =>
      api.patch(`/admin/complaints/${id}`, payload),
    onSuccess: (_data, variables) => {
      toast.success(
        variables.payload.status === 'resolved' ? 'Report resolved' : 'Report updated',
        'The student has been notified of the change.',
      );
      queryClient.invalidateQueries({ queryKey: ['admin-complaints'] });
      queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
      queryClient.invalidateQueries({ queryKey: ['complaints'] });
    },
    onError: (error) => toast.error('Could not update report', errorMessage(error)),
  });

  const complaints = query.data?.complaints ?? [];
  const selectedComplaint = complaints.find((complaint) => complaint.id === selected) ?? null;

  useEffect(() => {
    if (!complaints.length) {
      setSelected(null);
      return;
    }
    if (!selected || !complaints.some((complaint) => complaint.id === selected)) {
      setSelected(complaints[0].id);
    }
  }, [complaints, selected]);

  useEffect(() => {
    if (!selectedComplaint) return;
    setResponse(selectedComplaint.response || '');
    setStatus(selectedComplaint.status as 'open' | 'in_review' | 'resolved');
  }, [selectedComplaint?.id]);

  const counts = useMemo(
    () =>
      complaints.reduce<Record<string, number>>((acc, complaint) => {
        acc[complaint.status] = (acc[complaint.status] ?? 0) + 1;
        return acc;
      }, {}),
    [complaints],
  );

  const visible = useMemo(() => {
    const term = debounced.trim().toLowerCase();
    return complaints.filter((complaint) => {
      const matchesStatus = filter === 'all' || complaint.status === filter;
      const matchesSearch =
        !term ||
        `${complaint.subject} ${complaint.message} ${complaint.studentName || ''} ${complaint.studentEmail || ''} ${complaint.shopName || ''}`
          .toLowerCase()
          .includes(term);
      return matchesStatus && matchesSearch;
    });
  }, [complaints, filter, debounced]);

  const responseDirty =
    Boolean(selectedComplaint) &&
    (status !== selectedComplaint?.status || response.trim() !== (selectedComplaint?.response || '').trim());

  function save(overrideStatus?: 'open' | 'in_review' | 'resolved') {
    if (!selectedComplaint) return;
    const nextStatus = overrideStatus ?? status;
    if (!response.trim() && nextStatus === 'resolved') {
      toast.error('Add a response first', 'Students should know how the report was resolved.');
      return;
    }
    update.mutate({
      id: selectedComplaint.id,
      payload: { status: nextStatus, response: response.trim() || undefined },
    });
  }

  if (query.isLoading) return <PageSkeleton />;
  if (query.error) {
    return <Alert tone="red" title="Could not load student reports">{errorMessage(query.error)}</Alert>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Student voice"
        title="Reports & complaints"
        description="Triage every issue raised by students, reply with a resolution and keep campus service quality visible."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { key: 'open', label: 'Open', icon: Inbox, tone: 'amber' as const },
          { key: 'in_review', label: 'In review', icon: Clock3, tone: 'blue' as const },
          { key: 'resolved', label: 'Resolved', icon: CheckCircle2, tone: 'green' as const },
        ].map((entry) => (
          <Card key={entry.key} className="flex items-center gap-3 p-4">
            <span
              className={cn(
                'flex h-10 w-10 items-center justify-center rounded-xl',
                entry.tone === 'amber' && 'bg-amber-50 text-amber-600',
                entry.tone === 'blue' && 'bg-brand-50 text-brand-600',
                entry.tone === 'green' && 'bg-emerald-50 text-emerald-600',
              )}
            >
              <entry.icon className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[20px] font-bold leading-none text-navy-900">{counts[entry.key] ?? 0}</p>
              <p className="mt-1 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{entry.label}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          tabs={FILTERS.map((entry) => ({
            value: entry.value,
            label: entry.label,
            count: entry.value === 'all' ? complaints.length : counts[entry.value] ?? 0,
          }))}
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
        />
        <SearchField value={search} onChange={setSearch} placeholder="Search subject, student or shop…" className="lg:w-80" />
      </div>

      {complaints.length ? (
        visible.length ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  {visible.length} report{visible.length === 1 ? '' : 's'}
                </p>
                {debounced ? <Badge tone="slate">“{debounced}”</Badge> : null}
              </div>
              <div className="max-h-[720px] divide-y divide-slate-50 overflow-y-auto">
                {visible.map((complaint) => (
                  <button
                    key={complaint.id}
                    type="button"
                    onClick={() => setSelected(complaint.id)}
                    className={cn(
                      'flex w-full items-start gap-3 px-4 py-3.5 text-left transition',
                      selected === complaint.id ? 'bg-brand-50/60' : 'hover:bg-slate-50/70',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                        complaint.status === 'resolved'
                          ? 'bg-emerald-50 text-emerald-600'
                          : complaint.status === 'in_review'
                            ? 'bg-brand-50 text-brand-600'
                            : 'bg-amber-50 text-amber-600',
                      )}
                    >
                      <MessageSquareWarning className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-[12.5px] font-bold text-navy-900">{complaint.subject}</p>
                        <Badge tone={STATUS_TONE[complaint.status]} dot>{STATUS_LABEL[complaint.status]}</Badge>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">{complaint.message}</p>
                      <p className="mt-1 truncate text-[10px] text-slate-400">
                        {complaint.studentName || 'Student'} · {complaint.shopName || 'Campus'} · {relativeTime(complaint.createdAt)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </Card>

            {selectedComplaint ? (
              <Card className="overflow-hidden">
                <div className="border-b border-slate-100 bg-slate-50/60 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                        Report · {formatDateTime(selectedComplaint.createdAt)}
                      </p>
                      <h2 className="mt-1 text-[16px] font-bold leading-snug text-navy-900">{selectedComplaint.subject}</h2>
                    </div>
                    <Badge tone={STATUS_TONE[selectedComplaint.status]} dot>
                      {STATUS_LABEL[selectedComplaint.status]}
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1.5">
                      <UserRound className="h-3.5 w-3.5 text-slate-400" />
                      {selectedComplaint.studentName || 'Student'}
                      {selectedComplaint.studentEmail ? <span className="text-slate-400">· {selectedComplaint.studentEmail}</span> : null}
                    </span>
                    {selectedComplaint.shopName ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Store className="h-3.5 w-3.5 text-slate-400" />
                        {selectedComplaint.shopName}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-4 p-5">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Student message</p>
                    <p className="mt-2 whitespace-pre-line rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[12.5px] leading-relaxed text-slate-700">
                      {selectedComplaint.message}
                    </p>
                  </div>

                  {selectedComplaint.resolvedAt ? (
                    <p className="flex items-center gap-1.5 text-[10.5px] text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Resolved {formatDateTime(selectedComplaint.resolvedAt)}
                    </p>
                  ) : null}

                  <div className="rounded-2xl border border-slate-200 p-4">
                    <SectionHeader
                      title="Resolution"
                      description="Choose a status and write the reply the student receives."
                      action={<Badge tone={STATUS_TONE[status]} dot>{STATUS_LABEL[status]}</Badge>}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {(['open', 'in_review', 'resolved'] as const).map((value) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setStatus(value)}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-[11px] font-semibold transition',
                            status === value
                              ? 'border-navy-900 bg-navy-900 text-white'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300',
                          )}
                        >
                          {STATUS_LABEL[value]}
                        </button>
                      ))}
                    </div>
                    <Textarea
                      className="mt-3"
                      label="Reply to student"
                      value={response}
                      rows={4}
                      maxLength={1000}
                      onChange={(event) => setResponse(event.target.value)}
                      placeholder="Explain what you found and what action was taken. This appears in the student's notifications."
                    />
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] text-slate-400">{response.trim().length}/1000 characters</p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={update.isPending && update.variables?.payload.status === 'in_review'}
                          onClick={() => save('in_review')}
                        >
                          Mark in review
                        </Button>
                        <Button
                          size="sm"
                          variant="success"
                          leftIcon={<Send className="h-3.5 w-3.5" />}
                          loading={update.isPending && update.variables?.payload.status === 'resolved'}
                          disabled={!responseDirty && selectedComplaint.status === 'resolved'}
                          onClick={() => save('resolved')}
                        >
                          Resolve & notify
                        </Button>
                      </div>
                    </div>
                    {!responseDirty ? (
                      <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-400">
                        <ArrowRight className="h-3 w-3" /> Change the status or reply to enable an update.
                      </p>
                    ) : (
                      <p className="mt-2 flex items-center gap-1.5 text-[10px] text-amber-600">
                        <Clock3 className="h-3 w-3" /> Unsaved changes — saving notifies the student.
                      </p>
                    )}
                  </div>
                </div>
              </Card>
            ) : null}
          </div>
        ) : (
          <Card>
            <EmptyState
              icon={Search}
              title="No reports match your filters"
              description="Try another search term or show all statuses."
              action={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  Reset filters
                </Button>
              }
            />
          </Card>
        )
      ) : (
        <Card>
          <EmptyState
            icon={CheckCircle2}
            title="No student reports yet"
            description="When students raise an issue from a shop or their order history, it appears here for triage."
          />
        </Card>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-3.5 text-[10.5px] leading-relaxed text-slate-500">
        <MessageSquareWarning className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
        Every status change and reply creates an in-app notification for the student. Merchants can see reports about their shop but cannot edit them.
      </div>
    </div>
  );
}
