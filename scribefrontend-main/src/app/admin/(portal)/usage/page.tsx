import { Card } from '@/components/ui/Card'

export default function AdminUsagePage() {
  const metrics = [
    { label: 'Sarvam STT Audio Minutes', value: '4,280 mins', limit: '10,000 mins', pct: 42 },
    { label: 'Gemini AI Clinical Summaries', value: '3,840 calls', limit: '5,000 calls', pct: 76 },
    { label: 'Patient Intake Requests', value: '1,420 forms', limit: '3,000 forms', pct: 47 },
    { label: 'Storage Bandwidth Consumed', value: '142 GB', limit: '500 GB', pct: 28 },
  ]

  return (
    <div className="space-y-8 bg-canvas min-h-screen pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-600 bg-brand-50 px-2.5 py-1 rounded-md border border-brand-200">
            Platform Analytics
          </span>
          <h1 className="text-2xl font-bold text-ink tracking-tight mt-1">Usage & Analytics</h1>
          <p className="text-sm text-muted">
            Monitor system-level resource utilization, STT minutes, and AI compute tokens.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {metrics.map((m) => (
          <Card key={m.label} className="p-6 bg-white border-line">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold text-ink uppercase tracking-wider">{m.label}</span>
              <span className="text-xs text-muted">{m.value} / {m.limit}</span>
            </div>
            <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden mb-2">
              <div
                className="bg-brand-600 h-full rounded-full transition-all"
                style={{ width: `${m.pct}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-muted">
              <span>Utilization Rate</span>
              <span className="font-semibold text-brand-700">{m.pct}% used</span>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
