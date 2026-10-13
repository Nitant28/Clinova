'use client'

import { useState } from 'react'
import MediaGallery, { type ClinicalMediaItem } from '@/features/documents/components/MediaGallery'
import MediaUpload from '@/features/documents/components/MediaUpload'

export default function ClinicalMediaPanel({
  patientId,
  consultationId,
  initialMedia,
}: {
  patientId: string
  consultationId?: string
  initialMedia: ClinicalMediaItem[]
}) {
  const [items, setItems] = useState(initialMedia)

  return (
    <div className="space-y-4">
      <MediaGallery media={items} />
      <MediaUpload
        patientId={patientId}
        consultationId={consultationId}
        onUploaded={(uploaded) => {
          setItems((prev) => [
            ...uploaded.map((u) => ({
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
    </div>
  )
}
