'use client'

import { useRef, useState } from 'react'
import { cn } from '@/lib/utils'

type FileState = {
  file: File
  previewUrl: string
  status: 'pending' | 'uploading' | 'done' | 'error'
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
}

export default function MediaUpload({ patientId, consultationId, onUploaded }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<FileState[]>([])
  const [uploading, setUploading] = useState(false)

  function addFiles(list: FileList | null) {
    if (!list) return
    const next: FileState[] = Array.from(list).map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      status: 'pending',
    }))
    setFiles((prev) => [...prev, ...next])
  }

  function removeFile(index: number) {
    setFiles((prev) => {
      URL.revokeObjectURL(prev[index].previewUrl)
      return prev.filter((_, i) => i !== index)
    })
  }

  async function uploadAll() {
    const pendingIdx = files.map((f, i) => (f.status === 'pending' || f.status === 'error' ? i : -1)).filter((i) => i >= 0)
    if (!pendingIdx.length) return
    setUploading(true)
    const confirmed: Uploaded[] = []

    for (const i of pendingIdx) {
      setFiles((prev) => prev.map((f, idx) => (idx === i ? { ...f, status: 'uploading', error: undefined } : f)))
      const form = new FormData()
      form.append('files', files[i].file)
      if (consultationId) form.append('consultationId', consultationId)
      try {
        const res = await fetch(`/api/patients/${patientId}/media`, { method: 'POST', body: form })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.error || 'Upload failed')
        const item = json.media?.[0]
        setFiles((prev) => prev.map((f, idx) => (idx === i ? { ...f, status: 'done' } : f)))
        if (item) confirmed.push(item)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Upload failed'
        setFiles((prev) => prev.map((f, idx) => (idx === i ? { ...f, status: 'error', error: message } : f)))
      }
    }

    setUploading(false)
    if (confirmed.length) onUploaded?.(confirmed)
  }

  const retryCount = files.filter((f) => f.status === 'pending' || f.status === 'error').length

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary text-xs" onClick={() => fileRef.current?.click()}>
          Choose files
        </button>
        <button type="button" className="btn-secondary text-xs" onClick={() => cameraRef.current?.click()}>
          Capture photo or video
        </button>
      </div>
      <p className="text-[11px] text-muted">JPEG, PNG, WEBP, PDF up to 15 MB. MP4/MOV/WEBM up to 50 MB. Camera is requested only when you tap Capture.</p>

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm"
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

      {files.length > 0 && (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {files.map((f, i) => (
            <div key={`${f.file.name}-${i}`} className="relative aspect-square overflow-hidden rounded-lg border border-line bg-surface-raised">
              {f.file.type.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.previewUrl} alt="" className="h-full w-full object-cover" />
              ) : f.file.type.startsWith('video/') ? (
                <video src={f.previewUrl} className="h-full w-full object-cover" muted />
              ) : (
                <div className="flex h-full items-center justify-center text-[10px] text-muted">PDF</div>
              )}
              {f.status === 'uploading' && (
                <div className="absolute inset-0 flex items-center justify-center bg-white/70 text-[10px] font-semibold">Uploading…</div>
              )}
              {f.status === 'error' && (
                <div className="absolute inset-0 flex items-end bg-red-500/20 p-1">
                  <span className="line-clamp-2 text-[10px] text-red-800">{f.error}</span>
                </div>
              )}
              {(f.status === 'pending' || f.status === 'error') && (
                <button type="button" onClick={() => removeFile(i)} className="absolute right-1 top-1 rounded-full bg-black/70 px-1.5 text-[10px] text-white">
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {retryCount > 0 && (
        <button type="button" onClick={uploadAll} disabled={uploading} className={cn('btn-primary w-full text-sm', uploading && 'opacity-70')}>
          {uploading ? 'Uploading…' : `Upload ${retryCount} file${retryCount === 1 ? '' : 's'}`}
        </button>
      )}
    </div>
  )
}
