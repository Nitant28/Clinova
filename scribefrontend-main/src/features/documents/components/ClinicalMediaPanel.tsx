'use client'

import { useEffect, useRef, useState } from 'react'
import MediaGallery, { type ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import MediaUpload from '@/features/documents/components/MediaUpload'

export default function ClinicalMediaPanel({
  patientId,
  consultationId,
  initialMedia,
  readOnly,
  onItemsChange,
}: {
  patientId: string
  consultationId?: string
  initialMedia: ClinicalMediaItem[]
  /** Gallery only (e.g. intake photos preview, finalized consultations). */
  readOnly?: boolean
  /** Lets a parent keep new uploads visible when it shows another panel later (e.g. the next step). */
  onItemsChange?: (items: ClinicalMediaItem[]) => void
}) {
  const [items, setItems] = useState(initialMedia)
  const notify = useRef(onItemsChange)
  notify.current = onItemsChange
  const mounted = useRef(false)

  useEffect(() => {
    if (mounted.current) notify.current?.(items)
    mounted.current = true
  }, [items])

  return (
    <div className="space-y-4">
      <MediaGallery media={items} />
      {!readOnly && (
        <MediaUpload
          patientId={patientId}
          consultationId={consultationId}
          onUploaded={(uploaded) => {
            setItems((prev) => [
              ...uploaded
                .filter((u) => !prev.some((p) => p.id === u.id))
                .map((u) => ({
                  id: u.id,
                  file_name: u.fileName,
                  mime_type: u.mimeType,
                  source: u.source,
                  created_at: new Date().toISOString(),
                })),
              ...prev,
            ])
          }}
        />
      )}
    </div>
  )
}
