import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { defaultMediaPipeline, loadAuthorizedMediaRow } from '@/lib/media/pipeline'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(
  _req: Request,
  { params }: { params: { id: string } },
) {
  try {
    const ctx = await getAuthorizedClinicContext()
    const media = await loadAuthorizedMediaRow(ctx.clinicId, params.id)
    if (!media) {
      return NextResponse.json({ error: 'Media attachment not found' }, { status: 404 })
    }
    if (typeof media.storage_path === 'string' && media.storage_path.startsWith('data:')) {
      return NextResponse.json({ error: 'Legacy inline media is no longer served' }, { status: 410 })
    }

    const { store } = defaultMediaPipeline()
    const signedUrl = await store.signedUrl(String(media.storage_path))
    const res = NextResponse.redirect(signedUrl, 302)
    res.headers.set('Cache-Control', 'private, no-store')
    return res
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Media access failed'
    const status = message.startsWith('Unauthorized') || message.startsWith('Forbidden') ? 403 : 500
    return NextResponse.json({ error: message }, { status })
  }
}
