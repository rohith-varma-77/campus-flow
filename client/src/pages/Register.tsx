import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { api } from '../lib/api';
import { roleHome, useAuth } from '../context/AuthContext';
import { Logo } from '../components/Brand';
import { Alert, Button, Input, Select, Spinner } from '../components/ui';
import { errorMessage } from '../lib/errors';
import type { College } from '../lib/types';

export function Register() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();
  const collegesQuery = useQuery({
    queryKey: ['colleges'],
    queryFn: () => api.get<{ colleges: College[] }>('/auth/colleges'),
    staleTime: 10 * 60_000,
  });

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [collegeId, setCollegeId] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const colleges = collegesQuery.data?.colleges ?? [];

  useEffect(() => {
    if (!collegeId && colleges[0]) setCollegeId(colleges[0].id);
  }, [collegeId, colleges]);

  if (!loading && user) return <Navigate to={roleHome(user.role)} replace />;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (!collegeId) {
      setError('Select your college to continue.');
      return;
    }
    setSubmitting(true);
    try {
      const nextUser = await register({ name: name.trim(), email: email.trim(), password, collegeId });
      navigate(roleHome(nextUser.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not create your account.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface">
      <header className="border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="page-container flex h-16 items-center justify-between">
          <Link to="/"><Logo /></Link>
          <Link to="/login" className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500 hover:text-navy-900">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </Link>
        </div>
      </header>

      <div className="page-container grid gap-8 py-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:py-14">
        <div className="lg:sticky lg:top-24">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-brand-700">
            <GraduationCap className="h-3.5 w-3.5" /> Student account
          </span>
          <h1 className="mt-4 text-balance text-[34px] font-bold leading-tight tracking-tight text-navy-900 sm:text-[40px]">
            Your campus, on your schedule.
          </h1>
          <p className="mt-3 max-w-md text-[14px] leading-relaxed text-slate-500">
            Create a student account to order canteen food, send documents to print, join group orders and track every pickup in one place.
          </p>

          <div className="mt-7 space-y-3">
            {[
              ['Reserve real capacity', 'Pickup slots are enforced in the database, so you never arrive to a sold-out counter.'],
              ['See costs upfront', 'Live pricing for pages, copies, duplex, binding and stationery — before you submit.'],
              ['Never miss a class', 'Add your timetable and Campus Flow warns you when a pickup overlaps a lecture.'],
            ].map(([title, body]) => (
              <div key={title} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                <div>
                  <p className="text-[13px] font-bold text-navy-900">{title}</p>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{body}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-7 flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-white"><ShieldCheck className="h-4 w-4" /></span>
            <div>
              <p className="text-[12px] font-bold text-navy-900">Runs on the local demo database</p>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                Accounts persist in SQLite. No real payment details are collected — the checkout is simulated for the hackathon demo.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card sm:p-7">
          <h2 className="text-lg font-bold tracking-tight text-navy-900">Create your account</h2>
          <p className="mt-1 text-[12.5px] text-slate-500">Takes about 30 seconds. No email verification in demo mode.</p>

          {error ? <Alert tone="red" title="Could not register" className="mt-5">{error}</Alert> : null}
          {collegesQuery.error ? <Alert tone="red" title="Could not load colleges" className="mt-5">{errorMessage(collegesQuery.error)}</Alert> : null}

          {collegesQuery.isLoading ? (
            <div className="flex items-center justify-center py-16"><Spinner /></div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <Input
                label="Full name"
                required
                minLength={2}
                autoComplete="name"
                placeholder="e.g. Aarav Sharma"
                value={name}
                onChange={(event) => setName(event.target.value)}
                leadingIcon={<UserRound className="h-4 w-4" />}
              />
              <Input
                label="College email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@northbridge.edu"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                leadingIcon={<Mail className="h-4 w-4" />}
              />
              <div className="relative">
                <Input
                  label="Password"
                  hint="At least 8 characters"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Create a password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  leadingIcon={<LockKeyhole className="h-4 w-4" />}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-3 top-[36px] rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Select
                label="College"
                required
                value={collegeId}
                onChange={(event) => setCollegeId(event.target.value)}
                options={colleges.map((college) => ({
                  value: college.id,
                  label: `${college.name}${college.city ? ` · ${college.city}` : ''}`,
                }))}
              />
              <Button type="submit" size="lg" className="w-full" loading={submitting} rightIcon={!submitting ? <ArrowRight className="h-4 w-4" /> : undefined}>
                Create student account
              </Button>
            </form>
          )}

          <p className="mt-5 text-center text-[12px] text-slate-500">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">Sign in</Link>
          </p>
          <p className="mt-4 text-center text-[10px] leading-relaxed text-slate-400">
            Merchant and admin accounts are provisioned by the campus administrator in this demo. Use the seeded demo logins to explore those roles.
          </p>
        </div>
      </div>
    </div>
  );
}
