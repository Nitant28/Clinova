import { LinkIcon, ShieldCheck } from 'lucide-react'
import { LogoMark } from '@/components/ui/Logo'

export function IntakeFrame({ clinicName, children }: { clinicName: string | null; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas bg-hero-mesh">
      <header className="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <LogoMark size={36} />
            <div className="min-w-0">
              <span className="block truncate font-display text-[15px] font-bold tracking-tight text-ink">{clinicName ?? 'MediKiosk'}</span>
              <span className="text-[11px] font-medium text-brand-600">Patient self check-in</span>
            </div>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/70 sm:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Private &amp; secure
          </span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:py-10">{children}</main>
      <footer className="pb-6 text-center text-[11px] text-subtle">Powered by MediKiosk</footer>
    </div>
  )
}

export function IntakeLinkInvalid() {
  return (
    <IntakeFrame clinicName={null}>
      <div className="card mx-auto mt-6 max-w-md animate-fade-in-up p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600 ring-8 ring-rose-50/60">
          <LinkIcon className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">Link expired or invalid</h1>
        <p className="mt-2 text-sm text-muted">
          This patient intake link is no longer active. Please request a new intake link from your clinic receptionist or healthcare provider.
        </p>
      </div>
    </IntakeFrame>
  )
}
