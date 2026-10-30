import type { ReactNode } from 'react'
import Link from 'next/link'
import { BarChart3, CalendarDays, FileCheck2, Stethoscope, UserPlus, Users } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils'
import { OPD_PERIODS, percentChange, periodDays, type OpdPeriod, type OpdReport } from '@/features/analytics/opd-analytics'

export type AnalyticsData = {
  period: OpdPeriod
  clinicName: string | null
  report: OpdReport | null
  /** A period hit the row cap, so its figures cover only the most recent consultations. */
  limited: boolean
  error: string | null
}

type Column = { key: string; count: number; title: string; tick: ReactNode; highlight?: boolean }

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Day keys are calendar dates already in the clinic's time zone; format them without shifting. */
function day(key: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-IN', { ...options, timeZone: 'UTC' })
}

function hourLabel(hour: number) {
  return `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`
}

function changeText(current: number, previous: number, compare: string) {
  const pct = percentChange(current, previous)
  if (pct === null) return current > 0 ? `0 in ${compare}` : `Same as ${compare}`
  if (pct === 0) return `Same as ${compare}`
  return `${pct > 0 ? '↑' : '↓'} ${Math.abs(pct)}% vs ${compare}`
}

function peak<T extends { count: number }>(items: T[]): T | null {
  return items.reduce<T | null>((best, item) => (item.count > (best?.count ?? 0) ? item : best), null)
}

