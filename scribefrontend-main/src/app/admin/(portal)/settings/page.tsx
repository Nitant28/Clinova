import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'

export default function AdminSettingsPage() {
  return (
    <div className="space-y-8 bg-canvas min-h-screen pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-6">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-800 bg-amber-50 px-2.5 py-1 rounded-md border border-amber-200">
            Platform Master Configuration
          </span>
          <h1 className="text-2xl font-bold text-ink tracking-tight mt-1">Super Admin Settings</h1>
          <p className="text-sm text-muted">
            Configure platform security parameters, environment API keys, and session expiration policies.
          </p>
        </div>
      </div>

      <div className="max-w-3xl space-y-6">
        <Card className="p-6 bg-white border-line space-y-4">
          <h3 className="text-base font-bold text-ink border-b border-line pb-2">Master Administrator Identity</h3>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <span className="text-muted block mb-1">Super Admin Name</span>
              <span className="font-semibold text-ink text-sm">Super Admin</span>
            </div>
            <div>
              <span className="text-muted block mb-1">Platform Email</span>
              <span className="font-semibold text-amber-900 text-sm">superadmin@medikiosk.com</span>
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-white border-line space-y-4">
          <h3 className="text-base font-bold text-ink border-b border-line pb-2">Integrated AI Service Credentials</h3>
          
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 rounded-xl bg-surface-raised border border-line">
              <div>
                <span className="font-semibold text-ink block">Sarvam AI STT API Key</span>
                <span className="text-muted text-[11px]">Server-side speech-to-text integration</span>
              </div>
              <Badge variant="green">
                <span>Configured</span>
              </Badge>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-surface-raised border border-line">
              <div>
                <span className="font-semibold text-ink block">Google Gemini Clinical Processing Key</span>
                <span className="text-muted text-[11px]">Server-side SOAP clinical note extraction engine</span>
              </div>
              <Badge variant="green">
                <span>Configured</span>
              </Badge>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
