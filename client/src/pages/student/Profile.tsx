import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  LifeBuoy,
  Mail,
  MessageSquareWarning,
  Phone,
  Save,
  Trash2,
  UserRound,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { Complaint, Shop } from '../../lib/types';
import { dayName, formatDateTime, pluralize } from '../../lib/format';
import { errorMessage } from '../../lib/errors';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Tabs,
  Textarea,
} from '../../components/ui';

type Tab = 'profile' | 'timetable' | 'reports';

interface ScheduleEntryRow {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  label: string;
}

const DAYS = [
  { value: '0', label: 'Sunday' },
  { value: '1', label: 'Monday' },
  { value: '2', label: 'Tuesday' },
  { value: '3', label: 'Wednesday' },
  { value: '4', label: 'Thursday' },
  { value: '5', label: 'Friday' },
  { value: '6', label: 'Saturday' },
];

const COMPLAINT_STATUS: Record<string, { label: string; tone: 'amber' | 'blue' | 'green' }> = {
  open: { label: 'Open', tone: 'amber' },
  in_review: { label: 'In review', tone: 'blue' },
  resolved: { label: 'Resolved', tone: 'green' },
};

export function Profile() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (['profile', 'timetable', 'reports'].includes(searchParams.get('tab') || '')
    ? searchParams.get('tab')
    : 'profile') as Tab;
  const [tab, setTab] = useState<Tab>(initialTab);

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');

  const [dayOfWeek, setDayOfWeek] = useState(String(new Date().getDay()));
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [classLabel, setClassLabel] = useState('');

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [shopId, setShopId] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPhone(user.phone ?? '');
    }
  }, [user]);

  useEffect(() => {
    const next = searchParams.get('tab');
    if (next && ['profile', 'timetable', 'reports'].includes(next) && next !== tab) setTab(next as Tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const scheduleQuery = useQuery({
    queryKey: ['my-schedule'],
    queryFn: () => api.get<{ schedule: ScheduleEntryRow[] }>('/auth/me/schedule'),
  });

  const complaintsQuery = useQuery({
    queryKey: ['my-complaints'],
    queryFn: () => api.get<{ complaints: Complaint[] }>('/student/complaints'),
  });

  const shopsQuery = useQuery({
    queryKey: ['shops', 'all'],
    queryFn: () => api.get<{ shops: Shop[] }>('/shops'),
  });

  const schedule = scheduleQuery.data?.schedule ?? [];
  const complaints = complaintsQuery.data?.complaints ?? [];
  const openComplaints = complaints.filter((item) => item.status !== 'resolved').length;

  const grouped = useMemo(() => {
    return [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      day,
      entries: schedule.filter((entry) => entry.dayOfWeek === day).sort((a, b) => a.startTime.localeCompare(b.startTime)),
    }));
  }, [schedule]);

  function selectTab(next: Tab) {
    setTab(next);
    setSearchParams(next === 'profile' ? {} : { tab: next }, { replace: true });
  }

  const updateProfile = useMutation({
    mutationFn: () => api.patch<{ user: unknown }>('/auth/me', { name: name.trim(), phone: phone.trim() || null }),
    onSuccess: async () => {
      await refreshUser();
      toast.success('Profile updated', 'Your details are saved.');
    },
    onError: (error) => toast.error('Could not save profile', errorMessage(error)),
  });

  const addClass = useMutation({
    mutationFn: () =>
      api.post('/auth/me/schedule', {
        dayOfWeek: Number(dayOfWeek),
        startTime,
        endTime,
        label: classLabel.trim() || 'Class',
      }),
    onSuccess: () => {
      setClassLabel('');
      queryClient.invalidateQueries({ queryKey: ['my-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['student-overview'] });
      toast.success('Class added', 'Pickup slots that clash with it will now warn you.');
    },
    onError: (error) => toast.error('Could not add class', errorMessage(error)),
  });

  const removeClass = useMutation({
    mutationFn: (id: string) => api.delete(`/auth/me/schedule/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['my-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['student-overview'] });
      toast.info('Class removed');
    },
    onError: (error) => toast.error('Could not remove class', errorMessage(error)),
  });

  const submitComplaint = useMutation({
    mutationFn: () =>
      api.post('/student/complaints', {
        subject: subject.trim(),
        message: message.trim(),
        shopId: shopId || null,
      }),
    onSuccess: () => {
      setSubject('');
      setMessage('');
      setShopId('');
      setReportError(null);
      queryClient.invalidateQueries({ queryKey: ['my-complaints'] });
      toast.success('Report submitted', 'Your campus admin has been notified.');
    },
    onError: (error) => {
      const text = errorMessage(error);
      setReportError(text);
      toast.error('Could not submit report', text);
    },
  });

  if (!user) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Your account"
        title="Profile & preferences"
        description="Keep your contact details current, add your timetable for pickup conflict warnings, and track any reports."
      />

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-r from-brand-50/60 to-cyan-50/20 px-5 py-5 sm:flex-row sm:items-center">
          <Avatar name={user.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold tracking-tight text-navy-900">{user.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-500">
              <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" /> {user.email}</span>
              <span className="inline-flex items-center gap-1"><GraduationCap className="h-3.5 w-3.5" /> {user.college?.name || 'Campus'}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="blue">{pluralize(schedule.length, 'class')}</Badge>
            <Badge tone={openComplaints ? 'amber' : 'green'} dot>
              {openComplaints ? `${openComplaints} open report${openComplaints === 1 ? '' : 's'}` : 'No open reports'}
            </Badge>
          </div>
        </div>

        <div className="px-4 pt-4 sm:px-5">
          <Tabs
            tabs={[
              { value: 'profile', label: 'Profile details' },
              { value: 'timetable', label: 'Timetable', count: schedule.length },
              { value: 'reports', label: 'My reports', count: complaints.length },
            ]}
            value={tab}
            onChange={(value) => selectTab(value as Tab)}
          />
        </div>

        <div className="p-4 sm:p-5">
          {tab === 'profile' ? (
            <div className="max-w-xl space-y-4">
              <Input label="Full name" value={name} onChange={(event) => setName(event.target.value)} leadingIcon={<UserRound className="h-4 w-4" />} />
              <Input label="Email address" value={user.email} disabled leadingIcon={<Mail className="h-4 w-4" />} hint="Managed by your campus" />
              <Input
                label="Phone number"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="+91 98765 43210"
                leadingIcon={<Phone className="h-4 w-4" />}
              />
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-[11.5px] leading-relaxed text-slate-500">
                <p className="font-semibold text-navy-800">Role-based access</p>
                <p className="mt-1">
                  You are signed in as a <strong>student</strong>. Merchant and admin workspaces are protected by server-enforced role checks.
                </p>
              </div>
              <Button
                leftIcon={<Save className="h-4 w-4" />}
                loading={updateProfile.isPending}
                disabled={!name.trim() || name.trim().length < 2}
                onClick={() => updateProfile.mutate()}
              >
                Save changes
              </Button>
            </div>
          ) : null}

          {tab === 'timetable' ? (
            <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
              <div>
                <div className="flex items-center gap-2">
                  <CalendarPlus className="h-4 w-4 text-brand-500" />
                  <h3 className="text-sm font-bold text-navy-900">Add a class</h3>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                  Campus Flow checks pickup slots against your weekly classes and flags clashes before you order.
                </p>
                <div className="mt-4 space-y-3">
                  <Input label="Class name" value={classLabel} onChange={(event) => setClassLabel(event.target.value)} placeholder="e.g. Data Structures" maxLength={60} />
                  <Select label="Day" value={dayOfWeek} onChange={(event) => setDayOfWeek(event.target.value)} options={DAYS} />
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="Starts" type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
                    <Input label="Ends" type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
                  </div>
                  <Button
                    leftIcon={<CalendarPlus className="h-4 w-4" />}
                    loading={addClass.isPending}
                    onClick={() => addClass.mutate()}
                    disabled={!classLabel.trim() || endTime <= startTime}
                  >
                    Add to timetable
                  </Button>
                  {endTime <= startTime ? <p className="text-[11px] font-medium text-rose-600">End time must be after the start time.</p> : null}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-slate-400" />
                    <h3 className="text-sm font-bold text-navy-900">Weekly timetable</h3>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">{pluralize(schedule.length, 'class')}</span>
                </div>
                <div className="mt-3 space-y-2">
                  {schedule.length ? (
                    grouped
                      .filter((group) => group.entries.length)
                      .map((group) => (
                        <div key={group.day} className="rounded-xl border border-slate-200 bg-white">
                          <p className="border-b border-slate-100 px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                            {dayName(group.day)}
                          </p>
                          <div className="divide-y divide-slate-50">
                            {group.entries.map((entry) => (
                              <div key={entry.id} className="flex items-center gap-3 px-3.5 py-2.5">
                                <span className="rounded-lg bg-brand-50 px-2 py-1 font-mono text-[10px] font-bold text-brand-700">
                                  {entry.startTime}–{entry.endTime}
                                </span>
                                <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-navy-900">{entry.label}</p>
                                <button
                                  type="button"
                                  onClick={() => removeClass.mutate(entry.id)}
                                  className="rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500"
                                  aria-label={`Remove ${entry.label}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                  ) : (
                    <EmptyState
                      compact
                      icon={CalendarDays}
                      title="No classes added"
                      description="Add your weekly timetable to get pickup conflict warnings."
                    />
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'reports' ? (
            <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
              <div>
                <div className="flex items-center gap-2">
                  <LifeBuoy className="h-4 w-4 text-brand-500" />
                  <h3 className="text-sm font-bold text-navy-900">Raise a report</h3>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                  Something wrong with an order, pickup or shop? Your campus admin reviews every report.
                </p>
                {reportError ? <Alert tone="red" title="Report not submitted" className="mt-3">{reportError}</Alert> : null}
                <div className="mt-4 space-y-3">
                  <Input label="Subject" value={subject} maxLength={120} onChange={(event) => setSubject(event.target.value)} placeholder="Brief summary" />
                  <Select label="Related shop" value={shopId} onChange={(event) => setShopId(event.target.value)}>
                    <option value="">Campus-wide / not shop specific</option>
                    {(shopsQuery.data?.shops ?? []).map((shop) => (
                      <option key={shop.id} value={shop.id}>{shop.name}</option>
                    ))}
                  </Select>
                  <Textarea
                    label="What happened?"
                    value={message}
                    maxLength={1500}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Share the order number and what went wrong..."
                    hint={`${message.length}/1500`}
                  />
                  <Button
                    leftIcon={<MessageSquareWarning className="h-4 w-4" />}
                    loading={submitComplaint.isPending}
                    disabled={subject.trim().length < 3 || message.trim().length < 10}
                    onClick={() => submitComplaint.mutate()}
                  >
                    Submit report
                  </Button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-slate-400" />
                    <h3 className="text-sm font-bold text-navy-900">Your reports</h3>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">{complaints.length} total</span>
                </div>
                <div className="mt-3 space-y-3">
                  {complaints.length ? (
                    complaints.map((complaint) => {
                      const meta = COMPLAINT_STATUS[complaint.status] ?? COMPLAINT_STATUS.open;
                      return (
                        <Card key={complaint.id} className="p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-bold text-navy-900">{complaint.subject}</p>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {formatDateTime(complaint.createdAt)}
                                {complaint.shopName ? ` · ${complaint.shopName}` : ''}
                              </p>
                            </div>
                            <Badge tone={meta.tone} dot>{meta.label}</Badge>
                          </div>
                          <p className="mt-2 text-[11.5px] leading-relaxed text-slate-500">{complaint.message}</p>
                          {complaint.response ? (
                            <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" /> Campus admin response
                              </p>
                              <p className="mt-1 text-[11.5px] leading-relaxed text-emerald-800">{complaint.response}</p>
                            </div>
                          ) : null}
                        </Card>
                      );
                    })
                  ) : (
                    <EmptyState
                      compact
                      icon={MessageSquareWarning}
                      title="No reports filed"
                      description="If something goes wrong, raise a report and the campus team will respond here."
                    />
                  )}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
