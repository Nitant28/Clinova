'use client'

import { useEffect, useState } from 'react'

export type ClinicalMediaItem = {
  id: string
  file_name?: string | null
  mime_type?: string | null
  document_type?: string | null
  source?: string | null
  created_at?: string | null
}

/** Media is always fetched through /api/media/[id], which re-checks clinic membership on every request. */
export default function MediaGallery({ media }: { media: ClinicalMediaItem[] }) {
  const [lightbox, setLightbox] = useState<ClinicalMediaItem | null>(null)

  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setLightbox(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  if (!media.length) {
    return <p className="text-xs text-muted">No clinical media yet.</p>
  }

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {media.map((m) => {
          const src = `/api/media/${m.id}`
          const mime = m.mime_type || ''
          const isImage = mime.startsWith('image/')
          const isVideo = mime.startsWith('video/')
          const fromPatient = m.source === 'patient_intake'
          return (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => setLightbox(m)}
                className="w-full overflow-hidden rounded-xl border border-line bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/15"
              >
                {isImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={src} alt={m.file_name || 'Clinical image'} className="h-28 w-full bg-surface-raised object-cover" loading="lazy" />
                ) : isVideo ? (
                  <div className="flex h-28 items-center justify-center bg-brand-50 text-xs font-medium text-brand-700">▶ Video</div>
                ) : (
                  <div className="flex h-28 items-center justify-center bg-surface-raised text-xs font-medium text-muted">PDF</div>
                )}
                <div className="space-y-0.5 px-2 py-1.5">
                  <p className="truncate text-[11px] font-medium text-ink">{m.file_name || 'Attachment'}</p>
                  <p className="text-[10px] text-muted">
                    {fromPatient ? 'Patient intake' : 'Doctor added'}
                    {m.created_at ? ` · ${new Date(m.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
                  </p>
                </div>
              </button>
            </li>
          )
        })}
      </ul>

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.file_name || 'Clinical media'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <div className="max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
            {(lightbox.mime_type || '').startsWith('image/') ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/media/${lightbox.id}`} alt={lightbox.file_name || ''} className="max-h-[85vh] max-w-[85vw] rounded-lg object-contain" />
            ) : (lightbox.mime_type || '').startsWith('video/') ? (
              <video src={`/api/media/${lightbox.id}`} controls className="max-h-[85vh] max-w-[85vw] rounded-lg" />
            ) : (
              <iframe src={`/api/media/${lightbox.id}`} title="PDF" className="h-[85vh] w-[80vw] rounded-lg bg-white" />
            )}
            <div className="mt-2 flex items-center justify-center gap-3 text-xs text-white/70">
              <span>{lightbox.file_name}</span>
              <button type="button" className="rounded bg-white/10 px-2 py-0.5 text-white" onClick={() => setLightbox(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
