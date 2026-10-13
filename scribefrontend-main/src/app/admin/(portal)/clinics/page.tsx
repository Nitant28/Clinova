import Link from 'next/link'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { StatusIndicator } from '@/components/ui/StatusIndicator'
import { Button } from '@/components/ui/Button'
import { createServiceClient } from '@/lib/db/supabase/service'

export default async function AdminClinicsPage() {
  let clinics: any[] | null = null

  try {
    const supabase = createServiceClient()
    const { data, error } = await supabase
      .from('clinics')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) {
      console.error('Error fetching clinics:', error)
    }
    clinics = data
  } catch (err) {
    console.error('Failed to query clinics:', err)
  }

  const displayClinics = clinics || []

  return (
    <div className="page">
      <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="page-title">Clinics</h1>
          <p className="page-subtitle">All tenant clinics on the MediKiosk platform.</p>
        </div>
        <Link href="/admin/clinics/new">
          <Button variant="primary">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" x2="12" y1="5" y2="19"/><line x1="5" x2="19" y1="12" y2="12"/>
            </svg>
            Add clinic
          </Button>
        </Link>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line">
            <thead className="bg-surface-raised">
              <tr>
                <th className="py-3.5 pl-6 pr-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Clinic</th>
                <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Code</th>
                <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Address</th>
                <th className="px-3 py-3.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Status</th>
                <th className="pr-6 py-3.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-white">
              {displayClinics.map((clinic) => (
                <tr key={clinic.id} className="hover:bg-surface-raised/80 transition-colors">
                  <td className="py-3.5 pl-6 pr-3">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 flex-shrink-0 rounded-xl bg-brand-100 flex items-center justify-center">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-brand-700" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 21h18"/><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/>
                          <path d="M9 8h1"/><path d="M9 12h1"/><path d="M14 8h1"/><path d="M14 12h1"/>
                        </svg>
                      </div>
                      <div>
                        <div className="font-semibold text-ink text-sm">{clinic.name}</div>
                        <div className="text-[11px] text-muted">Added {new Date(clinic.created_at).toLocaleDateString()}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3.5">
                    <span className="font-mono text-xs bg-surface-raised border border-line px-2 py-1 rounded-md text-ink font-semibold">{clinic.code}</span>
                  </td>
                  <td className="px-3 py-3.5 text-sm text-muted max-w-[180px] truncate">
                    {clinic.address || '—'}
                  </td>
                  <td className="px-3 py-3.5">
                    <Badge variant={clinic.status === 'active' ? 'green' : 'red'}>
                      <StatusIndicator status={clinic.status === 'active' ? 'active' : 'error'} className="mr-1" />
                      <span className="capitalize">{clinic.status}</span>
                    </Badge>
                  </td>
                  <td className="pr-6 py-3.5 text-right">
                    <Link href={`/admin/clinics/${clinic.id}`} className="text-xs font-semibold text-brand-600 hover:text-brand-800">
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
              {(!clinics || clinics.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-16 text-center text-sm text-muted">No clinics found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
