'use client'

import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { ui } from '@/components/ui/clinical-theme'
import { uploadDoctorFile } from '@/lib/media/browser-upload'

type FileState = {
  key: string
  file: File
  previewUrl: string
  status: 'uploading' | 'done' | 'error'
  error?: string
}

type Uploaded = {
  id: string
  fileName: string
  mimeType: string
  source: 'doctor'
}

type Props = {
  patientId: string
  consultationId?: string
  onUploaded?: (items: Uploaded[]) => void
  disabled?: boolean
}

const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm'

/**
 * Doctor uploads for a patient/consultation. Each file starts uploading as soon as it is chosen
 * (server validates type, size, content and video duration; large files go straight to private
 * storage via a signed URL). Failed files keep their preview and can be retried or discarded.
 */
export default function MediaUpload({ patientId, consultationId, onUploaded, disabled }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<FileState[]>([])
  const urlsRef = useRef<string[]>([])

  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), [])

  async function uploadOne(entry: FileState) {
    setFiles((prev) => prev.map((f) => (f.key === entry.key ? { ...f, status: 'uploading', error: undefined } : f)))
    try {
      const item = await uploadDoctorFile({ patientId, consultationId, file: entry.file })
      setFiles((prev) => prev.map((f) => (f.key === entry.key ? { ...f, status: 'done' } : f)))
      onUploaded?.([item])
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed'
      setFiles((prev) => prev.map((f) => (f.key === entry.key ? { ...f, status: 'error', error: message } : f)))
    }
  }

  function addFiles(list: FileList | null) {
    if (!list?.length) return
    const next: FileState[] = Array.from(list).map((file) => {
      const previewUrl = URL.createObjectURL(file)
      urlsRef.current.push(previewUrl)
      return { key: `${file.name}-${file.size}-${globalThis.crypto.randomUUID()}`, file, previewUrl, status: 'uploading' }
    })
    setFiles((prev) => [...prev, ...next])
    next.forEach((entry) => void uploadOne(entry))
  }

  function discard(entry: FileState) {
    URL.revokeObjectURL(entry.previewUrl)
    setFiles((prev) => prev.filter((f) => f.key !== entry.key))
  }

  const inProgress = files.filter((f) => f.status === 'uploading').length
  const visible = files.filter((f) => f.status !== 'done')

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ui.btnSecondary} onClick={() => fileRef.current?.click()} disabled={disabled}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
          Upload photos / videos
        </button>
        <button type="button" className={ui.btnSecondary} onClick={() => cameraRef.current?.click()} disabled={disabled}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
          Capture with camera
        </button>
      </div>
      <p className="text-[11px] text-muted">
        JPEG, PNG, WEBP, PDF up to 15 MB · MP4/MOV/WEBM up to 50 MB and 3 minutes. Stored privately for this clinic only.
      </p>
      {inProgress > 0 && (
        <p className="text-xs font-medium text-brand-700" role="status">
          Uploading {inProgress} file{inProgress === 1 ? '' : 's'}… you can keep working.
        </p>
      )}

      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files)
          e.target.value = ''
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*,video/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          addFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {visible.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {visible.map((f) => (
            <li key={f.key} className="relative aspect-square overflow-hidden rounded-lg border border-line bg-surface-raised">
              {f.file.type.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.previewUrl} alt={f.file.name} className="h-full w-full object-cover" />
              ) : f.file.type.startsWith('video/') ? (
                <video src={f.previewUrl} className="h-full w-full object-cover" muted />
              ) : (
                <div className="flex h-full items-center justify-center text-[10px] font-medium text-muted">PDF</div>
              )}
              {f.status === 'uploading' && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/80 text-[10px] font-semibold text-brand-700 backdrop-blur-sm">
                  Uploading…
                </div>
              )}
              {f.status === 'error' && (
                <div className="absolute inset-0 flex flex-col justify-end gap-1 bg-rose-950/70 p-1.5">
                  <span className="line-clamp-3 text-[10px] font-medium text-rose-700">{f.error}</span>
                  <div className="flex gap-1">
                    <button type="button" className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-ink-soft shadow-sm ring-1 ring-line" onClick={() => uploadOne(f)}>
                      Retry
                    </button>
                    <button type="button" className={cn('rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-ink-soft shadow-sm ring-1 ring-line')} onClick={() => discard(f)}>
                      Discard
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
