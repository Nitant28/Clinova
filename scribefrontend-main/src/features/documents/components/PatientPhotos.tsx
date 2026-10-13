'use client'

type MediaItem = {
  id: string
  file_name: string | null
  mime_type: string | null
  storage_path: string
  document_type?: string | null
  created_at?: string
}

export default function PatientPhotos({
  items,
  emptyLabel = 'No photos uploaded.',
}: {
  items: MediaItem[]
  emptyLabel?: string
}) {
  if (!items.length) {
    return <p className="text-sm text-muted">{emptyLabel}</p>
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((item) => {
        const src = item.id ? `/api/media/${item.id}` : item.storage_path
        const isImage = (item.mime_type ?? '').startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(item.file_name || '')
        return (
          <figure key={item.id} className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
            {isImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={src}
                alt={item.file_name || 'Clinical photo'}
                className="h-36 w-full object-cover bg-slate-50"
                onError={(e) => {
                  // Fallback if direct load fails
                  (e.target as HTMLElement).style.display = 'none'
                }}
              />
            ) : (
              <div className="flex h-36 items-center justify-center text-xs text-muted bg-slate-50">File</div>
            )}
            <figcaption className="truncate px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border-t border-slate-100">
              {item.file_name || 'Photo'}
            </figcaption>
          </figure>
        )
      })}
    </div>
  )
}
