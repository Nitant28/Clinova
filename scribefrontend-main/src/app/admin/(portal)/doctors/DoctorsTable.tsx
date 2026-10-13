'use client'

import React, { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import Link from 'next/link'

interface DoctorMember {
  role: string
  created_at: string
  profiles?: {
    id: string
    full_name: string | null
    email: string
    account_status: string | null
    platform_role: string | null
  } | null
  clinics?: {
    id: string
    name: string
  } | null
}

interface PendingInvitation {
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
  const [selectedUser, setSelectedUser] = useState<{ email: string; name: string } | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [passwordLoading, setPasswordLoading] = useState(false)
  const [resendingId, setResendingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string; link?: string } | null>(null)

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedUser) return

    setPasswordLoading(true)
    setBanner(null)

    try {
      const res = await fetch('/api/admin/doctors/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: selectedUser.email,
          password: newPassword,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update doctor password')
      }

      setBanner({
        type: 'success',
        message: `Successfully set password for ${selectedUser.email} to "${newPassword}". Doctor can now log in immediately at /login!`,
      })
      setSelectedUser(null)
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: err.message || 'Password update failed',
      })
    } finally {
      setPasswordLoading(false)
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
        message: `Fresh invitation generated for ${inv.email}! Link copied to clipboard.`,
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
    <div className="space-y-4">
      {/* Banner */}
      {banner && (
        <div
          className={`p-4 rounded-xl border text-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-sm ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold">{banner.type === 'success' ? '✓' : '⚠️'}</span>
              <span>{banner.message}</span>
            </div>
            {banner.link && (
              <div className="flex items-center gap-2 text-xs font-mono bg-white/70 p-2 rounded border border-emerald-300 select-all overflow-x-auto max-w-xl">
                <span>{banner.link}</span>
                <button
                  type="button"
                  onClick={() => navigator.clipboard.writeText(banner.link!)}
                  className="px-2 py-0.5 rounded bg-emerald-600 text-white font-sans text-[11px] font-semibold hover:bg-emerald-700 shrink-0"
                >
                  Copy
                </button>
              </div>
            )}
          </div>
          <button
            onClick={() => setBanner(null)}
            className="text-xs font-semibold hover:underline opacity-70 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Password Reset Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Set Doctor Password</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set direct login credentials for <span className="font-semibold text-slate-800">{selectedUser.email}</span>.
                </p>
              </div>
              <button
                onClick={() => setSelectedUser(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleResetPassword} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  New Password
                </label>
                <input
                  type="text"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500"
                  placeholder="e.g. 123456789"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  The doctor will be able to sign in immediately at /login using this password.
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordLoading}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
                >
                  {passwordLoading ? 'Saving…' : 'Save Password & Activate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-line">
          <thead className="bg-surface-raised">
            <tr>
              <th className="py-3.5 pl-6 pr-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">User / Email</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Clinic</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Role</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Status</th>
              <th className="pr-6 py-3.5 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-white">
            {/* Active Members */}
            {members.map((member, idx) => {
              const profile = member.profiles || null
              const clinic = member.clinics || null
              const email = profile?.email || ''
              const name = profile?.full_name || email.split('@')[0] || 'Doctor'

              return (
                <tr key={`member-${profile?.id || idx}`} className="hover:bg-surface-raised/80 transition-colors">
                  <td className="py-3.5 pl-6 pr-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 flex-shrink-0 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 font-semibold text-xs">
                        {name.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-ink text-sm">{name}</div>
                        <div className="text-[11px] text-muted">{email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-sm text-muted">{clinic?.name || '—'}</td>
                  <td className="px-3 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm capitalize text-ink font-medium">{member.role}</span>
                      {profile?.platform_role === 'super_admin' && (
                        <Badge variant="brand">Super Admin</Badge>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <Badge variant={profile?.account_status === 'active' ? 'green' : 'amber'}>
                      <StatusIndicator
                        status={profile?.account_status === 'active' ? 'active' : 'waiting'}
                        className="mr-1"
                      />
                      <span className="capitalize">{profile?.account_status || 'active'}</span>
                    </Badge>
                  </td>
                  <td className="pr-6 py-3.5 text-right">
                    <button
                      onClick={() => {
                        setSelectedUser({ email, name })
                        setNewPassword('')
                      }}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300 transition"
                      title="Set or reset doctor password"
                    >
                      Reset Password
                    </button>
                  </td>
                </tr>
              )
            })}

            {/* Pending Invitations */}
            {pendingInvitations.map((inv) => {
              const clinic = inv.clinics || null
              const isResending = resendingId === inv.id

              return (
                <tr key={`inv-${inv.id}`} className="hover:bg-amber-50/40 transition-colors">
                  <td className="py-3.5 pl-6 pr-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 flex-shrink-0 rounded-full bg-amber-100 flex items-center justify-center text-amber-700 font-semibold text-xs">
                        ✉️
                      </div>
                      <div>
                        <div className="font-semibold text-ink text-sm">{inv.email}</div>
                        <div className="text-[11px] text-muted">Invited on {new Date(inv.created_at).toLocaleDateString()}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-sm text-muted">{clinic?.name || '—'}</td>
                  <td className="px-3 py-3.5">
                    <span className="text-sm capitalize text-ink font-medium">{inv.role}</span>
                  </td>
                  <td className="px-3 py-3.5">
                    <Badge variant="amber">
                      <StatusIndicator status="waiting" className="mr-1" />
                      Pending Activation
                    </Badge>
                  </td>
                  <td className="pr-6 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleResendInvitation(inv)}
                        disabled={isResending}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 border border-brand-200 transition disabled:opacity-50"
                      >
                        {isResending ? 'Generating…' : 'Resend Link'}
                      </button>
                      <button
                        onClick={() => {
                          setSelectedUser({ email: inv.email, name: inv.email.split('@')[0] })
                          setNewPassword('')
                        }}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition"
                      >
                        Set Password
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}

            {totalDoctors === 0 && (
              <tr>
                <td colSpan={5} className="py-16 text-center text-sm text-muted">
                  No doctors or clinical staff found. Click &quot;Invite Doctor&quot; above to onboard your first clinician.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
