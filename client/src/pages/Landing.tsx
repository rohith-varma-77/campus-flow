import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock3,
  Coffee,
  FileText,
  Layers,
  LineChart,
  Lock,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Users,
  UtensilsCrossed,
  Zap,
} from 'lucide-react';
import { useAuth, roleHome } from '../context/AuthContext';
import { Logo, DemoModePill } from '../components/Brand';
import { Badge, Button, ProgressBar } from '../components/ui';

const FEATURES = [
  {
    icon: Timer,
    title: 'Live queue radar',
    body: 'See how busy every canteen and print counter is before you leave your seat — with honest ETAs, not guesswork.',
    tone: 'bg-brand-50 text-brand-600',
  },
  {
    icon: UtensilsCrossed,
    title: 'Canteen pre-orders',
    body: 'Build a cart, reserve a pickup slot between lectures, pay in the demo checkout and collect with a QR pass.',
    tone: 'bg-emerald-50 text-emerald-600',
  },
  {
    icon: Printer,
    title: 'Print without waiting',
    body: 'Upload a PDF or DOCX, choose pages, copies and duplex. Live pricing tells you exactly what it costs before you pay.',
    tone: 'bg-cyan-50 text-cyan-600',
  },
  {
    icon: Users,
    title: 'Group ordering',
    body: 'One shared cart, one host checkout. Everyone adds their own items and gets notified when the order is placed.',
    tone: 'bg-violet-50 text-violet-600',
  },
  {
    icon: QrCode,
    title: 'Duplicate-proof pickup',
    body: 'Every order gets a one-time token. The counter scans once, the database enforces the rest — no double collections.',
    tone: 'bg-amber-50 text-amber-600',
  },
  {
    icon: BarChart3,
    title: 'Operations analytics',
    body: 'Merchants see revenue, prep time and rush patterns. Admins get campus-wide visibility and complaint workflows.',
    tone: 'bg-slate-100 text-slate-600',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Find your window',
    body: 'Browse live campus queues and pick a shop. Every slot shows real remaining capacity for the next three days.',
    icon: Clock3,
  },
  {
    step: '02',
    title: 'Order ahead',
    body: 'Choose food or upload a document, set your pickup slot and pay through the simulated demo gateway.',
    icon: Smartphone,
  },
  {
    step: '03',
    title: 'Scan & go',
    body: 'Show your QR pass at the counter. The merchant scans it once and both dashboards update instantly.',
    icon: QrCode,
  },
];

