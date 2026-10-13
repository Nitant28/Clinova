export type ClinicMembershipRow = {
  clinic_id: string
  role: string
  clinics?: { id: string; status: string } | { id: string; status: string }[] | null
}

export type ResolvedClinicMembership = {
  clinicId: string
  role: string
  requiresExplicitSelection: boolean
}

function clinicStatus(row: ClinicMembershipRow): string | null {
  const raw = row.clinics as unknown
  const clinic = (Array.isArray(raw) ? raw[0] : raw) as { id: string; status: string } | null
  return clinic?.status ?? null
}

/**
 * Pick an authorized clinic without silently choosing among multiple memberships.
 * requestedClinicId must be a membership the user already has; it is never trusted alone.
 */
export function resolveClinicMembership(
  rows: ClinicMembershipRow[] | null | undefined,
  requestedClinicId?: string | null,
): ResolvedClinicMembership {
  const active = (rows ?? []).filter((row) => {
    if (!row?.clinic_id) return false
    const status = clinicStatus(row)
    return !status || status === 'active'
  })

  if (active.length === 0) {
    throw new Error('Unauthorized: No clinic membership found for user')
  }

  const requested = (requestedClinicId || '').trim()
  if (requested) {
    const match = active.find((row) => row.clinic_id === requested)
    if (!match) {
      throw new Error('Forbidden: Not a member of the requested clinic')
    }
    return {
      clinicId: match.clinic_id,
      role: match.role,
      requiresExplicitSelection: active.length > 1,
    }
  }

  if (active.length > 1) {
    throw new Error('Unauthorized: Clinic selection required')
  }

  return {
    clinicId: active[0].clinic_id,
    role: active[0].role,
    requiresExplicitSelection: false,
  }
}
