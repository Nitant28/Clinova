/**
 * Server-only entry point for prescription safety. The live check (while the doctor writes) and the gate
 * at signing both call this, so they agree on every alert id.
 */
import type { SopReport } from '@/features/report/sop'
import { catalogueResolver } from './resolve'
import { labelReferenceAlerts, type LabelStatus } from './label-reference'
import { REFERENCE_VERSION, VOCABULARY, checkMedicationSafety, drugsForCheck, patientFacts, type SafetyAlert, type SafetyDrug } from './engine'
import { substancesFromText } from './substances'

export type SafetyResult = {
  version: string
  alerts: SafetyAlert[]
  /** What each medicine was recognised as; an empty list means it could not be checked. */
  drugs: Array<Pick<SafetyDrug, 'key' | 'label' | 'substances' | 'route' | 'origin'>>
  labels: LabelStatus
}

const RANK = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const

export async function evaluateReportSafety(
  report: SopReport,
  patient: { age?: number | null; date_of_birth?: string | null; known_allergies?: string | null } | null,
  options: { labels?: boolean; fetcher?: (url: string, init?: RequestInit) => Promise<Response> } = {},
): Promise<SafetyResult> {
  const prescriptions = report.no_medication ? [] : report.prescriptions
  // The catalogue (~250k products) is only loaded when a typed name is not already understood.
  const needsCatalogue =
    prescriptions.some((p) => !p.composition && !substancesFromText(p.name, VOCABULARY).length) ||
    report.current_medications.some((m) => m.status !== 'stopped' && !substancesFromText(m.text, VOCABULARY).length)
  const resolve = needsCatalogue ? await catalogueResolver() : undefined
  const drugs = drugsForCheck(prescriptions, report.current_medications, resolve)
  const facts = patientFacts(patient, report)
  const reference = checkMedicationSafety(drugs, facts)
  let labels: LabelStatus = 'disabled'
  let labelAlerts: SafetyAlert[] = []
  if (options.labels) {
    const r = await labelReferenceAlerts(drugs, facts, reference, options.fetcher)
    labels = r.status
    labelAlerts = r.alerts
  }
  const alerts = [...reference, ...labelAlerts].sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id))
  return {
    version: REFERENCE_VERSION,
    alerts,
    drugs: drugs.map(({ key, label, substances, route, origin }) => ({ key, label, substances, route, origin })),
    labels,
  }
}
