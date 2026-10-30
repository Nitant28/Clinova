import Link from 'next/link'
import { KeyRound, ShieldCheck } from 'lucide-react'
import ProfileForm from '@/features/auth/components/ProfileForm'
import ClinicSwitcher from '@/components/clinic/ClinicSwitcher'
import { PageHeader } from '@/components/ui/PageHeader'

export type SettingsData = {
  userId: string
  fullName: string
  registrationNumber?: string
  email: string
  clinics: Array<{ clinicId: string; name: string; role: string }>
  currentClinicId: string | null
}

export function SettingsView({ userId, fullName, registrationNumber = '', email, clinics, currentClinicId }: SettingsData) {
  return (
    <div className="page-narrow">
      <PageHeader eyebrow="Account" title="Settings" description="Your profile, clinic and security." />
      <div className="space-y-6">
        <ProfileForm userId={userId} initialName={fullName} initialRegistration={registrationNumber} email={email} />
        <ClinicSwitcher clinics={clinics} currentClinicId={currentClinicId} />
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Security</h2>
              <p className="card-subtitle">Passwords are only ever set by you — administrators cannot see or set them.</p>
            </div>
          </div>
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <Link href="/forgot-password" className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 transition hover:border-brand-200 hover:bg-surface-raised">
              <KeyRound className="h-5 w-5 text-brand-600" aria-hidden />
              <span>
                <span className="block text-sm font-semibold text-ink">Change password</span>
                <span className="block text-xs text-muted">We email you a secure one-time link</span>
              </span>
            </Link>
            <Link href="/privacy" className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 transition hover:border-brand-200 hover:bg-surface-raised">
              <ShieldCheck className="h-5 w-5 text-brand-600" aria-hidden />
              <span>
                <span className="block text-sm font-semibold text-ink">Privacy notice</span>
                <span className="block text-xs text-muted">What patients consent to</span>
              </span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  )
}
