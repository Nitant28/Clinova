import Link from 'next/link'
import PatientIntakeForm from './PatientIntakeForm'
import { resolveIntakeToken } from '@/lib/db/intake'

export default async function PatientStartPage({ params }: { params: { token: string } }) {
  const resolved = await resolveIntakeToken(params.token)

  if (!resolved) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full text-center space-y-4 p-8 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </div>
          <h1 className="text-xl font-bold">Link Expired or Invalid</h1>
          <p className="text-slate-400 text-sm">
            This patient intake link is no longer active. Please request a new intake link from your clinic receptionist or healthcare provider.
          </p>
        </div>
      </div>
    )
  }

  const clinicName = resolved.clinic?.name || 'MediKiosk Clinic'

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="px-6 py-4 border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-20 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 shadow-md shadow-blue-900/40 text-white font-bold">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
              <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
            </svg>
          </div>
          <div>
            <span className="font-bold text-white text-base tracking-tight block">{clinicName}</span>
            <span className="text-[11px] text-blue-400 font-medium">Digital Kiosk Check-in</span>
          </div>
        </div>
      </header>

      {/* Main Form Container */}
      <div className="flex-1 max-w-lg mx-auto w-full px-4 py-8">
        <PatientIntakeForm token={params.token} clinicName={clinicName} />
      </div>
    </div>
  )
}
