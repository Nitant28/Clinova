import { createClient } from '@/lib/db/supabase/server'
import { generateIntakeToken } from '@/lib/db/intake'
import { getAuthorizedClinicContext } from '@/lib/security/auth'
import { formatDate } from '@/lib/utils'
import { revalidatePath } from 'next/cache'
import { CopyLinkButton } from './CopyLinkButton'

export const dynamic = 'force-dynamic'

async function createIntakeLink() {
  'use server'
  const ctx = await getAuthorizedClinicContext()
  const supabase = await createClient()
  const token = generateIntakeToken()
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString()

  const { error } = await supabase.from('patient_intake_links').insert({
    token,
    clinic_id: ctx.clinicId,
    doctor_id: ctx.userId,
    is_active: true,
    expires_at: expiresAt,
  })

  if (error) {
    throw new Error(error.message)
  }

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

  return (
    <div className="p-6 lg:p-10 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Patient Intake Links</h1>
          <p className="text-slate-400 text-sm mt-1">
            Share these links with patients so they can self-register before their appointment.
            Each link is a unique, clinic-scoped token — not a credential.
          </p>
        </div>
        <form action={createIntakeLink}>
          <button type="submit" className="px-4 py-2 text-sm font-medium rounded-xl bg-blue-600 text-white hover:bg-blue-500 shadow-md shadow-blue-900/30 transition flex items-center gap-2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="12" y1="5" x2="12" y2="19"/>
              <line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Generate New Link
          </button>
        </form>
      </div>

      {/* Info Banner */}
      <div className="rounded-xl border border-blue-500/20 bg-blue-950/20 p-4 flex items-start gap-3">
        <svg className="text-blue-400 mt-0.5 flex-shrink-0" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        <p className="text-blue-300 text-xs leading-relaxed">
          Share the patient intake link via WhatsApp, SMS, or email. Patients fill in their chief complaint and basic info.
          Their data is instantly visible to you in the Patients list for the next consultation.
          <strong className="text-blue-200"> Links expire after 30 days and can be revoked at any time.</strong>
        </p>
      </div>

      {!links || links.length === 0 ? (
        <div className="text-center py-20 rounded-2xl border border-dashed border-slate-800 bg-slate-900/60">
          <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-500 mb-4">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
            </svg>
          </div>
          <p className="text-sm font-medium text-slate-200">No intake links generated yet</p>
          <p className="mt-1 text-xs text-slate-500">Click &quot;Generate New Link&quot; to create your first patient intake token.</p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 overflow-hidden backdrop-blur">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs uppercase tracking-wider text-slate-400 bg-slate-800/30">
                  <th className="py-3.5 px-6">Patient Link</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Expires</th>
                  <th className="py-3.5 px-4">Created</th>
                  <th className="py-3.5 px-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {links.map((link) => {
                  const expired = link.expires_at ? new Date(link.expires_at) < new Date() : false
                  const active = link.is_active && !expired
                  return (
                    <tr key={link.id} className="hover:bg-slate-800/40 transition">
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-slate-300 bg-slate-800 px-2 py-1 rounded border border-slate-700">
                            /patient/start/{link.token}
                          </span>
                        </div>
                      </td>
                      <td className="py-4 px-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider ${
                          active
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                            : !link.is_active
                            ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        }`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-400' : 'bg-rose-400'}`}/>
                          {!link.is_active ? 'Revoked' : expired ? 'Expired' : 'Active'}
                        </span>
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-400">
                        {link.expires_at ? formatDate(link.expires_at) : 'Never'}
                      </td>
                      <td className="py-4 px-4 text-xs text-slate-400">
                        {link.created_at ? formatDate(link.created_at) : '—'}
                      </td>
                      <td className="py-4 px-6 text-right">
                        {active && <CopyLinkButton token={link.token} />}
                        {!active && (
                          <span className="text-xs text-slate-600 italic">Inactive</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
