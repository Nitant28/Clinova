import { ShieldCheck } from 'lucide-react'
import PrivacyNotice from '@/features/consent/components/PrivacyNotice'
import { PageHeader } from '@/components/ui/PageHeader'

export const dynamic = 'force-dynamic'

export default function PrivacyPage() {
  return (
    <div className="page-narrow">
      <PageHeader eyebrow="DPDP Act 2023" title="Privacy & data protection" description="The notice patients see at intake and before a consultation is recorded." />
      <section className="card">
        <div className="card-header">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-inset ring-brand-100">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <h2 className="card-title">Patient privacy notice</h2>
          </div>
        </div>
        <div className="card-body">
          <PrivacyNotice />
        </div>
      </section>
    </div>
  )
}
