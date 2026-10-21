import { FileClock, ShieldCheck } from 'lucide-react'
import { PageHeader } from '@/components/ui/PageHeader'
import { EmptyState } from '@/components/ui/EmptyState'

export type AuditLogRow = { id: string; action: string; resource_type: string; actor_id: string | null; actor_role: string | null; created_at: string }

const ACTION_TONE: Record<string, string> = {
  create: 'badge-green',
  insert: 'badge-green',
  update: 'badge-blue',
  delete: 'badge-red',
  revoke: 'badge-red',
  login: 'badge-violet',
}

function tone(action: string) {
  const key = Object.keys(ACTION_TONE).find((k) => action.toLowerCase().includes(k))
  return key ? ACTION_TONE[key] : 'badge-gray'
}

export function AuditLogsView({ logs }: { logs: AuditLogRow[] }) {
  return (
    <div className="page">
      <PageHeader
        eyebrow="Compliance"
        title="Audit trail"
        description="The 50 most recent platform events. Only operational fields are shown — never patient identifiers or record contents."
      />

      <section className="card overflow-hidden">
        <div className="card-header items-center">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <div>
              <h2 className="card-title">Events</h2>
              <p className="card-subtitle">Append-only log written by the server.</p>
            </div>
          </div>
          <span className="badge-gray">{logs.length}</span>
        </div>
        {logs.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Resource</th>
                  <th>Actor</th>
                  <th>Event</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap">
                      <span className="block text-ink">{new Date(log.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                      <span className="block text-xs text-muted">{new Date(log.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
                    </td>
                    <td>
                      <span className={`${tone(log.action)} capitalize`}>{log.action.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="capitalize">{log.resource_type.replace(/_/g, ' ')}</td>
                    <td>
                      <span className="block capitalize text-ink-soft">{log.actor_role ? log.actor_role.replace(/_/g, ' ') : 'System'}</span>
                      {log.actor_id && <span className="block font-mono text-[11px] text-subtle">{log.actor_id.slice(0, 8)}…</span>}
                    </td>
                    <td>
                      <span className="kbd">{log.id.slice(0, 8)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState icon={<FileClock className="h-5 w-5" aria-hidden />} title="No events yet" description="Administrative and clinical events will be recorded here." />
        )}
      </section>
    </div>
  )
}
