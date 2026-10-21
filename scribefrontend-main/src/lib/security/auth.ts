/**
 * Server-side authorization helpers for MediKiosk.
 *
 * Strict Multi-Tenant & RBAC Architecture:
 *
 *   Authenticated User (auth.uid())
 *     ↓
 *   Application Profile (profiles.id)
 *     ↓
 *   Clinic Membership (clinic_members)
 *     ↓
 *   Active Membership Check (clinic status === 'active' & account_status === 'active')
 *     ↓
 *   Role Verification
 *     ↓
 *   Requested Resource Validation (clinic_id matching)
 *     ↓
 *   RLS Database Policy Enforcement
 *
 * Super Admin does NOT receive access to patient clinical records.
 * Platform administration and clinical access are strictly separated.
 */

import { cache } from 'react'
import { createClient } from '@/lib/db/supabase/server'
import { resolveClinicMembership } from '@/lib/security/clinic-membership'
import type { Consultation, Patient } from '@/types/database'

export const CLINIC_SELECTION_COOKIE = 'medikiosk_clinic_id'

async function readRequestedClinicId(): Promise<string | null> {
  try {
    const { cookies } = await import('next/headers')
    const store = await cookies()
    const value = store.get(CLINIC_SELECTION_COOKIE)?.value?.trim() || ''
    return value || null
  } catch {
    return null
  }
}

export type ClinicContext = {
  userId: string
  clinicId: string
  role: string
  platformRole?: string
  /** Display fields loaded with the authorization queries, so layouts and pages need no extra round-trips. */
  userName?: string | null
  userEmail?: string | null
  clinicName?: string | null
}

/**
 * Returns the authorized clinic context for the currently authenticated doctor/staff.
 *
 * Throws "Unauthorized: ..." if:
 *  - User is not authenticated in Supabase Auth
 *  - User profile is missing or inactive
 *  - User has no active clinic membership
 *
 * Throws "Forbidden: ..." if:
 *  - User is a platform super_admin attempting clinical access (PHI isolation)
 *  - Clinic is suspended or inactive
 */
async function loadAuthorizedClinicContext(): Promise<ClinicContext> {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new Error('Unauthorized: Authentication required')
  }

  // Profile, memberships and the clinic-selection cookie are independent: fetch them in one round-trip.
  const [{ data: profile, error: profileError }, { data: memberships, error: memberError }, requestedClinicId] = await Promise.all([
    supabase.from('profiles').select('id, account_status, platform_role, full_name, email').eq('id', user.id).maybeSingle(),
    supabase.from('clinic_members').select('clinic_id, role, clinics(id, status, name)').eq('user_id', user.id),
    readRequestedClinicId(),
  ])

  if (profileError || !profile) {
    throw new Error('Unauthorized: User profile not found')
  }

  if (profile.account_status !== 'active') {
    throw new Error(`Unauthorized: Account is ${profile.account_status}`)
  }

  // Strict PHI isolation: Super admin cannot access clinical data
  if (profile.platform_role === 'super_admin') {
    throw new Error('Forbidden: Platform administrators are not permitted to access patient clinical data')
  }

  if (memberError) {
    throw new Error('Unauthorized: No clinic membership found for user')
  }

  const membership = resolveClinicMembership(memberships, requestedClinicId)
  const row = (memberships ?? []).find((m) => m.clinic_id === membership.clinicId)
  const clinic = (Array.isArray(row?.clinics) ? row?.clinics[0] : row?.clinics) as { name?: string | null } | null | undefined

  return {
    userId: user.id,
    clinicId: membership.clinicId,
    role: membership.role,
    platformRole: profile?.platform_role || undefined,
    userName: profile.full_name ?? null,
    userEmail: profile.email ?? user.email ?? null,
    clinicName: clinic?.name ?? null,
  }
}

/** Deduplicate auth + membership lookups within a single RSC request. Disabled in Jest to avoid cross-test memoization. */
export const getAuthorizedClinicContext =
  process.env.NODE_ENV === 'test' ? loadAuthorizedClinicContext : cache(loadAuthorizedClinicContext)

/**
 * Verifies that a patient belongs to the given clinic.
 * Returns the patient record.
 * Throws "Forbidden: ..." if the patient does not belong to this clinic.
 */
export async function verifyPatientAccess(
  clinicId: string,
  patientId: string,
): Promise<Patient> {
  const supabase = await createClient()

  const { data: patient, error } = await supabase
    .from('patients')
    .select('*')
    .eq('id', patientId)
    .eq('clinic_id', clinicId)
    .is('erased_at', null)
    .maybeSingle()

  if (error || !patient) {
    throw new Error('Forbidden: Patient not found in this clinic')
  }

  return patient as Patient
}

/**
 * Verifies that a consultation belongs to the given clinic.
 * Returns the consultation record.
 * Throws "Forbidden: ..." if the consultation does not belong to this clinic.
 */
export async function verifyConsultationAccess(
  clinicId: string,
  consultationId: string,
): Promise<Consultation> {
  const supabase = await createClient()

  const { data: consultation, error } = await supabase
    .from('consultations')
    .select('*')
    .eq('id', consultationId)
    .eq('clinic_id', clinicId)
    .maybeSingle()

  if (error || !consultation) {
    throw new Error('Forbidden: Consultation not found in this clinic')
  }

  return consultation as Consultation
}

export type SuperAdminContext = {
  userId: string
  email: string | null
  platformRole: 'super_admin'
}

/**
 * Requires Super Admin authorization for platform administration operations.
 * Explicitly verifies Supabase Auth identity, profiles.platform_role === 'super_admin'
 * and profiles.account_status === 'active'.
 * Does NOT grant or return clinical patient access.
 */
async function loadSuperAdmin(): Promise<SuperAdminContext> {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new Error('Unauthorized: Platform administrator privileges required')
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, platform_role, account_status')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError || !profile || profile.platform_role !== 'super_admin') {
    throw new Error('Unauthorized: Platform administrator privileges required')
  }

  if (profile.account_status !== 'active') {
    throw new Error(`Unauthorized: Platform administrator account is ${profile.account_status}`)
  }

  return {
    userId: profile.id,
    email: profile.email || user.email || null,
    platformRole: 'super_admin',
  }
}

/** Layout and page both require the admin; deduplicate within one RSC request (not in Jest). */
export const requireSuperAdmin = process.env.NODE_ENV === 'test' ? loadSuperAdmin : cache(loadSuperAdmin)
