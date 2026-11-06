/**
 * Grounding check for an AI-written consultant summary: it must name every diagnosis in the report and must
 * not mention any medicine the report does not contain. A summary that fails is discarded in favour of the
 * deterministic one built from the report.
 */
import type { SopReport } from './sop'
import { VOCABULARY } from '@/features/medications/safety/engine'
import { substancesFromComposition, substancesFromText } from '@/features/medications/safety/substances'

const GENERIC_DX_WORDS = new Set(['acute', 'chronic', 'unspecified', 'bilateral', 'left', 'right', 'with', 'without', 'other', 'disease', 'disorder', 'syndrome', 'infection'])

export function groundedSummary(text: string, report: SopReport): boolean {
  const lower = text.toLowerCase()
  for (const d of report.diagnoses) {
    const words = d.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 5 && !GENERIC_DX_WORDS.has(w))
    if (words.length && !words.some((w) => lower.includes(w))) return false
  }
  const allowed = new Set<string>()
  for (const p of report.prescriptions) {
    substancesFromComposition(p.composition).forEach((s) => allowed.add(s))
    substancesFromText(`${p.name} ${p.composition ?? ''}`, VOCABULARY).forEach((s) => allowed.add(s))
  }
  for (const t of [...report.current_medications.map((m) => m.text), ...report.advice.map((a) => a.text), ...report.past_history.map((h) => h.text)]) {
    substancesFromText(t, VOCABULARY).forEach((s) => allowed.add(s))
  }
  return substancesFromText(text, VOCABULARY).every((s) => allowed.has(s))
}
