import { createServiceClient } from '@/lib/db/supabase/service'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

export default async function AdminAuditLogsPage() {
  const supabase = createServiceClient()

  const { data: logs } = await supabase
    .from('audit_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50)

  const displayLogs = logs || []

  return (
    <div className="space-y-8 bg-canvas min-h-screen pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md border border-brand-200">
            Compliance & Security
          </span>
          <h1 className="text-2xl font-bold text-ink tracking-tight mt-1">Audit Trail & Security Logs</h1>
          <p className="text-sm text-muted">
            Immutable platform administrative activity log. <span className="font-semibold text-rose-600">No PHI content recorded.</span>
          </p>
        </div>
      </div>

      <Card className="bg-white border-line overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-xs text-left">
            <thead className="bg-surface-raised uppercase font-semibold text-muted text-[10px] tracking-wider">
              <tr>
                <th className="py-3 px-4">Event ID</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Resource Type</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {displayLogs.map((log) => (
                <tr key={log.id} className="hover:bg-surface-raised transition-colors">
                  <td className="py-3 px-4 font-mono text-muted">{log.id.slice(0, 8)}</td>
                  <td className="py-3 px-4 font-semibold text-ink">{log.action}</td>
                  <td className="py-3 px-4">
                    <Badge variant="blue">
                      <span className="capitalize">{log.resource_type}</span>
                    </Badge>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-700">{log.actor_id || 'Super Admin'}</td>
                  <td className="py-3 px-4 text-right text-muted">{new Date(log.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
