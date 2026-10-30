import Link from 'next/link'
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Clock,
  FileText,
  Link2,
  Stethoscope,
  UserPlus,
  Users,
} from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { StatCard } from '@/components/ui/StatCard'
import { CardHeader } from '@/components/ui/Card'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { Avatar } from '@/components/ui/Avatar'
import { QueueLiveRefresher } from '@/components/clinical/QueueLiveRefresher'

export type QueueRow = {
  id: string
  queue_token: string
  full_name: string
  chief_complaint: string | null
  age_label?: string | null
  gender?: string | null
  created_at: string
  /** Derived from today's consultations for this patient. */
  visit: { state: 'waiting' } | { state: 'in_progress' | 'seen'; consultationId: string; status: string }
}

export type RecentRow = {
  id: string
  patient_id: string
  status: string
  chief_complaint: string | null
  diagnosis_name: string | null
  diagnosis_code: string | null
  consultation_date: string
  patient_name: string
}

export type DashboardData = {
  doctorName: string | null
  clinicName: string | null
  stats: { totalPatients: number; today: number; week: number; pending: number }
  queue: QueueRow[]
  recent: RecentRow[]
  error: string | null
  now: string
}

function greeting(date: Date) {
  const h = date.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

function time(value: string) {
  return new Date(value).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

function dateTime(value: string) {
  return new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function DashboardView({ doctorName, clinicName, stats, queue, recent, error, now }: DashboardData) {
  const nowDate = new Date(now)
  const waiting = queue.filter((q) => q.visit.state === 'waiting').length

  return (
    <div className="page">
      <PageHeader
        eyebrow={nowDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`${greeting(nowDate)}${doctorName ? `, ${doctorName.startsWith('Dr') ? doctorName : `Dr. ${doctorName.split(' ')[0]}`}` : ''}`}
        description={`Here is what is happening at ${clinicName ?? 'your clinic'} today.`}
        actions={
          <>
            <Link href="/intake-links" className="btn-secondary">
              <Link2 className="h-4 w-4" aria-hidden />
              Intake links
            </Link>
            <Link href="/consultations/new" className="btn-primary">
              <Stethoscope className="h-4 w-4" aria-hidden />
              New consultation
            </Link>
          </>
        }
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </div>
      )}

      <section aria-label="Clinic metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Waiting now" value={waiting} subtext={`${queue.length} registered today`} icon={<Clock className="h-[18px] w-[18px]" />} tone="amber" />
        <StatCard label="Consultations today" value={stats.today} subtext={`${stats.week} in the last 7 days`} icon={<CalendarDays className="h-[18px] w-[18px]" />} href="/consultations" />
        <StatCard label="Awaiting sign-off" value={stats.pending} subtext="Open consultations" icon={<ClipboardList className="h-[18px] w-[18px]" />} tone="violet" href="/consultations" />
        <StatCard label="Patients" value={stats.totalPatients} subtext="View your OPD analytics" icon={<Users className="h-[18px] w-[18px]" />} tone="green" href="/analytics" />
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="card xl:col-span-2" aria-labelledby="queue-title">
          <CardHeader
            title={<span id="queue-title">Today&apos;s queue</span>}
            description="Patients who registered today, in arrival order"
            action={<QueueLiveRefresher />}
          />
          {queue.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No patients have checked in today"
              description="Share your clinic's intake link or QR code, or register a walk-in patient."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Link href="/intake-links" className="btn-secondary btn-sm">
                    Share intake link
                  </Link>
                  <Link href="/patients/new" className="btn-primary btn-sm">
                    Register walk-in
                  </Link>
                </div>
              }
            />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Token</th>
                    <th>Patient &amp; reason for visit</th>
                    <th>Status</th>
                    <th className="text-right">
                      <span className="sr-only">Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <span className="inline-flex whitespace-nowrap rounded-lg bg-brand-50 px-2 py-1 font-mono text-xs font-bold text-brand-700 ring-1 ring-inset ring-brand-100">
                          {p.queue_token}
                        </span>
                        <span className="mt-1 block whitespace-nowrap text-[11px] text-subtle">{time(p.created_at)}</span>
                      </td>
                      <td>
                        <div className="flex items-center gap-3">
                          <Avatar name={p.full_name} size="sm" />
                          <div className="min-w-0">
                            <Link href={`/patients/${p.id}`} className="block truncate font-semibold text-ink hover:text-brand-700">
                              {p.full_name}
                            </Link>
                            <p className="whitespace-nowrap text-xs text-muted">
                              {[p.age_label, p.gender ? p.gender.charAt(0).toUpperCase() + p.gender.slice(1) : null].filter(Boolean).join(' · ') || '—'}
                            </p>
                            <p className="mt-0.5 max-w-[22rem] truncate text-xs text-ink-soft" title={p.chief_complaint ?? undefined}>
                              {p.chief_complaint || <span className="text-subtle">Reason not stated</span>}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td>
                        {p.visit.state === 'waiting' ? (
                          <StatusPill status="waiting" label="Waiting" />
                        ) : (
                          <StatusPill status={p.visit.status} />
                        )}
                      </td>
                      <td className="text-right">
                        {p.visit.state === 'waiting' ? (
                          <Link href={`/consultations/new?patient_id=${p.id}`} className="btn-primary btn-sm">
                            Start
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                          </Link>
                        ) : (
                          <Link href={`/consultations/${p.visit.consultationId}`} className="btn-secondary btn-sm">
                            Open
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="space-y-6">
          <section className="card" aria-labelledby="quick-title">
            <CardHeader title={<span id="quick-title">Quick actions</span>} />
            <div className="grid gap-2 p-4">
              {[
                { href: '/consultations/new', label: 'Start a consultation', hint: 'Record, transcribe and document', icon: Stethoscope },
                { href: '/patients/new', label: 'Register a walk-in', hint: 'Add a patient with date of birth', icon: UserPlus },
                { href: '/intake-links', label: 'Patient intake link', hint: 'QR code for self check-in', icon: Link2 },
                { href: '/consultations', label: 'Consultation reports', hint: 'Signed and in-progress reports', icon: FileText },
              ].map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className="group flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 transition hover:border-line hover:bg-surface-raised"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
                    <a.icon className="h-[18px] w-[18px]" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-ink">{a.label}</span>
                    <span className="block text-xs text-muted">{a.hint}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
                </Link>
              ))}
            </div>
          </section>

          <section className="overflow-hidden rounded-2xl bg-brand-gradient p-5 text-white shadow-soft">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-100">Clinician-in-the-loop</p>
            <p className="mt-2 font-display text-lg font-semibold leading-snug">AI drafts. You decide.</p>
            <p className="mt-1.5 text-sm text-brand-100">
              Transcripts, history and follow-up questions are drafts with evidence. Nothing is saved to the record until you sign.
            </p>
          </section>
        </aside>
      </div>

      <section className="card mt-6" aria-labelledby="recent-title">
        <CardHeader
          title={<span id="recent-title">Recent consultations</span>}
          description="Latest activity at this clinic"
          action={
            <Link href="/consultations" className="btn-ghost btn-sm">
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          }
        />
        {recent.length === 0 ? (
          <EmptyState
            icon={<Stethoscope className="h-5 w-5" />}
            title="No consultations yet"
            description="Start a consultation to record, transcribe and draft a clinical note."
            action={
              <Link href="/consultations/new" className="btn-primary btn-sm">
                Start first consultation
              </Link>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Patient</th>
                  <th className="hidden md:table-cell">Diagnosis / complaint</th>
                  <th className="hidden sm:table-cell">When</th>
                  <th>Status</th>
                  <th className="text-right">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={c.patient_name} size="sm" />
                        <Link href={`/patients/${c.patient_id}`} className="font-semibold text-ink hover:text-brand-700">
                          {c.patient_name}
                        </Link>
                      </div>
                    </td>
                    <td className="hidden max-w-sm md:table-cell">
                      {c.diagnosis_name ? (
                        <span className="text-ink-soft">
                          {c.diagnosis_name}
                          {c.diagnosis_code && <span className="ml-1.5 font-mono text-xs text-brand-600">{c.diagnosis_code}</span>}
                        </span>
                      ) : (
                        <span className="text-muted">{c.chief_complaint || 'No complaint recorded'}</span>
                      )}
                    </td>
                    <td className="hidden whitespace-nowrap text-xs text-muted sm:table-cell">{dateTime(c.consultation_date)}</td>
                    <td>
                      <StatusPill status={c.status} />
                    </td>
                    <td className="text-right">
                      <Link href={`/consultations/${c.id}`} className="btn-ghost btn-sm">
                        Open
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