function PeriodToggle({ period }: { period: OpdPeriod }) {
  return (
    <nav aria-label="Review period" className="inline-flex rounded-xl border border-line bg-white p-1 shadow-card">
      {OPD_PERIODS.map((p) => (
        <Link
          key={p.key}
          href={`/analytics?period=${p.key}`}
          aria-current={period === p.key ? 'page' : undefined}
          className={cn(
            'whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
            period === p.key ? 'bg-brand-600 text-white shadow-sm' : 'text-muted hover:bg-slate-50 hover:text-ink',
          )}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  )
}

/** Vertical bars in pure CSS; heights are relative to the tallest bar. */
function Columns({ items, label, showValues }: { items: Column[]; label: string; showValues: boolean }) {
  const max = Math.max(1, ...items.map((i) => i.count))
  const gap = items.length > 14 ? 'gap-[3px]' : 'gap-1.5 sm:gap-2'
  return (
    <div>
      <ol aria-label={label} className={cn('flex h-44 items-end border-b border-line pt-5', gap)}>
        {items.map((item) => (
          <li key={item.key} className="flex h-full min-w-0 flex-1 items-end" title={item.title}>
            <span className="sr-only">{item.title}</span>
            <span
              aria-hidden
              className={cn('relative w-full rounded-t-md', item.count === 0 ? 'bg-slate-100' : item.highlight ? 'bg-brand-600' : 'bg-brand-400')}
              style={{ height: item.count === 0 ? '3px' : `${Math.max(4, (item.count / max) * 100)}%` }}
            >
              {showValues && item.count > 0 && (
                <span className="absolute inset-x-0 -top-5 text-center text-[11px] font-semibold tabular-nums text-ink-soft">{item.count}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div aria-hidden className={cn('mt-2 flex', gap)}>
        {items.map((item) => (
          <span key={item.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap text-center text-[11px] leading-tight text-subtle">
            {item.tick}
          </span>
        ))}
      </div>
    </div>
  )
}

function RankedList({ items, empty }: { items: { key: string; label: ReactNode; title: string; count: number }[]; empty: string }) {
  if (items.length === 0) return <EmptyState compact title={empty} />
  const max = Math.max(1, ...items.map((i) => i.count))
  return (
    <ol className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.key} className="px-5 py-3 sm:px-6">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-sm font-medium text-ink" title={item.title}>
              {item.label}
            </p>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-ink-soft">{item.count}</span>
          </div>
          <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-brand-400" style={{ width: `${(item.count / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  )
}

export function AnalyticsView({ period, clinicName, report, limited, error }: AnalyticsData) {
  const days = periodDays(period)
  const compare = period === 'month' ? 'previous 30 days' : 'previous week'
  const range = report ? `${day(report.days[0], { day: 'numeric', month: 'short' })} – ${day(report.days[report.days.length - 1], { day: 'numeric', month: 'short', year: 'numeric' })}` : null

  return (
    <div className="page">
      <PageHeader
        breadcrumbs={[{ label: 'Overview', href: '/dashboard' }, { label: 'OPD analytics' }]}
        eyebrow="OPD analytics"
        title={period === 'month' ? 'Monthly OPD review' : 'Weekly OPD review'}
        description={`${clinicName ? `Your OPD at ${clinicName}` : 'Your OPD'} — consultations you led${range ? `, ${range}` : ''}, compared with the ${compare}.`}
        actions={<PeriodToggle period={period} />}
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </div>
      )}

      {limited && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          Very high volume: figures cover only the most recent 5,000 consultations in a period.
        </div>
      )}

      {report && <AnalyticsBody report={report} days={days} compare={compare} />}
    </div>
  )
}

function AnalyticsBody({ report, days, compare }: { report: OpdReport; days: number; compare: string }) {
  const c = report.current
  const p = report.previous
  const busiestDay = peak(report.daily)
  const busiestWeekday = peak(report.weekdays)
  const active = report.hours.filter((h) => h.count > 0)
  const hours = active.length ? report.hours.slice(active[0].hour, active[active.length - 1].hour + 1) : []
  const busiestHour = peak(hours)
  const hourStep = hours.length > 14 ? 3 : hours.length > 8 ? 2 : 1
  const dense = report.daily.length > 14
  const icon = 'h-[18px] w-[18px]'

  return (
    <>
      <section aria-label="OPD metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Consultations" value={c.consultations} subtext={changeText(c.consultations, p.consultations, compare)} icon={<Stethoscope className={icon} />} />
        <StatCard label="Patients seen" value={c.patients} subtext={changeText(c.patients, p.patients, compare)} icon={<Users className={icon} />} tone="green" />
        <StatCard label="New patients" value={c.newPatients} subtext={changeText(c.newPatients, p.newPatients, compare)} icon={<UserPlus className={icon} />} tone="violet" />
        <StatCard label="Signed reports" value={c.signed} subtext={`${c.open} open / unsigned`} icon={<FileCheck2 className={icon} />} tone="amber" />
        <StatCard
          label="Per working day"
          value={c.avgPerWorkingDay.toLocaleString('en-IN', { maximumFractionDigits: 1 })}
          subtext={changeText(c.avgPerWorkingDay, p.avgPerWorkingDay, compare)}
          icon={<CalendarDays className={icon} />}
        />
      </section>

      {c.consultations === 0 ? (
        <section className="card mt-6">
          <EmptyState
            icon={<BarChart3 className="h-5 w-5" />}
            title={`No consultations in the last ${days} days`}
            description={days === 7 ? 'Your OPD review fills in as you see patients. The monthly view looks further back.' : 'Your OPD review fills in as you see patients.'}
            action={
              <Link href="/consultations/new" className="btn-primary btn-sm">
                Start a consultation
              </Link>
            }
          />
        </section>
      ) : (
        <>
          <section className="card mt-6" aria-labelledby="daily-title">
            <CardHeader
              title={<span id="daily-title">Consultations per day</span>}
              description={`${c.workingDays} working day${c.workingDays === 1 ? '' : 's'}${busiestDay ? ` · busiest ${day(busiestDay.date, { weekday: 'short', day: 'numeric', month: 'short' })} (${busiestDay.count})` : ''}`}
            />
            <div className="card-body">
              <Columns
                label="Consultations per day"
                showValues={!dense}
                items={report.daily.map((d, i) => ({
                  key: d.date,
                  count: d.count,
                  title: `${day(d.date, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.count} consultation${d.count === 1 ? '' : 's'}`,
                  tick: dense ? (
                    (report.daily.length - 1 - i) % 5 === 0 ? day(d.date, { day: 'numeric', month: 'short' }) : null
                  ) : (
                    <span className="flex flex-col items-center">
                      <span className="font-medium text-muted">{day(d.date, { weekday: 'short' })}</span>
                      <span>{day(d.date, { day: 'numeric' })}</span>
                    </span>
                  ),
                }))}
              />
            </div>
          </section>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="card" aria-labelledby="weekday-title">
              <CardHeader
                title={<span id="weekday-title">Busiest weekdays</span>}
                description={busiestWeekday ? `${WEEKDAY_NAMES[report.weekdays.indexOf(busiestWeekday)]} is your busiest day` : undefined}
              />
              <ul className="card-body space-y-3">
                {report.weekdays.map((w) => (
                  <li key={w.label} className="flex items-center gap-3">
                    <span className="w-9 shrink-0 text-xs font-medium text-muted">{w.label}</span>
                    <span aria-hidden className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <span
                        className={cn('block h-full rounded-full', w === busiestWeekday ? 'bg-brand-600' : 'bg-brand-300')}
                        style={{ width: `${busiestWeekday ? (w.count / busiestWeekday.count) * 100 : 0}%` }}
                      />
                    </span>
                    <span className="w-8 shrink-0 text-right text-xs font-semibold tabular-nums text-ink-soft">
                      <span className="sr-only">{WEEKDAY_NAMES[report.weekdays.indexOf(w)]}: </span>
                      {w.count}
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card" aria-labelledby="hour-title">
              <CardHeader
                title={<span id="hour-title">Busiest hours</span>}
                description={busiestHour ? `Peak at ${hourLabel(busiestHour.hour)} – ${hourLabel((busiestHour.hour + 1) % 24)}` : undefined}
              />
              <div className="card-body">
                <Columns
                  label="Consultations by hour of day"
                  showValues={hours.length <= 12}
                  items={hours.map((h, i) => ({
                    key: String(h.hour),
                    count: h.count,
                    title: `${hourLabel(h.hour)} – ${hourLabel((h.hour + 1) % 24)}: ${h.count} consultation${h.count === 1 ? '' : 's'}`,
                    tick: i % hourStep === 0 ? hourLabel(h.hour) : null,
                    highlight: h === busiestHour,
                  }))}
                />
              </div>
            </section>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="card" aria-labelledby="diagnoses-title">
              <CardHeader title={<span id="diagnoses-title">Top diagnoses</span>} description="By ICD-10 code across your consultations" />
              <RankedList
                empty="No diagnoses recorded in this period"
                items={report.topDiagnoses.map((d) => ({
                  key: `${d.code ?? ''}:${d.name}`,
                  title: d.code ? `${d.name} (${d.code})` : d.name,
                  count: d.count,
                  label: (
                    <>
                      {d.name}
                      {d.code && <span className="ml-1.5 font-mono text-xs text-brand-600">{d.code}</span>}
                    </>
                  ),
                }))}
              />
            </section>

            <section className="card" aria-labelledby="complaints-title">
              <CardHeader title={<span id="complaints-title">Top chief complaints</span>} description="Presenting complaints, counted once per visit" />
              <RankedList
                empty="No chief complaints recorded in this period"
                items={report.topComplaints.map((t) => ({ key: t.label, title: t.label, count: t.count, label: t.label }))}
              />
            </section>
          </div>
        </>
      )}
    </>
  )
}
