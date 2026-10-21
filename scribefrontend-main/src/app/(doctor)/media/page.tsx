import { createClient } from '@/lib/db/supabase/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { MEDIA_TABS, MediaView, type MediaData, type MediaTab } from './MediaView'

export const dynamic = 'force-dynamic'

const LIMIT = 120

export default async function MediaPage({ searchParams }: { searchParams: { type?: string } }) {
  const tab = (MEDIA_TABS.some((t) => t.key === searchParams.type) ? searchParams.type : 'all') as MediaTab
  const data: MediaData = { rows: [], tab, error: null, limited: false }

  try {
    const ctx = await getAuthorizedClinicContext()
    const supabase = await createClient()
    let query = supabase
      .from('patient_media')
      .select('id, file_name, mime_type, file_size, source, created_at, patient_id, patients(full_name, patient_number)')
      .eq('clinic_id', ctx.clinicId)
      .order('created_at', { ascending: false })
      .limit(LIMIT)

    if (tab === 'images') query = query.like('mime_type', 'image/%')
    if (tab === 'videos') query = query.like('mime_type', 'video/%')
    if (tab === 'documents') query = query.eq('mime_type', 'application/pdf')

    const { data: rows, error } = await query
    if (error) throw new Error('Clinical files could not be retrieved right now.')
    data.limited = (rows?.length ?? 0) >= LIMIT
    data.rows = (rows ?? []).map((r: Record<string, unknown>) => {
      const p = (Array.isArray(r.patients) ? r.patients[0] : r.patients) as { full_name?: string; patient_number?: number } | null
      return {
        id: r.id as string,
        file_name: (r.file_name as string | null) ?? null,
        mime_type: (r.mime_type as string | null) ?? null,
        file_size: (r.file_size as number | null) ?? null,
        source: (r.source as string | null) ?? null,
        created_at: (r.created_at as string | null) ?? null,
        patient_id: r.patient_id as string,
        patient_name: p?.full_name || 'Unnamed patient',
        patient_number: p?.patient_number ?? null,
      }
    })
  } catch (err) {
    data.error = err instanceof Error ? err.message : 'Clinical files could not be retrieved right now.'
  }

  return <MediaView {...data} />
}
