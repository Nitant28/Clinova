import { AlertTriangle, CheckCircle2, Cloud, Database, HardDrive, KeyRound, Mic, RefreshCw, Sparkles, XCircle } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { cn } from '@/lib/utils'

export type HealthStatus = 'ok' | 'warn' | 'down'
export type HealthCheck = {
  key: string
  name: string
  description: string
  status: HealthStatus
  detail: string
  icon: 'database' | 'storage' | 'auth' | 'stt' | 'ai' | 'cloud'
}

const ICONS = { database: Database, storage: HardDrive, auth: KeyRound, stt: Mic, ai: Sparkles, cloud: Cloud }

const STATUS = {
  ok: { label: 'Operational', pill: 'badge-green', Icon: CheckCircle2, iconClass: 'text-emerald-600' },
  warn: { label: 'Needs attention', pill: 'badge-amber', Icon: AlertTriangle, iconClass: 'text-amber-600' },
  down: { label: 'Unavailable', pill: 'badge-red', Icon: XCircle, iconClass: 'text-rose-600' },
} as const

export function HealthView({ checks, checkedAt }: { checks: HealthCheck[]; checkedAt: string }) {
  const down = checks.filter((c) => c.status === 'down').length
  const warn = checks.filter((c) => c.status === 'warn').length
  const overall: HealthStatus = down ? 'down' : warn ? 'warn' : 'ok'
  const headline = overall === 'ok' ? 'All checks passing' : overall === 'warn' ? `${warn} check${warn === 1 ? ' needs' : 's need'} attention` : `${down} check${down === 1 ? '' : 's'} failing`

  return (
    <div className="page">
      <PageHeader
        eyebrow="Operations"
        title="System health"
        description="Live checks run when this page loads: a database round-trip, storage access, and whether each integration is configured."
      />

      <section
        className={cn(
          'mb-6 flex flex-col gap-4 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between',
          overall === 'ok' ? 'bg-brand-gradient text-white shadow-brand-glow' : overall === 'warn' ? 'border border-amber-200 bg-amber-50' : 'border border-rose-200 bg-rose-50',
        )}
      >
        <div className="flex items-center gap-4">
          <span
            className={cn(
              'flex h-12 w-12 items-center justify-center rounded-2xl',
              overall === 'ok' ? 'bg-white/15 ring-1 ring-inset ring-white/25' : 'bg-white shadow-card',
            )}
          >
            {overall === 'ok' ? (
              <CheckCircle2 className="h-6 w-6" aria-hidden />
            ) : overall === 'warn' ? (
              <AlertTriangle className="h-6 w-6 text-amber-600" aria-hidden />
            ) : (
              <XCircle className="h-6 w-6 text-rose-600" aria-hidden />
            )}
          </span>
          <div>
            <p className={cn('font-display text-lg font-semibold', overall === 'ok' ? 'text-white' : 'text-ink')}>{headline}</p>
            <p className={cn('text-sm', overall === 'ok' ? 'text-brand-50/85' : 'text-muted')}>
              Checked {new Date(checkedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
          </div>
        </div>
        <a href="" className={overall === 'ok' ? 'btn border border-white/30 bg-white/10 text-white hover:bg-white/20' : 'btn-secondary'}>
          <RefreshCw className="h-4 w-4" aria-hidden />
          Run checks again
        </a>
      </section>

      <section className="card divide-y divide-line">
        {checks.map((check) => {
          const Icon = ICONS[check.icon]
          const s = STATUS[check.status]
          return (
            <div key={check.key} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-center gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                </span>
                <div>
                  <p className="font-medium text-ink">{check.name}</p>
                  <p className="text-xs text-muted">{check.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 pl-14 sm:pl-0">
                <span className="text-xs tabular-nums text-muted">{check.detail}</span>
                <span className={s.pill}>
                  <s.Icon className={cn('h-3.5 w-3.5', s.iconClass)} aria-hidden />
                  {s.label}
                </span>
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
