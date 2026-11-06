/**
 * Label: unit. Consultant summary — the deterministic summary built from the report, the staleness
 * fingerprint, parsing, and the grounding check applied to AI-written summaries.
 */
import { emptyReport, type SopReport } from '@/features/report/sop'
import { buildTemplateSummary, parseSummary, summaryBasis, summaryIsCurrent, templateSummary } from '@/features/report/summary'
import { groundedSummary } from '@/features/report/summary-grounding'

function sample(): SopReport {
  const r = emptyReport()
  r.chief_complaints = [
    { text: 'Left ear pain for 3 days', source: 'transcript' },
    { text: 'Ear discharge since last night', source: 'transcript' },
  ]
  r.examination = [{ text: 'Ear: tympanic membrane bulging', source: 'doctor' }]
  r.diagnoses = [{ name: 'Acute otitis media', code: 'H6690', status: 'provisional', source: 'doctor' }]
  r.prescriptions = [
    { id: 'rx1', name: 'Augmentin 625 Duo Tablet', composition: 'Amoxycillin (500mg) + Clavulanic Acid (125mg)', manufacturer: null, catalogue: 'indian_medicines_csv', dose: '1 tablet', route: 'Oral', frequency: 'twice daily', duration: '5 days', instructions: '', dose_source: 'clinician' },
  ]
  r.current_medications = [{ text: 'Paracetamol 650', status: 'stopped', source: 'intake' }]
  r.advice = [{ text: 'Keep the ear dry', source: 'doctor' }]
  r.follow_up = { text: 'Review after 5 days', source: 'doctor' }
  return r
}

describe('templateSummary', () => {
  it('tells the visit from the report: who, complaints, findings, diagnosis, plan', () => {
    const text = templateSummary(sample(), { ageLabel: '38 y', gender: 'female' })
    expect(text).toBe(
      'A 38 y female patient presented with left ear pain for 3 days and ear discharge since last night. ' +
        'On examination: ear – tympanic membrane bulging. Diagnosis: Acute otitis media (provisional). ' +
        'Treated with Augmentin 625 Duo Tablet 1 tablet twice daily for 5 days. Stopped: Paracetamol 650. ' +
        'Advised: keep the ear dry. Follow-up: review after 5 days.',
    )
  })

  it('handles a sparse report and "no medicines"', () => {
    const r = emptyReport()
    r.no_medication = true
    expect(templateSummary(r)).toBe('The patient was seen in the OPD. No medicines were prescribed.')
  })
})

describe('summaryBasis / summaryIsCurrent', () => {
  it('changes with the clinical content, not with the summary itself', () => {
    const r = sample()
    const before = summaryBasis(r)
    expect(summaryBasis({ ...r, consultant_summary: buildTemplateSummary(r) })).toBe(before)
    expect(summaryBasis({ ...r, follow_up: { text: 'Review after 1 week', source: 'doctor' } })).not.toBe(before)
  })

  it('treats a summary as current only if it matches the report — or the doctor wrote it', () => {
    const r = sample()
    expect(summaryIsCurrent(r)).toBe(false)
    const withSummary = { ...r, consultant_summary: buildTemplateSummary(r) }
    expect(summaryIsCurrent(withSummary)).toBe(true)
    const changed = { ...withSummary, diagnoses: [{ name: 'Otitis externa', code: null, status: 'final' as const, source: 'doctor' as const }] }
    expect(summaryIsCurrent(changed)).toBe(false)
    expect(summaryIsCurrent({ ...changed, consultant_summary: { ...withSummary.consultant_summary!, source: 'doctor' } })).toBe(true)
  })
})

describe('parseSummary', () => {
  it('keeps plain text only and rejects junk', () => {
    expect(parseSummary({ text: '**Bold**  summary\n\nline', source: 'hacked', basis: 'b' })).toMatchObject({ text: 'Bold summary line', source: 'template' })
    expect(parseSummary({ text: '   ' })).toBeNull()
    expect(parseSummary('nope')).toBeNull()
  })
})

describe('groundedSummary (AI text must stay within the report)', () => {
  const r = sample()
  it('accepts a summary that names the diagnosis and only the prescribed medicines', () => {
    expect(groundedSummary('A woman with left ear pain was diagnosed with acute otitis media and given amoxicillin with clavulanic acid (Augmentin).', r)).toBe(true)
  })
  it('rejects a summary that omits a diagnosis', () => {
    expect(groundedSummary('A woman with ear pain was treated with Augmentin.', r)).toBe(false)
  })
  it('rejects a summary that mentions a medicine the report does not contain', () => {
    expect(groundedSummary('Acute otitis media, treated with azithromycin.', r)).toBe(false)
  })
})
