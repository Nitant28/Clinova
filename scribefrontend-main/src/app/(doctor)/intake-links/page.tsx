import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/db/supabase/server'
import { generateIntakeToken } from '@/lib/db/intake'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { IntakeLinksView } from './IntakeLinksView'

export const dynamic = 'force-dynamic'

async function createIntakeLink() {
  'use server'
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const { error } = await supabase.from('patient_intake_links').insert({
    token: generateIntakeToken(),
    clinic_id: ctx.clinicId,
    doctor_id: ctx.userId,
    is_active: true,
    expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(),
  })
  if (error) throw new Error('Could not create the intake link')
  revalidatePath('/intake-links')
}

async function revokeIntakeLink(formData: FormData) {
  'use server'
  const id = String(formData.get('id') || '')
  if (!id) return
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const { error } = await supabase.from('patient_intake_links').update({ is_active: false }).eq('id', id).eq('clinic_id', ctx.clinicId)
  if (error) throw new Error('Could not revoke the intake link')
  revalidatePath('/intake-links')
}

export default async function IntakeLinksPage() {
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const { data: links } = await supabase
    .from('patient_intake_links')
    .select('id, token, is_active, expires_at, created_at')
    .eq('clinic_id', ctx.clinicId)
    .order('created_at', { ascending: false })
    .limit(50)

  return <IntakeLinksView links={links ?? []} now={new Date().toISOString()} createAction={createIntakeLink} revokeAction={revokeIntakeLink} />
}
