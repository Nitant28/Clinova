'use client'

import { useState } from 'react'

export type ClinicalMediaItem = {
  id: string
  file_name?: string | null
  mime_type?: string | null
  document_type?: string | null
  source?: string | null
  created_at?: string | null
}

export default function MediaGallery({ media }: { media: ClinicalMediaItem[] }) {
  const [lightbox, setLightbox] = useState<ClinicalMediaItem | null>(null)
  if (!media.length) {
    return <p className="text-sm text-muted">No clinical media yet.</p>
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {media.map((m) => {
          const src = `/api/media/${m.id}`
          const mime = m.mime_type || ''
          const isImage = mime.startsWith('image/')
          const isVideo = mime.startsWith('video/')
          const fromPatient = m.source === 'patient_intake'
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => setLightbox(m)}
              className="overflow-hidden rounded-xl border border-line bg-white text-left"
            >
              {isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={src} alt="" className="h-32 w-full bg-slate-50 object-cover" loading="lazy" />
              ) : isVideo ? (
                <div className="flex h-32 items-center justify-center bg-slate-900 text-xs text-white">Video</div>
              ) : (
                <div className="flex h-32 items-center justify-center text-xs text-muted">PDF</div>
              )}
              <div className="space-y-0.5 px-2 py-1.5">
                <p className="truncate text-[11px] font-medium text-ink">{m.file_name || 'Attachment'}</p>
                <p className="text-[10px] text-muted">
                  {fromPatient ? 'Patient intake' : 'Doctor added'}
                  {m.created_at ? ` · ${new Date(m.created_at).toLocaleString('en-IN')}` : ''}
                </p>
              </div>
            </button>
          )
        })}
      </div>

      {lightbox && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" onClick={() => setLightbox(null)}>
          <div className="max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
            {(lightbox.mime_type || '').startsWith('image/') ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/media/${lightbox.id}`} alt="" className="max-h-[85vh] max-w-[85vw] rounded-lg object-contain" />
            ) : (lightbox.mime_type || '').startsWith('video/') ? (
              <video src={`/api/media/${lightbox.id}`} controls className="max-h-[85vh] max-w-[85vw] rounded-lg" />
            ) : (
              <iframe src={`/api/media/${lightbox.id}`} title="PDF" className="h-[85vh] w-[80vw] rounded-lg bg-white" />
            )}
            <p className="mt-2 text-center text-xs text-white/70">{lightbox.file_name}</p>
          </div>
        </div>
      )}
    </>
  )
}
