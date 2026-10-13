import Link from 'next/link'
import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDate } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function MediaPage({
  searchParams,
}: {
  searchParams: { category?: string }
}) {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const categoryFilter = searchParams.category ?? 'all'

  const { data: rows, error } = await supabase
    .from('patient_media')
    .select('id, file_name, mime_type, file_size, document_type, created_at, patient_id, patients(full_name, patient_number)')
    .eq('clinic_id', ctx.clinicId)
    .order('created_at', { ascending: false })

  const documents = (error || !rows) ? [] : rows.filter((doc: { document_type?: string }) => {
    if (categoryFilter === 'all') return true
    return doc.document_type === categoryFilter
  })

  return (
    <div className="page space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">Media & Documents Vault</h1>
          <p className="page-subtitle">Uploaded clinical images, otoscopy scans, lab reports, and examination attachments.</p>
        </div>
        <Link href="/consultations/new" className="btn-primary text-xs sm:text-sm">
          + Add Media Attachment
        </Link>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {[
          { key: 'all', label: 'All Documents' },
          { key: 'clinical_image', label: 'Clinical images' },
          { key: 'report', label: 'Reports' },
          { key: 'scan', label: 'Scans' },
        ].map((tab) => (
          <Link
            key={tab.key}
            href={tab.key === 'all' ? '/media' : `/media?category=${tab.key}`}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              categoryFilter === tab.key
                ? 'bg-brand-800 text-white font-semibold'
                : 'bg-surface-raised text-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {error ? (
        <div className="card p-6">
          <p className="text-sm font-medium text-ink">Unable to load media</p>
          <p className="mt-1 text-sm text-muted">Clinical documents could not be retrieved right now.</p>
        </div>
      ) : documents.length === 0 ? (
        <div className="card flex flex-col items-center justify-center py-16 text-center">
          <p className="text-sm font-medium text-ink">No clinical media yet</p>
          <p className="mt-1 text-xs text-muted">Permanent images and reports appear here. Raw consultation audio is never stored.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {documents.map((doc: any) => {
            const patient = Array.isArray(doc.patients) ? doc.patients[0] : doc.patients
            return (
              <div key={doc.id} className="card p-5 flex items-start gap-4 hover:border-brand-300 transition-colors">
                <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-xl bg-brand-50 text-sm font-semibold text-brand-800">
                  {(doc.document_type || 'file').slice(0, 3).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-ink truncate">{doc.file_name || 'Clinical file'}</h3>
                  <p className="text-xs text-muted mt-0.5">
                    Patient: <span className="font-medium text-ink">{patient?.full_name ?? '—'}</span>
                    {patient?.patient_number ? ` #${patient.patient_number}` : ''}
                  </p>
                  <div className="mt-2 flex items-center gap-3 text-[11px] text-muted">
                    <span>{doc.mime_type || 'file'}</span>
                    <span>·</span>
                    <span>{doc.created_at ? formatDate(doc.created_at) : '—'}</span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
