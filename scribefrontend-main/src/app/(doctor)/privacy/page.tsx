import PrivacyNotice from '@/features/consent/components/PrivacyNotice'

export const dynamic = 'force-dynamic'

export default function PrivacyPage() {
  return (
    <div className="page">
      <h1 className="page-title">Privacy &amp; Data Protection</h1>
      <p className="page-subtitle">Notice shown to patients at intake and during consultation consent.</p>
      <div className="card mt-6 p-6">
        <PrivacyNotice />
      </div>
    </div>
  )
}
