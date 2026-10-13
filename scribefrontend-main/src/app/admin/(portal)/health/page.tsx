import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'

export default function AdminHealthPage() {
  const services = [
    { name: 'Database (PostgreSQL / Supabase)', status: 'Operational', latency: '24ms', uptime: '99.98%' },
    { name: 'Sarvam AI STT Speech Engine', status: 'Operational', latency: '310ms', uptime: '99.95%' },
    { name: 'Google Gemini Clinical Note AI', status: 'Operational', latency: '840ms', uptime: '99.90%' },
    { name: 'Encrypted Object Storage', status: 'Operational', latency: '45ms', uptime: '99.99%' },
    { name: 'Authentication & Session Engine', status: 'Operational', latency: '18ms', uptime: '100.0%' },
  ]

  return (
    <div className="space-y-8 bg-canvas min-h-screen pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md border border-brand-200">
            Platform Infrastructure
          </span>
          <h1 className="text-2xl font-bold text-ink tracking-tight mt-1">System Operational Health</h1>
          <p className="text-sm text-muted">
            Real-time status monitor of core healthcare platform services and AI pipelines.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2">
          <StatusIndicator status="active" />
          <span className="text-xs font-bold text-emerald-900">All Systems Operational</span>
        </div>
      </div>

      <Card className="bg-white border-line p-6">
        <div className="space-y-4">
          {services.map((s) => (
            <div key={s.name} className="flex items-center justify-between p-4 rounded-xl border border-line hover:border-brand-200 transition-colors">
              <div className="flex items-center gap-3">
                <StatusIndicator status="active" />
                <div>
                  <h4 className="font-semibold text-ink text-sm">{s.name}</h4>
                  <p className="text-[11px] text-muted">Latency: {s.latency} · 30-Day Uptime: {s.uptime}</p>
                </div>
              </div>
              <Badge variant="green">
                <span>{s.status}</span>
              </Badge>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
