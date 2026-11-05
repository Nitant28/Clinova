'use client'

import React, { useState } from 'react'
import { useRouter } from 'next/navigation'
import { BadgeCheck, Check, Copy, KeyRound, Loader2, Mail, Pencil, RefreshCw, X } from 'lucide-react'
import { normalizeRegistrationNumber, REGISTRATION_PLACEHOLDER } from '@/features/auth/registration-number'
import { Avatar } from '@/components/ui/Avatar'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'

export interface DoctorMember {
  role: string
  created_at: string
  profiles?: {
    id: string
    full_name: string | null
    email: string
    account_status: string | null
    platform_role: string | null
    registration_number?: string | null
  } | null
  clinics?: {
    id: string
    name: string
  } | null
}

export interface PendingInvitation {
  id: string
  email: string
  role: string
  status: string
  created_at: string
  expires_at: string
  clinics?: {
    id: string
    name: string
  } | null
}

interface Props {
  members: DoctorMember[]
  pendingInvitations: PendingInvitation[]
}

export default function DoctorsTable({ members, pendingInvitations }: Props) {
  const [sendingResetFor, setSendingResetFor] = useState<string | null>(null)
  const [resendingId, setResendingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string; link?: string } | null>(null)

  // Admins never set or see passwords: this emails the doctor a one-time self-service reset link.
  async function handleSendReset(email: string) {
    if (!window.confirm(`Send a password reset email to ${email}?`)) return
    setSendingResetFor(email)
    setBanner(null)
    try {
      const res = await fetch('/api/admin/doctors/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send reset email')
      setBanner({ type: 'success', message: data.message || `Reset email sent to ${email}.` })
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Could not send reset email' })
    } finally {
      setSendingResetFor(null)
    }
  }

  async function handleResendInvitation(inv: PendingInvitation) {
    setResendingId(inv.id)
    setBanner(null)

    try {
      const res = await fetch('/api/admin/invitations/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitationId: inv.id }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to resend invitation')
      }

      const fullUrl = `${window.location.origin}${data.inviteUrl}`
      try {
        await navigator.clipboard.writeText(fullUrl)
      } catch {}

      setBanner({
        type: 'success',
        message: `New single-use link for ${inv.email} (previous link no longer works). Copied to clipboard — share it securely.`,
        link: fullUrl,
      })
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: err.message || 'Could not resend invitation',
      })
    } finally {
      setResendingId(null)
    }
  }

  const totalDoctors = members.length + pendingInvitations.length

  return (
    <div>
      {banner && <ResultBanner banner={banner} onDismiss={() => setBanner(null)} />}

      {totalDoctors === 0 ? (
        <EmptyState
          icon={<Mail className="h-5 w-5" aria-hidden />}
          title="No clinicians yet"
          description="Invite your first clinician to a clinic to get started."
        />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Member</th>
                <th>Clinic</th>
                <th>Role</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member, idx) => {
                const profile = member.profiles || null
                const clinic = member.clinics || null
                const email = profile?.email || ''
                const name = profile?.full_name || email.split('@')[0] || 'Doctor'
                const status = profile?.account_status || 'active'

                return (
                  <tr key={`member-${profile?.id || idx}-${clinic?.id ?? ''}`}>
                    <td>
                      <div className="flex items-center gap-3">
                        <Avatar name={name} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 truncate font-medium text-ink">
                            {name}
                            {profile?.platform_role === 'super_admin' && <span className="badge-violet">Super admin</span>}
                          </p>
                          <p className="truncate text-xs text-muted">{email}</p>
                          {member.role === 'doctor' && profile?.id && profile.platform_role !== 'super_admin' && (
                            <RegistrationNumber userId={profile.id} value={profile.registration_number ?? null} onSaved={(message) => setBanner({ type: 'success', message })} />
                          )}
                        </div>
                      </div>
                    </td>
                    <td>{clinic?.name || '—'}</td>
                    <td className="capitalize">{member.role}</td>
                    <td>
                      <StatusPill status={status.toUpperCase()} label={status.charAt(0).toUpperCase() + status.slice(1)} />
                    </td>
                    <td className="text-right">
                      {email && profile?.platform_role !== 'super_admin' && (
                        <button
                          type="button"
                          onClick={() => handleSendReset(email)}
                          disabled={sendingResetFor === email}
                          className="btn-secondary btn-sm"
                          title="Email the clinician a one-time link to set a new password"
                        >
                          <KeyRound className="h-3.5 w-3.5" aria-hidden />
                          {sendingResetFor === email ? 'Sending…' : 'Send reset email'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}

              {pendingInvitations.map((inv) => {
                const clinic = inv.clinics || null
                const isResending = resendingId === inv.id

                return (
                  <tr key={`inv-${inv.id}`}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600 ring-2 ring-white">
                          <Mail className="h-4 w-4" aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{inv.email}</p>
                          <p className="text-xs text-muted">Invited {new Date(inv.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                        </div>
                      </div>
                    </td>
                    <td>{clinic?.name || '—'}</td>
                    <td className="capitalize">{inv.role}</td>
                    <td>
                      <StatusPill status="PENDING" label="Awaiting activation" />
                    </td>
                    <td className="text-right">
                      <button type="button" onClick={() => handleResendInvitation(inv)} disabled={isResending} className="btn-secondary btn-sm">
                        <RefreshCw className={isResending ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} aria-hidden />
                        {isResending ? 'Generating…' : 'New link'}
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * A doctor's medical registration number. The doctor enters it once when they accept their invitation;
 * afterwards only the administrator can correct it, here. "Missing" flags doctors onboarded before it was
 * collected. Edits apply to future reports only — signed reports keep the number they were signed with.
 */
function RegistrationNumber({ userId, value, onSaved }: { userId: string; value: string | null; onSaved: (message: string) => void }) {
  const router = useRouter()
  const [current, setCurrent] = useState(value)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    const reg = normalizeRegistrationNumber(draft, { required: true })
    if (reg.ok === false) {
      setError(reg.error)
      return
    }
    setSaving(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/doctors/registration', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, registrationNumber: reg.value }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Could not save the registration number')
      setCurrent(json.profile?.registration_number ?? reg.value)
      setEditing(false)
      onSaved('Registration number saved. It will be printed on this doctor’s future reports.')
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the registration number')
    } finally {
      setSaving(false)
    }
  }

  if (editing) {
    return (
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center gap-1.5">
          <input
            aria-label="Medical registration number"
            className="input h-8 w-48 font-mono text-xs"
            value={draft}
            maxLength={40}
            placeholder={REGISTRATION_PLACEHOLDER}
            autoFocus
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void save()
              } else if (e.key === 'Escape') {
                setEditing(false)
              }
            }}
          />
          <button type="button" className="btn-primary btn-sm" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : 'Save'}
          </button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setEditing(false)} disabled={saving}>
            Cancel
          </button>
        </div>
        {error && (
          <p className="text-[11px] text-rose-700" role="alert">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <p className="mt-1 flex items-center gap-2 text-[11px]">
      {current ? (
        <span className="inline-flex items-center gap-1 font-mono text-ink-soft">
          <BadgeCheck className="h-3 w-3 text-emerald-600" aria-hidden />
          Reg. No. {current}
        </span>
      ) : (
        <span className="badge-amber">Reg. No. missing</span>
      )}
      <button
        type="button"
        className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-900"
        onClick={() => {
          setDraft(current ?? '')
          setError(null)
          setEditing(true)
        }}
      >
        <Pencil className="h-3 w-3" aria-hidden />
        {current ? 'Edit' : 'Add'}
      </button>
    </p>
  )
}

type Banner = { type: 'success' | 'error'; message: string; link?: string }

export function ResultBanner({ banner, onDismiss }: { banner: Banner; onDismiss: () => void }) {
  const [copied, setCopied] = useState(false)
  const ok = banner.type === 'success'
  return (
    <div
      className={`flex flex-col items-start justify-between gap-3 border-b px-5 py-4 text-sm sm:flex-row sm:items-center sm:px-6 ${
        ok ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'
      }`}
      role={ok ? 'status' : 'alert'}
    >
      <div className="min-w-0 space-y-2">
        <p className="flex items-start gap-2">
          {ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />}
          <span>{banner.message}</span>
        </p>
        {banner.link && (
          <div className="flex max-w-xl items-center gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-xs text-ink-soft">{banner.link}</code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(banner.link!)
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              }}
              className="btn-success btn-sm shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
      </div>
      <button type="button" onClick={onDismiss} className="shrink-0 text-xs font-semibold opacity-70 hover:opacity-100">
        Dismiss
      </button>
    </div>
  )
}
