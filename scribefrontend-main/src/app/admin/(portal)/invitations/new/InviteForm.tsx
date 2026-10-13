'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function InviteForm({ clinics }: { clinics: any[] }) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [doctorName, setDoctorName] = useState('')
  const [targetEmail, setTargetEmail] = useState('')
  const [copied, setCopied] = useState(false)
  const [successLink, setSuccessLink] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)
    setSuccessLink(null)

    const formData = new FormData(event.currentTarget)
    const emailVal = formData.get('email') as string
    const docNameVal = formData.get('doctorName') as string || 'Doctor'
    setTargetEmail(emailVal)
    setDoctorName(docNameVal)

    const data = {
      email: emailVal,
      doctorName: docNameVal,
      clinicId: formData.get('clinicId') as string,
      role: formData.get('role') as string,
      createdBy: 'Super Admin',
    }

    try {
      const res = await fetch('/api/admin/invitations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      const result = await res.json()
      
      if (!res.ok) {
        throw new Error(result.error || 'Failed to generate invitation token')
      }

      setSuccessLink(`${window.location.origin}/invite/${result.invitation.token}`)
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'An error occurred while creating invitation.')
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = () => {
    if (!successLink) return
    navigator.clipboard.writeText(successLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 3000)
  }

  return (
    <div className="space-y-6 max-w-xl mx-auto">
      <div className="flex items-center justify-between border-b border-line pb-4">
        <div>
          <Link href="/admin/invitations" className="text-xs font-semibold text-brand-600 hover:text-brand-800 flex items-center gap-1 mb-1">
            &larr; Back to invitations list
          </Link>
          <h1 className="text-2xl font-bold text-ink">Create Doctor Invitation</h1>
          <p className="text-xs text-muted">Generate secure access token for doctors and clinic staff.</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 text-right">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">Issued By</span>
          <span className="text-xs font-semibold text-amber-950">👑 Super Admin</span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800 flex items-start gap-2">
          <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <div>
            <span className="font-semibold block">Invitation Generation Error</span>
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* SUCCESS MODAL CARD (Matching Panel 5 in Master Architecture) */}
      {successLink && (
        <div className="rounded-2xl bg-white border border-emerald-200 p-6 shadow-xl text-center space-y-5 animate-in fade-in zoom-in duration-200">
          <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold text-xl">
            ✓
          </div>
          <div>
            <h2 className="text-lg font-bold text-ink">Invitation Generated</h2>
            <p className="text-xs text-muted">Share this secure single-use link with the doctor to activate their account.</p>
          </div>

          <div className="bg-surface-raised border border-line rounded-xl p-4 text-left space-y-3 font-sans">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-muted block mb-1">
                Invitation Link
              </label>
              <input
                type="text"
                readOnly
                value={successLink}
                className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-xs font-mono text-ink shadow-inner focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-line">
              <div>
                <span className="text-[10px] text-muted block">Expires In</span>
                <span className="font-semibold text-amber-700">7 days (10 Oct 2026)</span>
              </div>
              <div>
                <span className="text-[10px] text-muted block">Intended Email</span>
                <span className="font-semibold text-ink truncate block">{targetEmail}</span>
              </div>
            </div>

            <div className="text-[11px] text-muted border-t border-line pt-2 flex justify-between">
              <span>Issuer: <strong className="text-amber-800">Super Admin</strong></span>
              <span>Recipient: <strong className="text-ink">{doctorName || 'Doctor'}</strong></span>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-2"
            >
              {copied ? '✓ Link Copied to Clipboard!' : 'Copy Invitation Details'}
            </button>
            <button
              type="button"
              onClick={() => { setSuccessLink(null); setError(null); }}
              className="btn-secondary text-sm py-2.5 px-4"
            >
              Create Another
            </button>
          </div>
        </div>
      )}

      {!successLink && (
        <form onSubmit={handleSubmit} className="bg-white p-6 rounded-2xl shadow-sm border border-line space-y-5">
          <div>
            <label htmlFor="doctorName" className="label">
              Doctor Full Name
            </label>
            <input
              type="text"
              name="doctorName"
              id="doctorName"
              required
              placeholder="e.g. Dr. Priya Sharma"
              className="input"
            />
          </div>

          <div>
            <label htmlFor="email" className="label">
              Doctor Email Address
            </label>
            <input
              type="email"
              name="email"
              id="email"
              required
              placeholder="priya.sharma@clinic.com"
              className="input"
            />
          </div>

          <div>
            <label htmlFor="clinicId" className="label">
              Assigned Clinic
            </label>
            <select
              name="clinicId"
              id="clinicId"
              required
              className="input bg-white"
            >
              <option value="">Select a clinic</option>
              {clinics.map(clinic => (
                <option key={clinic.id} value={clinic.id}>{clinic.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="role" className="label">
              Account Role
            </label>
            <select
              name="role"
              id="role"
              required
              defaultValue="doctor"
              className="input bg-white"
            >
              <option value="doctor">Doctor (Clinical Practitioner)</option>
              <option value="staff">Clinical Staff</option>
              <option value="admin">Clinic Administrator</option>
            </select>
          </div>

          <div className="space-y-2 pt-2 border-t border-line">
            <p className="text-xs text-muted">
              Invitations are <strong>link-based</strong>. MediKiosk does not send email. Copy the generated URL and share it securely. Links expire in 7 days and can be used once.
            </p>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-line">
            <Link
              href="/admin/invitations"
              className="btn-secondary text-sm"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={loading}
              className="btn-primary text-sm shadow-sm"
            >
              {loading ? 'Generating Invitation...' : 'Generate Invitation Link'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
