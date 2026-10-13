'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'

export default function NewClinicPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError(null)

    const formData = new FormData(event.currentTarget)
    const data = {
      name: formData.get('name') as string,
      code: formData.get('code') as string,
      address: formData.get('address') as string,
      phone: formData.get('phone') as string,
      contactEmail: formData.get('contactEmail') as string,
      plan: formData.get('plan') as string,
      maxDoctors: Number(formData.get('maxDoctors') || 10),
      createdBy: 'Super Admin',
    }

    try {
      const res = await fetch('/api/admin/clinics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })

      if (!res.ok) {
        const result = await res.json()
        throw new Error(result.error || 'Failed to create clinic')
      }

      router.push('/admin/clinics')
      router.refresh()
    } catch (err: any) {
      setError(err.message || 'An error occurred while creating clinic.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between border-b border-line pb-4">
        <div>
          <Link href="/admin/clinics" className="text-xs font-semibold text-brand-600 hover:text-brand-800 flex items-center gap-1 mb-1">
            &larr; Back to clinics list
          </Link>
          <h1 className="text-2xl font-bold text-ink">Onboard New Clinic</h1>
          <p className="text-xs text-muted">Register a new healthcare tenant on the MediKiosk platform.</p>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5 text-right">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 block">Created By</span>
          <span className="text-xs font-semibold text-amber-950">👑 Super Admin</span>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs text-rose-800 flex items-start gap-2">
          <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <div>
            <span className="font-semibold block">Clinic Onboarding Error</span>
            <span>{error}</span>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6 bg-white p-6 rounded-2xl border border-line shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="name" className="label">
              Clinic Full Name
            </label>
            <input
              type="text"
              name="name"
              id="name"
              required
              className="input"
              placeholder="e.g. Sunrise ENT Clinic"
            />
          </div>

          <div>
            <label htmlFor="code" className="label">
              Clinic Code (Unique Identifier)
            </label>
            <input
              type="text"
              name="code"
              id="code"
              required
              className="input uppercase"
              placeholder="e.g. SUNRISE-01"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contactEmail" className="label">
              Clinic Contact Email
            </label>
            <input
              type="email"
              name="contactEmail"
              id="contactEmail"
              placeholder="admin@sunriseent.com"
              className="input"
            />
          </div>

          <div>
            <label htmlFor="phone" className="label">
              Clinic Contact Phone
            </label>
            <input
              type="text"
              name="phone"
              id="phone"
              placeholder="+91 98765 43210"
              className="input"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="plan" className="label">
              Subscription Plan
            </label>
            <select name="plan" id="plan" defaultValue="Professional" className="input bg-white">
              <option value="Free">Free (Community / 1 Doctor)</option>
              <option value="Starter">Starter (Up to 5 Doctors)</option>
              <option value="Professional">Professional (Up to 15 Doctors)</option>
              <option value="Enterprise">Enterprise (Unlimited Capacity)</option>
            </select>
          </div>

          <div>
            <label htmlFor="maxDoctors" className="label">
              Maximum Doctor Seats
            </label>
            <input
              type="number"
              name="maxDoctors"
              id="maxDoctors"
              defaultValue={10}
              min={1}
              max={100}
              className="input"
            />
          </div>
        </div>

        <div>
          <label htmlFor="address" className="label">
            Facility Address & Location
          </label>
          <textarea
            name="address"
            id="address"
            rows={2}
            placeholder="Building name, street, city, state, postal code"
            className="input"
          />
        </div>

        <div className="flex justify-end gap-3 pt-4 border-t border-line">
          <Link
            href="/admin/clinics"
            className="btn-secondary text-sm"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary text-sm shadow-sm"
          >
            {loading ? 'Creating Clinic...' : 'Create Clinic as Super Admin'}
          </button>
        </div>
      </form>
    </div>
  )
}
