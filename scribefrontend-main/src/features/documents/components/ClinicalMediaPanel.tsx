'use client'

import { useState } from 'react'
import MediaGallery, { type ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import MediaUpload from '@/features/documents/components/MediaUpload'

export default function ClinicalMediaPanel({
  patientId,
  consultationId,
  initialMedia,
  readOnly,
}: {
  patientId: string
  consultationId?: string
  initialMedia: ClinicalMediaItem[]
  /** Gallery only (e.g. intake photos preview, finalized consultations). */
  readOnly?: boolean
}) {
  const [items, setItems] = useState(initialMedia)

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
