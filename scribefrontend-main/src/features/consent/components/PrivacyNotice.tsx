/**
 * Privacy notice shown to the patient at intake (doctor-mediated).
 * Satisfies DPDP Act 2023 s.5/s.6 and DPDP Rules 2025 Rule 3:
 *  - itemised description of personal data
 *  - specified purpose(s)
 *  - explicit cross-border AI-processing disclosure (s.16)
 *  - withdrawal mechanism (Rule 3(c)(i))
 *  - DPO / grievance contact (s.8(9), Rule 9)
 *
 * Bump NOTICE_VERSION whenever the text below materially changes — the version
 * is stored on every consent row so we can prove which notice was shown.
 */

export const NOTICE_VERSION = '2026-06-v1'

// The grievance EMAIL is an organisation-level, fixed value (set via env).
// The contact NAME is dynamic — normally the treating doctor (the data
// fiduciary the patient is consenting to), passed in via `contactName`.
// NEXT_PUBLIC_DPO_NAME is only a fallback for contexts without a logged-in
// doctor (e.g. the public /privacy page).
export const DPO_CONTACT = {
  name: process.env.NEXT_PUBLIC_DPO_NAME ?? 'the Data Protection / Grievance Officer',
  email: process.env.NEXT_PUBLIC_DPO_EMAIL ?? 'dpo@your-clinic.example',
}

const DATA_COLLECTED = [
  'Name, age / date of birth, gender',
  'Phone number and email (if provided)',
  'Audio recording of the consultation and its transcript',
  'Symptoms, clinical history, examination findings',
  'Uploaded clinical images',
  'Diagnosis and prescribed medications',
]

const PURPOSES = [
  'Documenting your consultation and generating your clinical note',
  'AI-assisted history extraction and clinical analysis to support your doctor',
  'Drug-interaction and comorbidity safety checks',
]

export default function PrivacyNotice({ compact = false, contactName }: { compact?: boolean; contactName?: string }) {
  const name = contactName?.trim() || DPO_CONTACT.name
  return (
    <div className={compact ? 'space-y-3 text-xs text-ink-soft' : 'space-y-5 text-sm leading-relaxed text-ink-soft'}>
      <div>
        <p className="font-semibold text-ink">Data we collect</p>
        <ul className="mt-1 list-disc pl-5 space-y-0.5">
          {DATA_COLLECTED.map((d) => <li key={d}>{d}</li>)}
        </ul>
      </div>

      <div>
        <p className="font-semibold text-ink">Why we process it</p>
        <ul className="mt-1 list-disc pl-5 space-y-0.5">
          {PURPOSES.map((p) => <li key={p}>{p}</li>)}
        </ul>
      </div>

      <div className="rounded-xl bg-amber-50 px-3.5 py-2.5 ring-1 ring-inset ring-amber-200">
        <p className="font-semibold text-amber-900">Processing outside India</p>
        <p className="mt-0.5 text-amber-800">
          To provide AI assistance, your consultation transcript and any uploaded
          images may be processed by AI services located <strong>outside India
          (in the United States)</strong>. They are used only to support your
          care and are not sold or used for advertising.
        </p>
      </div>

      <div>
        <p className="font-semibold text-ink">Your rights</p>
        <p className="mt-0.5">
          You may <strong>withdraw consent</strong> at any time (as easily as you
          gave it), and request <strong>access, correction or erasure</strong> of
          your data, subject to medical-record retention required by law. To do
          so, contact {name} at{' '}
          <a className="link" href={`mailto:${DPO_CONTACT.email}`}>{DPO_CONTACT.email}</a>.
        </p>
      </div>

      <p className="text-[11px] text-subtle">Notice version {NOTICE_VERSION}</p>
    </div>
  )
}
