'use client'

import React, { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'

interface Invitation {
  id: string
  email: string
  role: string
  status: string
  expires_at: string
  created_at: string
  clinics?: { name: string } | null
}

interface Props {
  initialInvitations: Invitation[]
}

export default function InvitationsTable({ initialInvitations }: Props) {
  const [invitations, setInvitations] = useState<Invitation[]>(initialInvitations)
  const [loadingId, setLoadingId] = useState<string | null>(null)
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string; link?: string } | null>(null)
  const [activatingInv, setActivatingInv] = useState<Invitation | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [activatingLoading, setActivatingLoading] = useState(false)

  function daysUntilExpiry(expires_at: string) {
    const now = new Date()
    const exp = new Date(expires_at)
    const days = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    return days
  }

  async function handleResend(inv: Invitation) {
    setLoadingId(inv.id)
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

      // Attempt automatic copy to clipboard
      try {
        await navigator.clipboard.writeText(fullUrl)
      } catch {}

      setBanner({
        type: 'success',
        message: `Fresh invitation generated for ${inv.email}! Link copied to clipboard.`,
        link: fullUrl,
      })

      // Update expiry locally
      setInvitations((prev) =>
        prev.map((item) =>
          item.id === inv.id
            ? { ...item, status: 'pending', expires_at: data.expiresAt || new Date(Date.now() + 7 * 86400000).toISOString() }
            : item
        )
      )
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: err.message || 'Could not resend invitation',
      })
    } finally {
      setLoadingId(null)
    }
  }

  async function handleDirectActivate(e: React.FormEvent) {
    e.preventDefault()
    if (!activatingInv) return

    setActivatingLoading(true)
    try {
      const res = await fetch('/api/admin/doctors/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: activatingInv.email,
          password: newPassword,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to activate doctor')
      }

      setBanner({
        type: 'success',
        message: `Doctor account for ${activatingInv.email} is now ACTIVE with password: "${newPassword}". They can log in immediately at /login!`,
      })
      setActivatingInv(null)
    } catch (err: any) {
      setBanner({
        type: 'error',
        message: err.message || 'Direct activation failed',
      })
    } finally {
      setActivatingLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Action Result Banner */}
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

      {/* Quick Password Set Modal */}
      {activatingInv && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Directly Activate Doctor Account</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Set a password for <span className="font-semibold text-slate-700">{activatingInv.email}</span> so they can sign in immediately at /login.
                </p>
              </div>
              <button
                onClick={() => setActivatingInv(null)}
                className="text-slate-400 hover:text-slate-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleDirectActivate} className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-700 block mb-1">
                  Doctor Login Password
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
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActivatingInv(null)}
                  className="px-4 py-2 text-xs font-medium rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={activatingLoading}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition disabled:opacity-50"
                >
                  {activatingLoading ? 'Activating…' : 'Set Password & Activate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-line">
          <thead className="bg-surface-raised">
            <tr>
              <th className="py-3.5 pl-6 pr-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Name</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Email</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Role</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Clinic</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Status</th>
              <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Expires</th>
              <th className="pr-6 py-3.5 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line bg-white">
            {invitations.map((inv) => {
              const days = daysUntilExpiry(inv.expires_at)
              const isExpired = inv.status === 'expired' || days <= 0
              const isLoading = loadingId === inv.id

              return (
                <tr key={inv.id} className="hover:bg-surface-raised/80 transition-colors">
                  <td className="py-3.5 pl-6 pr-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-full bg-brand-100 flex items-center justify-center text-brand-700 text-xs font-semibold">
                        {inv.email.substring(0, 2).toUpperCase()}
                      </div>
                      <span className="font-medium text-ink text-sm">{inv.email.split('@')[0]}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-sm text-muted">{inv.email}</td>
                  <td className="px-3 py-3.5">
                    <span className="text-sm capitalize text-ink font-medium">{inv.role}</span>
                  </td>
                  <td className="px-3 py-3.5 text-sm text-muted">{inv.clinics?.name || '—'}</td>
                  <td className="px-3 py-3.5">
                    <Badge variant={
                      inv.status === 'accepted' ? 'green' :
                      inv.status === 'pending' ? 'amber' :
                      inv.status === 'expired' ? 'red' : 'gray'
                    }>
                      <StatusIndicator
                        status={inv.status === 'accepted' ? 'active' : inv.status === 'pending' ? 'waiting' : 'error'}
                        className="mr-1"
                        pulse={inv.status === 'pending'}
                      />
                      <span className="capitalize">{inv.status}</span>
                    </Badge>
                  </td>
                  <td className="px-3 py-3.5 text-sm">
                    {isExpired ? (
                      <span className="text-red-500 text-xs font-medium">Expired</span>
                    ) : (
                      <span className={`text-xs font-medium ${days <= 2 ? 'text-amber-600' : 'text-muted'}`}>
                        {days} day{days !== 1 ? 's' : ''}
                      </span>
                    )}
                  </td>
                  <td className="pr-6 py-3.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => handleResend(inv)}
                        disabled={isLoading}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 border border-brand-200 transition disabled:opacity-50"
                      >
                        {isLoading ? 'Generating…' : 'Resend & Copy Link'}
                      </button>

                      <button
                        onClick={() => {
                          setActivatingInv(inv)
                          setNewPassword('')
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-700 hover:bg-slate-100 border border-slate-200 transition"
                        title="Set password directly"
                      >
                        Set Password
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
