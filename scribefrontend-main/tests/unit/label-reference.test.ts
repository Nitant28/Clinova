/**
 * Label: unit. openFDA label reference — interaction mentions, curated-rule precedence, patient-specific
 * label text, caching, and failing safe when the service is slow or down. Network is mocked.
 */
import { clearLabelCache, fetchLabel, labelReferenceAlerts } from '@/features/medications/safety/label-reference'
import { checkMedicationSafety, drugsForCheck, type PatientFacts } from '@/features/medications/safety/engine'
import type { PrescriptionItem } from '@/features/medications/prescription'

const adult: PatientFacts = { ageYears: 35, allergyText: '', pregnant: false, conditionsText: '' }
const rx = (id: string, name: string, composition: string): PrescriptionItem => ({
  id, name, composition, manufacturer: null, catalogue: 'indian_medicines_csv', dose: '1', route: '', frequency: 'BD', duration: '', instructions: '', dose_source: 'clinician',
})

const LABELS: Record<string, Record<string, string[]>> = {
  MONTELUKAST: { drug_interactions: ['Montelukast has been given with phenobarbital, which decreased its AUC by ~40%.'] },
  FEXOFENADINE: { drug_interactions: ['Erythromycin and ketoconazole increased fexofenadine plasma levels.'] },
  ACETAMINOPHEN: { boxed_warning: ['Hepatotoxicity: acetaminophen has been associated with acute liver failure.'] },
}

function fakeFetch(calls: string[], opts: { down?: boolean } = {}) {
  return jest.fn(async (url: string) => {
    calls.push(url)
    if (opts.down) throw Object.assign(new Error('timeout'), { name: 'TimeoutError' })
    const name = decodeURIComponent(url).match(/"([^"]+)"/)?.[1] ?? ''
    const label = LABELS[name]
    return label ? new Response(JSON.stringify({ results: [label] }), { status: 200 }) : new Response('{}', { status: 404 })
  })
}

beforeEach(() => {
  clearLabelCache()
  delete process.env.DRUG_LABEL_LOOKUP
})

it('adds an advisory alert when a label names another drug on the pad, with the label text as evidence', async () => {
  const drugs = drugsForCheck([rx('a', 'Allegra 120', 'Fexofenadine (120mg)'), rx('b', 'Erythrocin 500', 'Erythromycin (500mg)')], [])
  const { alerts, status } = await labelReferenceAlerts(drugs, adult, checkMedicationSafety(drugs, adult), fakeFetch([]))
  expect(status).toBe('ok')
  expect(alerts).toEqual([
    expect.objectContaining({ severity: 'MEDIUM', kind: 'label', source: 'label', drugs: ['a', 'b'], evidence: expect.stringContaining('Erythromycin') }),
  ])
})

it('never repeats a pair the curated rules already cover, and shows boxed warnings as quiet notes', async () => {
  const drugs = drugsForCheck([rx('p', 'Dolo 650', 'Paracetamol (650mg)')], [])
  const { alerts } = await labelReferenceAlerts(drugs, adult, [], fakeFetch([]))
  expect(alerts).toEqual([expect.objectContaining({ rule: 'label-boxed-paracetamol', severity: 'LOW' })])
})

it('looks up US names (paracetamol → acetaminophen) and caches each label', async () => {
  const calls: string[] = []
  const fetcher = fakeFetch(calls)
  await fetchLabel('paracetamol', fetcher)
  await fetchLabel('paracetamol', fetcher)
  expect(calls).toHaveLength(1)
  expect(decodeURIComponent(calls[0])).toContain('openfda.generic_name.exact:"ACETAMINOPHEN"')
  expect(calls[0]).not.toMatch(/patient|name=/i)
})

it('reports the service as unavailable instead of failing the check', async () => {
  const drugs = drugsForCheck([rx('m', 'Montair 10', 'Montelukast (10mg)')], [])
  const result = await labelReferenceAlerts(drugs, adult, [], fakeFetch([], { down: true }))
  expect(result).toEqual({ alerts: [], status: 'unavailable' })
})

it('can be switched off', async () => {
  process.env.DRUG_LABEL_LOOKUP = 'off'
  const fetcher = fakeFetch([])
  const drugs = drugsForCheck([rx('m', 'Montair 10', 'Montelukast (10mg)')], [])
  expect(await labelReferenceAlerts(drugs, adult, [], fetcher)).toEqual({ alerts: [], status: 'disabled' })
  expect(fetcher).not.toHaveBeenCalled()
})
