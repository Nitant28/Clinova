'use client'

import React, { useState } from 'react'
import { Ban, Mail, RefreshCw } from 'lucide-react'
import { StatusPill } from '@/components/ui/StatusPill'
import { EmptyState } from '@/components/ui/EmptyState'
import { ResultBanner } from '../doctors/DoctorsTable'

export interface Invitation {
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
        message: `New single-use link for ${inv.email} (previous link no longer works). Copied to clipboard — share it securely; no email is sent.`,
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

  async function handleRevoke(inv: Invitation) {
    if (!window.confirm(`Revoke the invitation for ${inv.email}? The link will stop working.`)) return
    setLoadingId(inv.id)
    setBanner(null)
    try {
      const res = await fetch('/api/admin/invitations/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ invitationId: inv.id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not revoke invitation')
      setInvitations((prev) => prev.map((item) => (item.id === inv.id ? { ...item, status: 'cancelled' } : item)))
      setBanner({ type: 'success', message: `Invitation for ${inv.email} revoked.` })
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Could not revoke invitation' })
    } finally {
      setLoadingId(null)
    }
  }

  return (
    <div>
      {banner && <ResultBanner banner={banner} onDismiss={() => setBanner(null)} />}

      {invitations.length === 0 ? (
        <EmptyState icon={<Mail className="h-5 w-5" aria-hidden />} title="No invitations yet" description="Invitations you create appear here with their status." />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Invitee</th>
                <th>Role</th>
                <th>Clinic</th>
                <th>Status</th>
                <th>Expires</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((inv) => {
                const days = daysUntilExpiry(inv.expires_at)
                const isExpired = inv.status === 'expired' || (inv.status === 'pending' && days <= 0)
                const isLoading = loadingId === inv.id
                const status = isExpired ? 'expired' : inv.status

                return (
                  <tr key={inv.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 ring-2 ring-white">
                          <Mail className="h-4 w-4" aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{inv.email}</p>
                          <p className="text-xs text-muted">Created {new Date(inv.created_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                        </div>
                      </div>
                    </td>
                    <td className="capitalize">{inv.role}</td>
                    <td>{inv.clinics?.name || '—'}</td>
                    <td>
                      <StatusPill status={status.toUpperCase()} label={status.charAt(0).toUpperCase() + status.slice(1)} />
                    </td>
                    <td className="whitespace-nowrap">
                      {inv.status !== 'pending' && !isExpired ? (
                        <span className="text-xs text-subtle">—</span>
                      ) : isExpired ? (
                        <span className="text-xs font-medium text-rose-600">Expired</span>
                      ) : (
                        <span className={`text-xs font-medium ${days <= 2 ? 'text-amber-700' : 'text-muted'}`}>
                          in {days} day{days !== 1 ? 's' : ''}
                        </span>
                      )}
                    </td>
                    <td className="text-right">
                      {(inv.status === 'pending' || inv.status === 'expired') && (
                        <div className="flex items-center justify-end gap-2">
                          <button type="button" onClick={() => handleResend(inv)} disabled={isLoading} className="btn-secondary btn-sm">
                            <RefreshCw className={isLoading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} aria-hidden />
                            {isLoading ? 'Working…' : 'New link'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevoke(inv)}
                            disabled={isLoading}
                            className="btn btn-sm border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden />
                            Revoke
                          </button>
                        </div>
                      )}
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