export function Landing() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-white">
      {/* Navigation */}
      <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="page-container flex h-16 items-center justify-between gap-4">
          <Link to="/" aria-label="Campus Flow home">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-6 text-[13px] font-semibold text-slate-600 md:flex">
            <a href="#features" className="transition hover:text-navy-900">Platform</a>
            <a href="#how" className="transition hover:text-navy-900">How it works</a>
            <a href="#roles" className="transition hover:text-navy-900">For everyone</a>
            <a href="#trust" className="transition hover:text-navy-900">Security</a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Link to={roleHome(user.role)}>
                <Button size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  Open dashboard
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:block">
                  <Button size="sm" variant="ghost">Sign in</Button>
                </Link>
                <Link to="/register">
                  <Button size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>Get started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-navy-950 text-white">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-70" />
        <div className="pointer-events-none absolute -left-40 top-0 h-[420px] w-[420px] rounded-full bg-brand-500/20 blur-[130px]" />
        <div className="pointer-events-none absolute -right-20 top-20 h-[360px] w-[360px] rounded-full bg-cyan-400/10 blur-[120px]" />

        <div className="page-container relative grid items-center gap-12 pb-16 pt-14 lg:grid-cols-[1.03fr_0.97fr] lg:pb-24 lg:pt-20">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold text-slate-200">
              <span className="flex h-5 items-center rounded-full bg-cyan-400 px-1.5 text-[9px] font-black uppercase tracking-wide text-navy-950">New</span>
              Smart pickup slots + live queue intelligence
            </div>
            <h1 className="mt-6 max-w-xl text-balance text-[42px] font-extrabold leading-[1.04] tracking-tight sm:text-[56px] lg:text-[62px]">
              Skip the queue.
              <br />
              Not the <span className="font-serif font-normal italic text-cyan-300">campus life.</span>
            </h1>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-slate-300 sm:text-base">
              Campus Flow is the service OS for your campus. Order canteen food, send documents to print,
              join group orders and walk in exactly when your pickup is ready.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link to={user ? roleHome(user.role) : '/login'}>
                <Button size="lg" className="w-full sm:w-auto" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  {user ? 'Open my workspace' : 'Explore the live demo'}
                </Button>
              </Link>
              <a href="#features">
                <Button size="lg" variant="secondary" className="w-full border-white/15 bg-white/5 text-white hover:border-white/25 hover:bg-white/10 sm:w-auto">
                  See the platform
                </Button>
              </a>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-medium text-slate-400">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Seeded demo accounts</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> Persistent local database</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> No credit card</span>
            </div>
          </div>

          {/* Hero mock dashboard */}
          <div className="relative animate-fade-up lg:pl-4" style={{ animationDelay: '120ms' }}>
            <div className="absolute -inset-x-6 -inset-y-6 rounded-[32px] bg-gradient-to-br from-cyan-400/10 via-brand-500/5 to-transparent blur-2xl" />
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0E1728] shadow-float">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-rose-400/80" />
                  <span className="h-2 w-2 rounded-full bg-amber-400/80" />
                  <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
                  <span className="ml-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Campus overview</span>
                </div>
                <span className="flex items-center gap-1.5 rounded-full bg-emerald-400/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Live
                </span>
              </div>

              <div className="space-y-3 p-4 sm:p-5">
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/20 text-brand-300"><Coffee className="h-4 w-4" /></span>
                    <div>
                      <p className="text-[11px] font-semibold text-white">The Rustic Table</p>
                      <p className="text-[9px] text-slate-400">Pickup in 12 min · 5 seats left</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[9px] font-bold text-emerald-300">Available</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    ['Queue load', '42%', 'text-cyan-300'],
                    ['ETA', '12 min', 'text-white'],
                    ['Today', '38 orders', 'text-white'],
                  ].map(([label, value, tone]) => (
                    <div key={label} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                      <p className="text-[8px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
                      <p className={`mt-1 text-[13px] font-bold ${tone}`}>{value}</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Next pickup slots</p>
                    <p className="text-[9px] text-cyan-300">Capacity enforced</p>
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    {[
                      ['11:45', 2, 5],
                      ['12:00', 4, 5],
                      ['12:15', 1, 5],
                    ].map(([time, booked, cap]) => (
                      <div key={String(time)} className="rounded-lg bg-white/[0.04] px-2 py-2">
                        <p className="text-[10px] font-semibold text-white">{time}</p>
                        <div className="mt-1.5"><ProgressBar value={(Number(booked) / Number(cap)) * 100} tone={Number(booked) / Number(cap) > 0.7 ? 'amber' : 'cyan'} /></div>
                        <p className="mt-1 text-[8px] text-slate-500">{Number(cap) - Number(booked)} left</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-3 rounded-xl border border-cyan-400/20 bg-cyan-400/[0.07] p-3.5">
                  <div className="rounded-lg bg-white p-1.5">
                    <QRCodeGraphic />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold text-white">Order CF-0612-A4F2 is ready</p>
                    <p className="mt-0.5 text-[9px] leading-relaxed text-slate-400">Show the one-time pass at the counter. Duplicate scans are blocked.</p>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-cyan-300" />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3">
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-slate-400" />
                    <div>
                      <p className="text-[10px] font-semibold text-white">Design-Thinking-Report.pdf</p>
                      <p className="text-[9px] text-slate-500">3 pages · duplex · B&amp;W</p>
                    </div>
                  </div>
                  <p className="text-[11px] font-bold text-emerald-300">₹54</p>
                </div>
              </div>
            </div>

            <div className="absolute -bottom-6 -left-4 hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-lift sm:block">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"><Zap className="h-4 w-4" /></span>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">Queue time saved</p>
                  <p className="text-[13px] font-bold text-navy-900">18 min today</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="relative border-t border-white/10">
          <div className="page-container grid grid-cols-2 gap-6 py-7 sm:grid-cols-4">
            {[
              ['2', 'campus services connected'],
              ['3', 'pickup days generated'],
              ['1 scan', 'one-time QR collection'],
              ['3 roles', 'student · merchant · admin'],
            ].map(([value, label]) => (
              <div key={label}>
                <p className="text-xl font-bold tracking-tight text-white">{value}</p>
                <p className="mt-0.5 text-[11px] font-medium text-slate-400">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="page-container py-20">
        <div className="mx-auto max-w-2xl text-center">
          <Badge tone="blue">The platform</Badge>
          <h2 className="mt-4 text-balance text-3xl font-bold tracking-tight text-navy-900 sm:text-[40px]">
            One system for the busiest parts of campus
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-500">
            Every workflow is backed by the database — not a frontend mockup. Capacity, payments, file privacy and pickup verification all have real rules.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lift">
              <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${feature.tone}`}>
                <feature.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-[15px] font-bold text-navy-900">{feature.title}</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-y border-slate-200/70 bg-surface">
        <div className="page-container py-20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-brand-600">How it works</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-navy-900 sm:text-[38px]">From seat to counter in three taps</h2>
            </div>
            <p className="max-w-sm text-[13px] leading-relaxed text-slate-500">
              The queue is enforced on the server, so the slot you see is the slot you get — even if the whole campus opens the app at once.
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {STEPS.map((step) => (
              <div key={step.step} className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card">
                <span className="absolute right-5 top-4 text-[42px] font-extrabold leading-none text-slate-100">{step.step}</span>
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-900 text-white">
                  <step.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 text-base font-bold text-navy-900">{step.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="page-container py-20">
        <div className="mx-auto max-w-2xl text-center">
          <Badge tone="cyan">Built for three roles</Badge>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-navy-900 sm:text-[40px]">Everyone gets the right view</h2>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-500">
            Server-enforced permissions mean students can't change prices, merchants can't read private documents and admins can't accidentally break campus records.
          </p>
        </div>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {[
            {
              icon: UtensilsCrossed,
              label: 'Student',
              title: 'Order, track, collect',
              points: ['Canteen menu, cart & pickup slots', 'PDF/DOCX print requests with live pricing', 'QR pickup pass & class-break warnings'],
              cta: 'Use the student demo',
            },
            {
              icon: Layers,
              label: 'Merchant',
              title: 'Run the counter smoothly',
              points: ['Accept, prepare and hand over orders', 'Capacity, menu and print pricing controls', 'Rush forecast & suggested staff break'],
              cta: 'Use the merchant demo',
              featured: true,
            },
            {
              icon: ShieldCheck,
              label: 'Administrator',
              title: 'See the whole campus',
              points: ['Users, merchants, shops & orders', 'Campus revenue and queue analytics', 'Complaint workflow & broadcasts'],
              cta: 'Use the admin demo',
            },
          ].map((role) => (
            <div
              key={role.label}
              className={`relative flex flex-col rounded-2xl border p-6 ${role.featured ? 'border-brand-200 bg-navy-950 text-white shadow-glow' : 'border-slate-200/80 bg-white shadow-card'}`}
            >
              {role.featured ? (
                <span className="absolute right-5 top-5 rounded-full bg-cyan-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-navy-950">Live demo</span>
              ) : null}
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${role.featured ? 'bg-white/10 text-cyan-300' : 'bg-brand-50 text-brand-600'}`}>
                <role.icon className="h-5 w-5" />
              </span>
              <p className={`mt-4 text-[10px] font-bold uppercase tracking-[0.16em] ${role.featured ? 'text-cyan-300' : 'text-brand-600'}`}>{role.label}</p>
              <h3 className={`mt-1 text-lg font-bold ${role.featured ? 'text-white' : 'text-navy-900'}`}>{role.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {role.points.map((point) => (
                  <li key={point} className={`flex items-start gap-2 text-[12.5px] leading-relaxed ${role.featured ? 'text-slate-300' : 'text-slate-600'}`}>
                    <CheckCircle2 className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${role.featured ? 'text-cyan-400' : 'text-emerald-500'}`} />
                    {point}
                  </li>
                ))}
              </ul>
              <Link to="/login" className="mt-auto pt-6">
                <Button variant={role.featured ? 'primary' : 'secondary'} className="w-full" rightIcon={<ArrowRight className="h-4 w-4" />}>
                  {role.cta}
                </Button>
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* Trust */}
      <section id="trust" className="border-y border-slate-200/70 bg-surface">
        <div className="page-container grid gap-10 py-20 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <Badge tone="green">Designed to be trusted</Badge>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-navy-900 sm:text-[38px]">A real workflow, not a pretty prototype</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-slate-500">
              This demo runs on a persistent local SQLite database with private file storage. Every action you take survives a refresh and appears on the other dashboards instantly.
            </p>
            <div className="mt-6 space-y-3">
              {[
                [Lock, 'Private documents', 'Uploaded PDFs and DOCX files are never served publicly. Authorised download only, with 30-day retention cleanup.'],
                [LineChart, 'Explainable rush prediction', 'Clearly labelled heuristic based on weekday/hour averages — not presented as a trained ML model.'],
                [Clock3, 'Capacity in the database', 'Conditional updates reserve the last seat atomically. Concurrent attempts get a conflict and alternative slots.'],
              ].map(([Icon, title, body]) => {
                const IconComponent = Icon as typeof Lock;
                return (
                  <div key={String(title)} className="flex gap-3 rounded-xl border border-slate-200/80 bg-white p-4">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                      <IconComponent className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[13px] font-bold text-navy-900">{String(title)}</p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-slate-500">{String(body)}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Demo credentials</p>
                <h3 className="mt-1 text-lg font-bold text-navy-900">Try all three roles</h3>
              </div>
              <DemoModePill />
            </div>
            <div className="mt-5 space-y-2.5">
              {[
                ['Student', 'student@campusflow.app', 'Student@123'],
                ['Canteen merchant', 'canteen@campusflow.app', 'Merchant@123'],
                ['Print merchant', 'print@campusflow.app', 'Merchant@123'],
                ['Administrator', 'admin@campusflow.app', 'Admin@123'],
              ].map(([role, email, password]) => (
                <div key={email} className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-brand-600">{role}</p>
                    <p className="mt-0.5 font-mono text-[11.5px] font-semibold text-navy-900">{email}</p>
                  </div>
                  <p className="font-mono text-[11px] text-slate-500">{password}</p>
                </div>
              ))}
            </div>
            <Link to="/login" className="mt-5 block">
              <Button className="w-full" variant="dark" rightIcon={<ArrowRight className="h-4 w-4" />}>Open one-click demo login</Button>
            </Link>
            <p className="mt-3 text-center text-[10px] leading-relaxed text-slate-400">
              Local demo mode · SQLite persistence · payments are simulated. No real money moves.
            </p>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="relative overflow-hidden bg-navy-950">
        <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" />
        <div className="pointer-events-none absolute left-1/2 top-0 h-64 w-[640px] -translate-x-1/2 rounded-full bg-brand-500/20 blur-[100px]" />
        <div className="page-container relative py-16 text-center sm:py-20">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-300">Your campus. Your time. Your flow.</p>
          <h2 className="mx-auto mt-3 max-w-2xl text-balance text-3xl font-bold tracking-tight text-white sm:text-[42px]">
            Ready to see what a calmer campus looks like?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-[14px] leading-relaxed text-slate-400">
            Jump into the seeded demo. Place an order as a student, accept it as a merchant, verify the QR and watch the admin dashboard update live.
          </p>
          <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
            <Link to="/login">
              <Button size="lg" className="w-full sm:w-auto" rightIcon={<ArrowRight className="h-4 w-4" />}>Launch the demo</Button>
            </Link>
            <Link to="/register">
              <Button size="lg" variant="secondary" className="w-full border-white/15 bg-white/5 text-white hover:border-white/25 hover:bg-white/10 sm:w-auto">
                Create a student account
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white">
        <div className="page-container flex flex-col gap-5 py-8 sm:flex-row sm:items-center sm:justify-between">
          <Logo />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11.5px] font-medium text-slate-500">
            <span>Campus Flow · local hackathon demo</span>
            <span className="hidden h-3 w-px bg-slate-200 sm:block" />
            <span>SQLite persistence</span>
            <span className="hidden h-3 w-px bg-slate-200 sm:block" />
            <span className="inline-flex items-center gap-1"><Sparkles className="h-3 w-3" /> Simulated payments</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function QRCodeGraphic() {
  return (
    <svg viewBox="0 0 44 44" className="h-9 w-9" aria-hidden="true">
      <rect width="44" height="44" fill="white" />
      <g fill="#0B1220">
        <rect x="3" y="3" width="12" height="12" /><rect x="6" y="6" width="6" height="6" fill="white" /><rect x="8" y="8" width="2" height="2" />
        <rect x="29" y="3" width="12" height="12" /><rect x="32" y="6" width="6" height="6" fill="white" /><rect x="34" y="8" width="2" height="2" />
        <rect x="3" y="29" width="12" height="12" /><rect x="6" y="32" width="6" height="6" fill="white" /><rect x="8" y="34" width="2" height="2" />
        <rect x="18" y="3" width="3" height="3" /><rect x="23" y="3" width="3" height="3" /><rect x="18" y="8" width="3" height="3" />
        <rect x="23" y="14" width="3" height="3" /><rect x="18" y="18" width="3" height="3" /><rect x="29" y="18" width="3" height="3" />
        <rect x="34" y="23" width="3" height="3" /><rect x="39" y="29" width="2" height="3" /><rect x="29" y="29" width="3" height="3" />
        <rect x="34" y="34" width="3" height="3" /><rect x="39" y="39" width="2" height="2" /><rect x="18" y="39" width="3" height="2" />
        <rect x="23" y="29" width="3" height="3" /><rect x="18" y="23" width="3" height="3" />
      </g>
    </svg>
  );
}
