import { createServiceClient } from '@/lib/db/supabase/service'
import { requireSuperAdmin } from '@/lib/security/auth'
import { AuditLogsView } from './AuditLogsView'

export const dynamic = 'force-dynamic'

export default async function AdminAuditLogsPage() {
  await requireSuperAdmin()
  const supabase = createServiceClient()

  // Operational columns only: no patient_id or metadata (which can reference clinical records).
  const { data: logs } = await supabase
    .from('audit_logs')
    .select('id, action, resource_type, actor_id, actor_role, created_at')
    .order('created_at', { ascending: false })
    .limit(50)

  return <AuditLogsView logs={logs ?? []} />
}
