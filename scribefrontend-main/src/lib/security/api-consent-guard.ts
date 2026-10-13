import { NextResponse } from 'next/server'
import { createClient } from '@/lib/db/supabase/server'
import { hasActiveConsent } from '@/features/consent/services/consent'
import type { ConsentPurpose } from '@/types/database'

type GuardOk = {
  ok: true
  supabase: Awaited<ReturnType<typeof createClient>>
  userId: string
}

type GuardFail = {
  ok: false
  response: NextResponse
}

export async function guardAiConsent(
  patientId: unknown,
  purpose: ConsentPurpose,
): Promise<GuardOk | GuardFail> {
  try {
    if (typeof patientId !== 'string' || !patientId.trim()) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'patientId is required' }, { status: 400 }),
      }
    }

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      }
    }
    const userId = user.id

    const allowed = await hasActiveConsent(supabase, patientId, purpose)
    if (!allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Active consent is required for AI processing' },
          { status: 403 },
        ),
      }
    }

    return { ok: true, supabase, userId }
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authorization failed' }, { status: 500 }),
    }
  }
}
