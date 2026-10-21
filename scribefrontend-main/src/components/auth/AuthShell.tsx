import type { ReactNode } from 'react'
import { BadgeCheck, Building2, FileLock2, Lock, Mic, ShieldCheck, Sparkles } from 'lucide-react'
import { Logo, LogoMark } from '@/components/ui/Logo'

type Variant = 'doctor' | 'admin'

const PANEL: Record<Variant, { kicker: string; headline: string; body: string; points: { icon: typeof Mic; label: string }[] }> = {
  doctor: {
    kicker: 'Clinical workspace',
    headline: 'Consultations that document themselves — reviewed and signed by you.',
    body: 'Record the visit, confirm the history, pick a catalogued diagnosis and prescription, and sign a clean note in minutes.',
    points: [
      { icon: Mic, label: 'Hindi and English transcription, written in Roman script' },
      { icon: Sparkles, label: 'AI drafts grounded in the transcript — never auto-signed' },
      { icon: Building2, label: 'Every clinic’s records isolated from every other' },
      { icon: ShieldCheck, label: 'Consent-first, built for India’s DPDP Act' },
    ],
  },
  admin: {
    kicker: 'Platform administration',
    headline: 'One control plane for every clinic on MediKiosk.',
    body: 'Onboard clinics, invite clinicians and watch platform health — without ever seeing a patient record or a password.',
    points: [
      { icon: Building2, label: 'Create clinics and manage their lifecycle' },
      { icon: BadgeCheck, label: 'Invite clinicians with single-use, expiring links' },
      { icon: FileLock2, label: 'Every administrative action is audit-logged' },
      { icon: Lock, label: 'No access to clinical data or credentials' },
    ],
  },
}

function ProductGlimpse() {
  return (
    <div className="relative rounded-2xl bg-white/[0.08] p-4 ring-1 ring-inset ring-white/20 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-100">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-300 opacity-70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-400" />
          </span>
          Live transcript
        </span>
        <span className="font-mono text-[11px] text-brand-100/80">04:12</span>
      </div>
      <div className="mt-3 space-y-2 text-[13px] leading-relaxed">
        <p className="rounded-xl bg-white/10 px-3 py-2 text-white/90">
          <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-200">Doctor</span>
          Kab se dard ho raha hai?
        </p>
        <p className="rounded-xl bg-white px-3 py-2 text-ink shadow-sm">
          <span className="mr-1.5 text-[10px] font-bold uppercase tracking-wider text-brand-600">Patient</span>
          Teen din se, left ear mein.
        </p>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white ring-1 ring-inset ring-white/20">
          <Sparkles className="h-3 w-3" aria-hidden />
          Ear pain · 3 days
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2.5 py-1 text-[11px] font-medium text-emerald-50 ring-1 ring-inset ring-emerald-200/30">
          <BadgeCheck className="h-3 w-3" aria-hidden />
          Doctor-verified
        </span>
      </div>
    </div>
  )
}

/** Split-screen frame for every sign-in, activation and invitation screen. */
export function AuthShell({
  variant = 'doctor',
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  variant?: Variant
  eyebrow?: string
  title: string
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
}) {
  const panel = PANEL[variant]
  return (
    <div className="flex min-h-screen bg-white">
      <aside className="relative hidden w-[46%] max-w-[680px] flex-col justify-between overflow-hidden bg-brand-gradient p-12 text-white lg:flex xl:p-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.12]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '44px 44px',
            maskImage: 'radial-gradient(ellipse at 30% 20%, black 20%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(ellipse at 30% 20%, black 20%, transparent 70%)',
          }}
          aria-hidden
        />
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-sky-300/30 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[28rem] w-[28rem] rounded-full bg-indigo-900/30 blur-3xl" aria-hidden />

        <div className="relative">
          <Logo tone="light" subtitle={variant === 'admin' ? 'Platform admin' : 'Clinical workspace'} />
        </div>

        <div className="relative max-w-md space-y-8">
          <div className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-100">{panel.kicker}</p>
            <h2 className="font-display text-[34px] font-bold leading-[1.15] tracking-tight text-white">{panel.headline}</h2>
            <p className="text-[15px] leading-relaxed text-brand-50/85">{panel.body}</p>
          </div>
          {variant === 'doctor' && <ProductGlimpse />}
          <ul className="space-y-3">
            {panel.points.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-3 text-sm text-brand-50/90">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 ring-1 ring-inset ring-white/20">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                {label}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative flex items-center justify-between text-xs text-brand-100/80">
          <span>© {new Date().getFullYear()} MediKiosk</span>
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5" aria-hidden />
            Encrypted in transit and at rest
          </span>
        </div>
      </aside>

      <main className="relative flex flex-1 flex-col bg-hero-mesh">
        <div className="flex items-center justify-between px-6 py-5 sm:px-10 lg:hidden">
          <Logo subtitle={variant === 'admin' ? 'Platform admin' : undefined} />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-12 pt-4 sm:px-10 lg:py-12">
          <div className="w-full max-w-[420px] animate-fade-in-up">
            <div className="mb-8 space-y-2">
              <span className="hidden lg:inline-flex">
                <LogoMark size={40} />
              </span>
              {eyebrow && <p className="eyebrow pt-3">{eyebrow}</p>}
              <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink">{title}</h1>
              {description && <p className="text-sm leading-relaxed text-muted">{description}</p>}
            </div>
            {children}
            {footer && <div className="mt-8 border-t border-line pt-6 text-sm text-muted">{footer}</div>}
          </div>
        </div>
        <div className="flex items-center justify-center gap-2 px-6 pb-6 text-xs text-subtle">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
          <span>Role-based access · Audit-logged · DPDP Act 2023 aligned</span>
        </div>
      </main>
    </div>
  )
}

/** Inline alert used by the auth forms. */
export function AuthAlert({ tone, title, children }: { tone: 'error' | 'success' | 'info'; title?: string; children: ReactNode }) {
  const styles = {
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    info: 'border-brand-200 bg-brand-50 text-brand-800',
  }[tone]
  return (
    <div className={`mb-6 rounded-xl border px-4 py-3 text-sm ${styles}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <strong className="block font-semibold">{title}</strong>}
      <div className={title ? 'mt-0.5 text-[13px]' : ''}>{children}</div>
    </div>
  )
}
