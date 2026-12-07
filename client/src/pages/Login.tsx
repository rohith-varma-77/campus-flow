import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Timer,
  Users,
} from 'lucide-react';
import { DEMO_ACCOUNTS, roleHome, useAuth } from '../context/AuthContext';
import { Logo } from '../components/Brand';
import { Alert, Button, Input } from '../components/ui';
import { errorMessage } from '../lib/errors';
import type { Role, User } from '../lib/types';
import { cn } from '../components/ui';

export function Login() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirect = new URLSearchParams(location.search).get('redirect');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoRole, setDemoRole] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user) return <Navigate to={roleHome(user.role)} replace />;

  function destination(nextUser: User) {
    if (redirect && redirect.startsWith(roleHome(nextUser.role))) return redirect;
    return roleHome(nextUser.role);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const nextUser = await login(email.trim(), password);
      navigate(destination(nextUser), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'Could not sign in. Check your details and try again.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDemo(account: (typeof DEMO_ACCOUNTS)[number]) {
    setError(null);
    setDemoRole(account.email);
    try {
      const nextUser = await login(account.email, account.password);
      navigate(destination(nextUser), { replace: true });
    } catch (err) {
      setError(errorMessage(err, 'The demo account could not sign in. Is the API running and seeded?'));
    } finally {
      setDemoRole(null);
    }
  }

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[0.95fr_1.05fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-navy-950 p-10 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" />
        <div className="pointer-events-none absolute -left-24 bottom-0 h-[420px] w-[420px] rounded-full bg-brand-500/20 blur-[120px]" />
        <div className="pointer-events-none absolute right-0 top-20 h-[300px] w-[300px] rounded-full bg-cyan-400/10 blur-[100px]" />

        <div className="relative">
          <Link to="/" aria-label="Campus Flow home"><Logo dark /></Link>
        </div>

        <div className="relative mt-auto max-w-md pb-4">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold text-slate-200">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Local demo is ready
          </p>
          <h1 className="mt-5 text-balance text-[40px] font-bold leading-[1.08] tracking-tight">
            The calm way to use your campus.
          </h1>
          <p className="mt-4 text-[14px] leading-relaxed text-slate-400">
            Food, printouts and stationery without the queue. Reserve a pickup window, pay in the demo gateway, and collect with one scan.
          </p>

          <div className="mt-8 space-y-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/20 text-brand-300"><Timer className="h-4 w-4" /></span>
                  <div>
                    <p className="text-[12px] font-semibold text-white">The Rustic Table</p>
                    <p className="text-[10px] text-slate-400">Live queue · ETA 12 min</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-emerald-300">Available</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                ['Students', '1,200+'],
                ['Queue saved', '18 min'],
                ['Roles', '3'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                  <p className="text-[8px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-1 text-[13px] font-bold text-white">{value}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="relative mt-10 flex items-center gap-4 border-t border-white/10 pt-5 text-[10px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5" /> Server-enforced roles</span>
          <span className="inline-flex items-center gap-1.5"><LockKeyhole className="h-3.5 w-3.5" /> Private uploads</span>
        </div>
      </aside>

      {/* Form */}
      <main className="flex min-h-screen flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200/70 px-4 sm:px-8 lg:hidden">
          <Link to="/"><Logo /></Link>
          <Link to="/" className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
            <ArrowLeft className="h-3.5 w-3.5" /> Home
          </Link>
        </header>

        <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-[430px] animate-fade-up">
            <div className="hidden lg:block">
              <Link to="/" className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-navy-900">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to campus home
              </Link>
            </div>
            <h1 className="mt-6 text-[28px] font-bold tracking-tight text-navy-900 lg:mt-5">Welcome back</h1>
            <p className="mt-1.5 text-sm text-slate-500">Sign in to your Campus Flow workspace.</p>

            {error ? <Alert tone="red" title="Sign in failed" className="mt-5">{error}</Alert> : null}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <Input
                label="Email address"
                type="email"
                autoComplete="email"
                required
                placeholder="you@campusflow.app"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                leadingIcon={<Mail className="h-4 w-4" />}
              />
              <div>
                <div className="relative">
                  <Input
                    label="Password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    leadingIcon={<LockKeyhole className="h-4 w-4" />}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-3 top-[34px] rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full" size="lg" loading={submitting} rightIcon={!submitting ? <ArrowRight className="h-4 w-4" /> : undefined}>
                Sign in
              </Button>
            </form>

            <div className="mt-7">
              <div className="flex items-center gap-3">
                <span className="h-px flex-1 bg-slate-200" />
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">One-click demo accounts</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
              <div className="mt-4 grid gap-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    disabled={!!demoRole || submitting}
                    onClick={() => handleDemo(account)}
                    className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition hover:border-brand-300 hover:bg-brand-50/40 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                      account.role === 'student' ? 'border-brand-100 bg-brand-50 text-brand-600' : account.role === 'merchant' ? 'border-cyan-100 bg-cyan-50 text-cyan-700' : 'border-violet-100 bg-violet-50 text-violet-700',
                    )}>
                      {account.role === 'admin' ? <ShieldCheck className="h-4 w-4" /> : account.role === 'merchant' ? <Users className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[12px] font-bold text-navy-900">{account.label}</span>
                      <span className="block truncate text-[10.5px] text-slate-500">{account.description}</span>
                    </span>
                    {demoRole === account.email ? (
                      <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
                    ) : (
                      <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-6 text-center text-[12px] text-slate-500">
              New to Campus Flow?{' '}
              <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">Create a student account</Link>
            </p>
            <p className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-center text-[10px] leading-relaxed text-slate-400">
              Demo mode: credentials above sign into the seeded local database. Passwords are hashed with bcrypt; payments are simulated.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
