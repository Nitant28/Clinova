import React from 'react'
import Link from 'next/link'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { createClient } from '@/lib/db/supabase/server'
import { StatCard } from '@/components/ui/StatCard'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import { formatQueueToken } from '@/lib/db/intake'
import { QueueLiveRefresher } from '@/components/clinical/QueueLiveRefresher'

export const dynamic = 'force-dynamic'

export default async function DoctorDashboardPage() {
  let ctx
  let totalPatients = 0
  let todaysConsultations = 0
  let thisWeekConsultations = 0
  let pendingReviews = 0
  let queuePatients: Array<{
    id: string
    patient_number: number
    queue_token: string
    full_name: string
    chief_complaint: string
    age?: number | null
    gender?: string | null
    created_at: string
    status: string
  }> = []
  let recentConsultations: Array<{
    id: string
    patient_id: string
    status: string
    chief_complaint: string | null
    diagnosis_name: string | null
    diagnosis_code: string | null
    consultation_date: string
    patient_name?: string
  }> = []
  let errorMsg: string | null = null

  try {
    ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayIso = today.toISOString()
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

    const [
      { count: pCount },
      { count: todayCount },
      { count: weekCount },
      { count: pendingCount },
      { data: consultations },
      { data: queueData },
    ] = await Promise.all([
      supabase
        .from('patients')
        .select('*', { count: 'exact', head: true })
        .eq('clinic_id', ctx.clinicId)
        .is('erased_at', null),
      supabase
        .from('consultations')
        .select('*', { count: 'exact', head: true })
        .eq('clinic_id', ctx.clinicId)
        .gte('consultation_date', todayIso),
      supabase
        .from('consultations')
        .select('*', { count: 'exact', head: true })
        .eq('clinic_id', ctx.clinicId)
        .gte('consultation_date', weekAgo),
      supabase
        .from('consultations')
        .select('*', { count: 'exact', head: true })
        .eq('clinic_id', ctx.clinicId)
        .in('status', ['DOCTOR_REVIEW', 'AI_REVIEW', 'PROCESSING', 'RECORDING', 'CONSENT_GRANTED', 'CREATED']),
      supabase
        .from('consultations')
        .select('id, patient_id, status, chief_complaint, diagnosis_name, diagnosis_code, consultation_date, patients(full_name)')
        .eq('clinic_id', ctx.clinicId)
        .order('consultation_date', { ascending: false })
        .limit(10),
      supabase
        .from('patients')
        .select('id, full_name, patient_number, chief_complaint, created_at, age, gender')
        .eq('clinic_id', ctx.clinicId)
        .is('erased_at', null)
        .order('created_at', { ascending: false })
        .limit(15),
    ])

    totalPatients = pCount ?? 0
    todaysConsultations = todayCount ?? 0
    thisWeekConsultations = weekCount ?? 0
    pendingReviews = pendingCount ?? 0

    if (consultations) {
      recentConsultations = consultations.map((c: any) => ({
        id: c.id,
        patient_id: c.patient_id,
        status: c.status,
        chief_complaint: c.chief_complaint,
        diagnosis_name: c.diagnosis_name,
        diagnosis_code: c.diagnosis_code,
        consultation_date: c.consultation_date,
        patient_name: c.patients?.full_name || 'Anonymous Patient',
      }))
    }

    if (queueData) {
      queuePatients = queueData.map((p: any) => ({
        id: p.id,
        patient_number: p.patient_number || 1,
        queue_token: formatQueueToken(p.patient_number || 1),
        full_name: p.full_name || 'Anonymous Patient',
        chief_complaint: p.chief_complaint || 'General Consultation',
        age: p.age,
        gender: p.gender,
        created_at: p.created_at,
        status: 'Waiting',
      }))
    }
  } catch (err) {
    errorMsg = err instanceof Error ? err.message : 'Could not load dashboard metrics'
  }

  return (
    <div className="p-6 lg:p-10 space-y-8 max-w-7xl mx-auto">
      {/* Top Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Doctor Dashboard</h1>
          <p className="text-slate-400 text-sm mt-1">
            Real-time ENT Scribe workflow, patient overview, and pending reviews.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/intake-links"
            className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition"
          >
            Intake Links
          </Link>
          <Link
            href="/patients"
            className="px-4 py-2 text-sm font-medium rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 transition"
          >
            Patients
          </Link>
          <Link
            href="/consultations/new"
            className="px-4 py-2 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-2"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            New Consultation
          </Link>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm">
          {errorMsg}
        </div>
      )}

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <StatCard
          label="Total Patients"
          value={totalPatients}
          subtitle="Registered in clinic"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          }
        />
        <StatCard
          label="Today's Consultations"
          value={todaysConsultations}
          subtitle="Encounters today"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          }
        />
        <StatCard
          label="This Week"
          value={thisWeekConsultations}
          subtitle="Last 7 days"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="20" x2="18" y2="10" />
              <line x1="12" y1="20" x2="12" y2="4" />
              <line x1="6" y1="20" x2="6" y2="14" />
            </svg>
          }
        />
        <StatCard
          label="Pending Reviews"
          value={pendingReviews}
          subtitle="Awaiting doctor sign-off"
          icon={
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          }
        />
      </div>

      {/* Live Auto-refresher */}
      <QueueLiveRefresher intervalMs={5000} />

      {/* Today's Queue Section */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 backdrop-blur space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-3 w-3">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
            </span>
            <h2 className="text-lg font-semibold text-white">Today&apos;s Queue</h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 font-mono font-semibold border border-blue-500/20">
              {queuePatients.length} Waiting
            </span>
          </div>
          <Link
            href="/patients/new"
            className="text-xs font-medium text-blue-400 hover:text-blue-300 transition"
          >
            + New Walk-in Patient
          </Link>
        </div>

        {queuePatients.length === 0 ? (
          <div className="text-center py-10 border border-dashed border-slate-800 rounded-xl space-y-2">
            <p className="text-sm font-medium text-slate-300">No patients currently in queue</p>
            <p className="text-xs text-slate-500">Share your Patient Intake Link or register a walk-in patient to see them appear here.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Token</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Chief Complaint / Intake</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {queuePatients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-400">
                      <span className="bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-md">
                        {p.queue_token}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-200">
                      <Link href={`/patients/${p.id}`} className="hover:underline hover:text-blue-400">
                        {p.full_name}
                      </Link>
                      <div className="text-xs text-slate-400 font-normal">
                        {[p.age && `${p.age}Y`, p.gender].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300 max-w-xs truncate">
                      {p.chief_complaint}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
                        Waiting
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <Link
                        href={`/consultations/new?patient_id=${p.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500 shadow-sm shadow-blue-900/30 transition"
                      >
                        Start Consultation
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Consultations Section */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 backdrop-blur space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Recent Consultations</h2>
            <p className="text-xs text-slate-400">Latest consultations in your active clinic</p>
          </div>
          <Link
            href="/consultations"
            className="text-xs font-medium text-blue-400 hover:text-blue-300 transition"
          >
            View all consultations &rarr;
          </Link>
        </div>

        {recentConsultations.length === 0 ? (
          <div className="text-center py-12 border border-dashed border-slate-800 rounded-xl space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-500">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <p className="text-sm font-medium text-slate-300">No consultations recorded yet</p>
            <p className="text-xs text-slate-500">Start a new consultation to record voice audio and extract clinical notes.</p>
            <Link
              href="/consultations/new"
              className="inline-block text-xs font-medium px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition"
            >
              Start First Consultation
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Chief Complaint / Diagnosis</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentConsultations.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-800/40 transition">
                    <td className="py-3.5 px-4 font-medium text-slate-200">
                      <Link href={`/patients/${c.patient_id}`} className="hover:underline hover:text-blue-400">
                        {c.patient_name}
                      </Link>
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">
                      {c.diagnosis_name ? (
                        <span>
                          {c.diagnosis_name}{' '}
                          {c.diagnosis_code && (
                            <span className="font-mono text-xs text-blue-400">({c.diagnosis_code})</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-400 italic">{c.chief_complaint || 'No complaint listed'}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-400">
                      {new Date(c.consultation_date).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusIndicator status={c.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <Link
                        href={`/consultations/${c.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                      >
                        Open
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
