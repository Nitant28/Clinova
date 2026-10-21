import type { PreviewEntry } from './registry'
import { daysAgo, minutesAgo } from './fixtures'
import { AdminDashboardView } from '@/app/admin/(portal)/dashboard/AdminDashboardView'
import { ClinicsView } from '@/app/admin/(portal)/clinics/ClinicsView'
import { ClinicDetailView } from '@/app/admin/(portal)/clinics/[id]/ClinicDetailView'
import NewClinicPage from '@/app/admin/(portal)/clinics/new/page'
import { DoctorsView } from '@/app/admin/(portal)/doctors/DoctorsView'
import { InvitationsView } from '@/app/admin/(portal)/invitations/InvitationsView'
import InviteForm from '@/app/admin/(portal)/invitations/new/InviteForm'
import { PageHeader } from '@/components/ui/PageHeader'
import { HealthView } from '@/app/admin/(portal)/health/HealthView'
import { AuditLogsView } from '@/app/admin/(portal)/audit-logs/AuditLogsView'
import { UsageView } from '@/app/admin/(portal)/usage/UsageView'
import { PlansView } from '@/app/admin/(portal)/plans/PlansView'
import { AdminSettingsView } from '@/app/admin/(portal)/settings/AdminSettingsView'

const CLINICS = [
  { id: 'c1', name: 'Sunrise ENT Clinic', code: 'SUNRISE-01', status: 'active', address: 'Andheri West, Mumbai', plan_tier: 'professional', monthly_quota: 1000, consultations_this_month: 412, doctors: 4, created_at: daysAgo(210), phone: '+91 22 4000 1234' },
  { id: 'c2', name: 'Lakeside Hearing Centre', code: 'LAKESIDE', status: 'active', address: 'Indiranagar, Bengaluru', plan_tier: 'starter', monthly_quota: 250, consultations_this_month: 221, doctors: 1, created_at: daysAgo(120), phone: null },
  { id: 'c3', name: 'Metro Voice & Airway', code: 'METRO-VA', status: 'active', address: 'Salt Lake, Kolkata', plan_tier: 'enterprise', monthly_quota: 100000, consultations_this_month: 1890, doctors: 11, created_at: daysAgo(60), phone: null },
  { id: 'c4', name: 'Riverside Family ENT', code: 'RIVER-02', status: 'suspended', address: null, plan_tier: 'starter', monthly_quota: 250, consultations_this_month: 0, doctors: 1, created_at: daysAgo(20), phone: null },
]

const LOGS = [
  { id: 'a1b2c3d4-1', action: 'create', resource_type: 'invitation', actor_id: '9f8e7d6c-aaaa', actor_role: 'super_admin', created_at: minutesAgo(12) },
  { id: 'b2c3d4e5-2', action: 'accept', resource_type: 'invitation', actor_id: '1a2b3c4d-bbbb', actor_role: 'doctor', created_at: minutesAgo(95) },
  { id: 'c3d4e5f6-3', action: 'update', resource_type: 'consultation', actor_id: '1a2b3c4d-bbbb', actor_role: 'doctor', created_at: minutesAgo(180) },
  { id: 'd4e5f6a7-4', action: 'create', resource_type: 'clinic', actor_id: '9f8e7d6c-aaaa', actor_role: 'super_admin', created_at: daysAgo(1) },
  { id: 'e5f6a7b8-5', action: 'revoke', resource_type: 'invitation', actor_id: '9f8e7d6c-aaaa', actor_role: 'super_admin', created_at: daysAgo(2) },
  { id: 'f6a7b8c9-6', action: 'password_reset_email', resource_type: 'profile', actor_id: '9f8e7d6c-aaaa', actor_role: 'super_admin', created_at: daysAgo(3) },
]

const INVITES = [
  { id: 'i1', email: 'priya.sharma@example.test', role: 'doctor', status: 'pending', expires_at: daysAgo(-5), created_at: daysAgo(2), clinics: { id: 'c1', name: 'Sunrise ENT Clinic' } },
  { id: 'i2', email: 'arjun.rao@example.test', role: 'staff', status: 'pending', expires_at: daysAgo(-1), created_at: daysAgo(6), clinics: { id: 'c3', name: 'Metro Voice & Airway' } },
  { id: 'i3', email: 'kavya.n@example.test', role: 'doctor', status: 'accepted', expires_at: daysAgo(3), created_at: daysAgo(10), clinics: { id: 'c2', name: 'Lakeside Hearing Centre' } },
  { id: 'i4', email: 'old.link@example.test', role: 'doctor', status: 'cancelled', expires_at: daysAgo(1), created_at: daysAgo(8), clinics: { id: 'c1', name: 'Sunrise ENT Clinic' } },
]

const MEMBERS = [
  { role: 'doctor', created_at: daysAgo(200), profiles: { id: 'u1', full_name: 'Dr. Meera Kapoor', email: 'meera.kapoor@example.test', account_status: 'active', platform_role: null }, clinics: { id: 'c1', name: 'Sunrise ENT Clinic' } },
  { role: 'doctor', created_at: daysAgo(150), profiles: { id: 'u2', full_name: 'Dr. Sameer Joshi', email: 'sameer.joshi@example.test', account_status: 'active', platform_role: null }, clinics: { id: 'c1', name: 'Sunrise ENT Clinic' } },
  { role: 'admin', created_at: daysAgo(118), profiles: { id: 'u3', full_name: 'Kavya Nair', email: 'kavya.n@example.test', account_status: 'active', platform_role: null }, clinics: { id: 'c2', name: 'Lakeside Hearing Centre' } },
  { role: 'doctor', created_at: daysAgo(40), profiles: { id: 'u4', full_name: 'Dr. Anil Bose', email: 'anil.bose@example.test', account_status: 'suspended', platform_role: null }, clinics: { id: 'c4', name: 'Riverside Family ENT' } },
]

