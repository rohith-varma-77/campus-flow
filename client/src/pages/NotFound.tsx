import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Compass, Home, LifeBuoy } from 'lucide-react';
import { useAuth, roleHome } from '../context/AuthContext';
import { Logo } from '../components/Brand';

export function NotFound() {
  const { user } = useAuth();
  const location = useLocation();
  const home = user ? roleHome(user.role) : '/';

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="page-container flex h-16 items-center justify-between">
          <Link to={home} aria-label="Campus Flow home">
            <Logo />
          </Link>
          <Link
            to={home}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-500 transition hover:text-navy-900"
          >
            <ArrowLeft className="h-4 w-4" /> Back to {user ? 'workspace' : 'home'}
          </Link>
        </div>
      </header>

      <main className="page-container flex flex-1 items-center justify-center py-16">
        <div className="w-full max-w-lg text-center">
          <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-navy-950 text-white shadow-float">
            <Compass className="h-9 w-9 text-cyan-300" />
            <span className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-brand-500 text-[10px] font-bold text-white ring-4 ring-surface">
              404
            </span>
          </div>
          <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">Off the campus map</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">This page doesn't exist</h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-500">
            We couldn't find <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[12px] text-slate-600">{location.pathname}</span>.
            The link may be outdated, or the page may have moved.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-2 sm:flex-row">
            <Link
              to={home}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-navy-900 px-5 text-sm font-semibold text-white transition hover:bg-navy-800"
            >
              <Home className="h-4 w-4" /> Go to {user ? 'my workspace' : 'homepage'}
            </Link>
            {user?.role === 'student' ? (
              <Link
                to="/app/explore"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-navy-800 transition hover:border-slate-300"
              >
                <Compass className="h-4 w-4" /> Explore campus
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-navy-800 transition hover:border-slate-300"
              >
                <LifeBuoy className="h-4 w-4" /> Sign in
              </Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
