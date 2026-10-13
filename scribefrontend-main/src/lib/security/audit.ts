import type { SupabaseClient } from '@supabase/supabase-js'
import type { AuditAction, AuditResourceType } from '@/types/database'

/**
 * Persistent audit logging — DPDP Rules 2025 Rule 6(c) & (e):
 * "visibility on the accessing of personal data, through appropriate logs…
 *  retain such logs … for a period of one year".
 *
 * Writes to the append-only `audit_logs` table using the CALLER's RLS-scoped
 * client, so `actor_id` must equal auth.uid() (enforced by the
 * "audit insert self" policy in migration 002). Best-effort and non-throwing:
 * an audit failure must never break the clinical flow.
 */
export type AuditInput = {
  action: AuditAction
  resourceType: AuditResourceType
  resourceId?: string | null
  patientId?: string | null
  actorRole?: string | null
  metadata?: Record<string, unknown>
}

export async function logAudit(
  supabase: SupabaseClient,
  actorId: string,
  input: AuditInput,
): Promise<void> {
  try {
    await supabase.from('audit_logs').insert({
      actor_id: actorId,
      actor_role: input.actorRole ?? null,
      action: input.action,
      resource_type: input.resourceType,
      resource_id: input.resourceId ?? null,
      patient_id: input.patientId ?? null,
      metadata: input.metadata ?? {},
    })
  } catch {
    // Audit logging is best-effort — never block the main flow on its failure.
  }
}