export const ADMIN_PREVIEWS: PreviewEntry[] = [
  {
    name: 'admin-dashboard',
    title: 'Admin overview',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/dashboard',
    render: () => (
      <AdminDashboardView stats={{ clinics: 4, activeClinics: 3, doctors: 17, consultations: 48213, pendingInvites: 2 }} clinics={CLINICS} logs={LOGS} />
    ),
  },
  { name: 'admin-clinics', title: 'Clinics', group: 'Admin', shell: 'admin', activePath: '/admin/clinics', render: () => <ClinicsView clinics={CLINICS} /> },
  {
    name: 'admin-clinic',
    title: 'Clinic detail',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/clinics',
    render: () => (
      <ClinicDetailView
        clinic={CLINICS[0]}
        members={MEMBERS.slice(0, 2).map((m) => ({ key: m.profiles.id, name: m.profiles.full_name, email: m.profiles.email, role: m.role, accountStatus: m.profiles.account_status, joinedAt: m.created_at }))}
        invitations={INVITES.filter((i) => i.clinics.id === 'c1')}
        consultationsThisMonth={412}
        consultationsTotal={9784}
      />
    ),
  },
  { name: 'admin-clinic-new', title: 'New clinic', group: 'Admin', shell: 'admin', activePath: '/admin/clinics', render: () => <NewClinicPage /> },
  {
    name: 'admin-doctors',
    title: 'Clinicians',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/doctors',
    render: () => <DoctorsView members={MEMBERS} pendingInvitations={INVITES.filter((i) => i.status === 'pending')} />,
  },
  { name: 'admin-invitations', title: 'Invitations', group: 'Admin', shell: 'admin', activePath: '/admin/invitations', render: () => <InvitationsView invitations={INVITES} /> },
  {
    name: 'admin-invite-new',
    title: 'New invitation',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/invitations',
    render: () => (
      <div className="page-narrow">
        <PageHeader
          breadcrumbs={[{ label: 'Invitations', href: '/admin/invitations' }, { label: 'New invitation' }]}
          title="Invite a clinician"
          description="Create a single-use link that lets someone join a clinic and set their own password."
        />
        <InviteForm clinics={CLINICS.filter((c) => c.status === 'active')} defaultClinicId="c1" />
      </div>
    ),
  },
  {
    name: 'admin-health',
    title: 'System health',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/health',
    render: () => (
      <HealthView
        checkedAt={new Date().toISOString()}
        checks={[
          { key: 'db', name: 'Database', description: 'PostgreSQL round-trip through Supabase', icon: 'database', status: 'ok', detail: '84 ms' },
          { key: 'storage', name: 'File storage', description: 'Private buckets for clinical media', icon: 'storage', status: 'ok', detail: '2 buckets · 120 ms' },
          { key: 'auth', name: 'Authentication', description: 'Supabase URL, anon key and service role', icon: 'auth', status: 'ok', detail: 'Configured' },
          { key: 'stt', name: 'Speech-to-text', description: 'Sarvam transcription', icon: 'stt', status: 'ok', detail: 'Configured' },
          { key: 'ai', name: 'Clinical AI', description: 'Gemini drafting and extraction', icon: 'ai', status: 'ok', detail: 'Configured' },
          { key: 'ai-fallback', name: 'AI fallback', description: 'Groq JSON completion', icon: 'cloud', status: 'warn', detail: 'Not configured' },
        ]}
      />
    ),
  },
  { name: 'admin-audit', title: 'Audit trail', group: 'Admin', shell: 'admin', activePath: '/admin/audit-logs', render: () => <AuditLogsView logs={LOGS} /> },
  {
    name: 'admin-usage',
    title: 'Usage',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/usage',
    render: () => <UsageView totals={{ consultations: 2523, completed: 2311, aiSummaries: 1984, mediaUploads: 3410 }} clinics={CLINICS} />,
  },
  { name: 'admin-plans', title: 'Plans', group: 'Admin', shell: 'admin', activePath: '/admin/plans', render: () => <PlansView clinicsByTier={{ starter: 2, professional: 1, enterprise: 1 }} /> },
  {
    name: 'admin-settings',
    title: 'Admin settings',
    group: 'Admin',
    shell: 'admin',
    activePath: '/admin/settings',
    render: () => (
      <AdminSettingsView
        email="admin@example.test"
        integrations={[
          { name: 'Supabase service role', description: 'Server-side administrative database access', configured: true },
          { name: 'Sarvam speech-to-text', description: 'Consultation transcription', configured: true },
          { name: 'Google Gemini', description: 'History extraction, follow-up questions and summaries', configured: true },
          { name: 'Groq', description: 'Fallback for structured AI completions', configured: false },
        ]}
      />
    ),
  },
]
