import Link from 'next/link'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDate } from '@/lib/utils'
import ClinicalMediaPanel from '@/features/documents/components/ClinicalMediaPanel'

export const dynamic = 'force-dynamic'

export default async function PatientDetailPage({
  params,
}: {
  params: { id: string }
}) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()

  // 1. Fetch Patient with clinic tenant boundary check
  const { data: patient, error } = await supabase
    .from('patients')
    .select('*')
    .eq('id', params.id)
    .eq('clinic_id', ctx.clinicId)
    .is('erased_at', null)
    .maybeSingle()

  if (error || !patient) {
    notFound()
  }

  // 2. Fetch Consultation History
  const { data: consultations } = await supabase
    .from('consultations')
    .select('id, consultation_date, chief_complaint, diagnosis_name, diagnosis_code, current_medications, status, created_at, note_text')
    .eq('patient_id', patient.id)
    .eq('clinic_id', ctx.clinicId)
    .order('consultation_date', { ascending: false })

  // 3. Fetch Patient Media (Images, PDFs)
  const { data: media } = await supabase
    .from('patient_media')
    .select('id, file_name, file_size, mime_type, document_type, source, created_at')
    .eq('patient_id', patient.id)
    .eq('clinic_id', ctx.clinicId)
    .order('created_at', { ascending: false })

  // 4. Fetch Consents
  const { data: consents } = await supabase
    .from('consents')
    .select('id, consent_type, purpose, status, granted_at, method')
    .eq('patient_id', patient.id)
    .eq('clinic_id', ctx.clinicId)
    .order('granted_at', { ascending: false })

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-8">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/patients"
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 transition"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-white">{patient.full_name}</h1>
              {patient.patient_number && (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-blue-500/10 text-blue-400 font-mono font-bold border border-blue-500/20">
                  Token #{patient.patient_number}
                </span>
              )}
            </div>
            <p className="text-slate-400 text-sm mt-0.5">
              Registered on {patient.created_at ? formatDate(patient.created_at) : 'Recently'}
            </p>
          </div>
        </div>

        <div className="flex gap-3">
          <Link
            href={`/consultations/new?patient_id=${patient.id}`}
            className="px-4 py-2.5 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" x2="12" y1="5" y2="19" />
              <line x1="5" x2="19" y1="12" y2="12" />
            </svg>
            <span>Start Consultation</span>
          </Link>
        </div>
      </div>

      {/* Main Grid: Details & History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Demographics & Intake */}
        <div className="lg:col-span-4 space-y-6">
          {/* Demographics Card */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/60 backdrop-blur space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-3">
              Demographics
            </h2>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">Age:</span>
                <span className="text-slate-200 font-medium">{patient.age ? `${patient.age} years` : 'Not documented'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Gender:</span>
                <span className="text-slate-200 font-medium capitalize">{patient.gender || 'Not documented'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Phone:</span>
                <span className="text-slate-200 font-medium">{patient.phone || 'Not documented'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Email:</span>
                <span className="text-slate-200 font-medium">{patient.email || 'Not documented'}</span>
              </div>
              {patient.preferred_language && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Preferred Language:</span>
                  <span className="text-slate-200 font-medium uppercase">{patient.preferred_language}</span>
                </div>
              )}
            </div>
          </div>

          {/* Intake Symptoms Card */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/60 backdrop-blur space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-3">
              Intake Complaint & Symptoms
            </h2>
            <div>
              <span className="text-xs text-slate-400 font-medium block">Chief Complaint</span>
              <p className="text-sm text-slate-200 mt-1 font-medium bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
                {patient.chief_complaint || 'None provided'}
              </p>
            </div>
            {patient.symptoms_description && (
              <div>
                <span className="text-xs text-slate-400 font-medium block">Patient Description</span>
                <p className="text-xs text-slate-300 mt-1 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80 leading-relaxed">
                  {patient.symptoms_description}
                </p>
              </div>
            )}
            {(patient.symptom_duration || patient.symptom_severity) && (
              <div className="grid grid-cols-2 gap-2 text-xs pt-2">
                <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  <span className="text-slate-500 block">Duration</span>
                  <span className="text-slate-200 font-medium">{patient.symptom_duration || '—'}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800">
                  <span className="text-slate-500 block">Severity</span>
                  <span className="text-slate-200 font-medium">{patient.symptom_severity || '—'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Consents Recorded */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/60 backdrop-blur space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-3">
              Consent Records ({consents?.length || 0})
            </h2>
            {consents && consents.length > 0 ? (
              <div className="space-y-2">
                {consents.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono text-emerald-400 block">{c.consent_type}</span>
                      <span className="text-slate-500 text-[10px]">Method: {c.method || 'Standard'}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 text-[10px] font-semibold border border-emerald-500/20">
                      Granted
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No consents recorded yet.</p>
            )}
          </div>
        </div>

        {/* Right Column: Consultations History & Media */}
        <div className="lg:col-span-8 space-y-6">
          {/* Consultations History */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/60 backdrop-blur space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                Consultation History ({consultations?.length || 0})
              </h2>
              <Link
                href={`/consultations/new?patient_id=${patient.id}`}
                className="text-xs text-blue-400 hover:text-blue-300 font-medium"
              >
                + Start Consultation
              </Link>
            </div>

            {consultations && consultations.length > 0 ? (
              <div className="space-y-3">
                {consultations.map((c) => (
                  <div
                    key={c.id}
                    className="p-4 rounded-xl border border-slate-800 bg-slate-950/60 hover:border-slate-700 transition space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-100 text-sm">
                            {c.diagnosis_name || c.chief_complaint || 'Consultation'}
                          </span>
                          {c.diagnosis_code && (
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
                              {c.diagnosis_code}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-500 mt-0.5 block">
                          {c.consultation_date ? formatDate(c.consultation_date) : 'Recently'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-mono">
                          {c.status}
                        </span>
                        <Link
                          href={`/consultations/${c.id}`}
                          className="px-3 py-1 rounded-lg bg-blue-600/10 text-blue-400 hover:bg-blue-600/20 text-xs font-medium border border-blue-500/20 transition"
                        >
                          Workspace &rarr;
                        </Link>
                      </div>
                    </div>

                    {c.current_medications && (
                      <div className="text-xs text-emerald-300/90 font-mono bg-emerald-950/20 px-3 py-1.5 rounded-lg border border-emerald-900/40">
                        Rx: {c.current_medications}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 rounded-xl border border-dashed border-slate-800">
                <p className="text-sm text-slate-400">No previous consultations for this patient.</p>
                <Link
                  href={`/consultations/new?patient_id=${patient.id}`}
                  className="inline-block mt-3 px-4 py-2 text-xs font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500"
                >
                  Start First Consultation
                </Link>
              </div>
            )}
          </div>

          <div className="p-6 rounded-2xl border border-slate-800 bg-slate-900/60 backdrop-blur space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800 pb-3">
              Patient Media & Documents
            </h2>
            <ClinicalMediaPanel patientId={patient.id} initialMedia={media ?? []} />
          </div>
        </div>
      </div>
    </div>
  )
}
