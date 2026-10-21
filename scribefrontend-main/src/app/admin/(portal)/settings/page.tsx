import { requireSuperAdmin } from '@/lib/security/auth'
import { AdminSettingsView } from './AdminSettingsView'

export const dynamic = 'force-dynamic'

const configured = (...names: string[]) => names.some((n) => Boolean(process.env[n]?.trim()))

export default async function AdminSettingsPage() {
  const ctx = await requireSuperAdmin()
  return (
    <AdminSettingsView
      email={ctx.email}
      integrations={[
        { name: 'Supabase service role', description: 'Server-side administrative database access', configured: configured('SUPABASE_SERVICE_ROLE_KEY') },
        { name: 'Sarvam speech-to-text', description: 'Consultation transcription', configured: configured('SARVAM_API_KEY') },
        { name: 'Google Gemini', description: 'History extraction, follow-up questions and summaries', configured: configured('GEMINI_API_KEY', 'GOOGLE_API_KEY') },
        { name: 'Groq', description: 'Fallback for structured AI completions', configured: configured('GROQ_API_KEY') },
      ]}
    />
  )
}
