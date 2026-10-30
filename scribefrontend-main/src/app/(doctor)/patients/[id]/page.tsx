import { notFound } from 'next/navigation'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { ReportView } from '@/features/report/components/ReportView'
import { loadRecordView } from '@/features/report/server/record-view'

export const dynamic = 'force-dynamic'

/** Opening a patient shows their complete report directly: latest visit (or ?visit=), all visits, all media. */
export default async function PatientDetailPage({ params, searchParams }: { params: { id: string }; searchParams: { visit?: string } }) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const view = await loadRecordView(supabase, ctx, params.id, searchParams.visit)
  if (!view) notFound()

  return (
    <ReportView
      report={view.report}
      meta={view.meta}
      reportText={view.reportText}
      patient={{ id: view.patient.id, phone: view.patient.phone, email: view.patient.email }}
      checkIn={{ complaint: view.patient.chief_complaint, medications: view.patient.reported_medications, allergies: view.patient.known_allergies }}
      media={view.media}
      visits={view.visits}
      backHref="/patients"
      backLabel="All patients"
    />
  )
}
