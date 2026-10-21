import Link from 'next/link'
import { FileText, Film, Image as ImageIcon, Lock } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'
import { cn } from '@/lib/utils'

export const MEDIA_TABS = [
  { key: 'all', label: 'All files' },
  { key: 'images', label: 'Photos' },
  { key: 'videos', label: 'Videos' },
  { key: 'documents', label: 'Documents' },
] as const

export type MediaTab = (typeof MEDIA_TABS)[number]['key']

export type MediaRow = {
  id: string
  file_name: string | null
  mime_type: string | null
  file_size: number | null
  source: string | null
  created_at: string | null
  patient_id: string
  patient_name: string
  patient_number: number | null
}

export type MediaData = { rows: MediaRow[]; tab: MediaTab; error: string | null; limited: boolean }

function size(bytes: number | null) {
  if (!bytes) return null
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function date(value: string | null) {
  return value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
}

export function MediaView({ rows, tab, error, limited }: MediaData) {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Library"
        title="Media vault"
        description="Clinical photos, videos and documents from intake and consultations. Stored privately; consultation audio is never kept."
        actions={
          <span className="badge-blue">
            <Lock className="h-3 w-3" aria-hidden />
            Private to this clinic
          </span>
        }
      />

      <nav aria-label="File type" className="mb-5 flex gap-1 overflow-x-auto">
        {MEDIA_TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === 'all' ? '/media' : `/media?type=${t.key}`}
            aria-current={tab === t.key ? 'page' : undefined}
            className={cn(
              'whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition',
              tab === t.key ? 'bg-brand-600 text-white shadow-sm' : 'border border-line bg-white text-muted hover:text-ink',
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          {error}
        </div>
      ) : rows.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ImageIcon className="h-5 w-5" />}
            title="No files here yet"
            description="Patients can attach photos at intake, and you can upload them during a consultation."
          />
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {rows.map((m) => {
              const mime = m.mime_type || ''
              const isImage = mime.startsWith('image/')
              const isVideo = mime.startsWith('video/')
              return (
                <li key={m.id} className="card card-hover group overflow-hidden">
                  <a href={`/api/media/${m.id}`} target="_blank" rel="noopener noreferrer" className="block focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15">
                    <div className="relative aspect-[4/3] bg-surface-raised">
                      {isImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/${m.id}`} alt={m.file_name || 'Clinical photo'} loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-subtle">
                          {isVideo ? <Film className="h-8 w-8" aria-hidden /> : <FileText className="h-8 w-8" aria-hidden />}
                        </div>
                      )}
                      <span className="absolute left-2 top-2 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-ink-soft shadow-sm backdrop-blur">
                        {m.source === 'patient_intake' ? 'Intake' : 'Doctor'}
                      </span>
                    </div>
                  </a>
                  <div className="px-3 py-2.5">
                    <p className="truncate text-xs font-semibold text-ink" title={m.file_name ?? undefined}>
                      {m.file_name || 'Clinical file'}
                    </p>
                    <Link href={`/patients/${m.patient_id}`} className="mt-0.5 block truncate text-[11px] text-brand-600 hover:underline">
                      {m.patient_name}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-subtle">{[date(m.created_at), size(m.file_size)].filter(Boolean).join(' · ')}</p>
                  </div>
                </li>
              )
            })}
          </ul>
          {limited && <p className="mt-4 text-center text-xs text-muted">Showing the 120 most recent files. Open a patient chart for their full history.</p>}
        </>
      )}
    </div>
  )
}
