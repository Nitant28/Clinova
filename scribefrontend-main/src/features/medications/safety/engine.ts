/**
 * Prescription safety engine (clinical decision support). Pure and deterministic: the same report and
 * patient facts always give the same alerts with the same ids, so the server can re-check at signing
 * exactly what the doctor saw.
 *
 *   drugs on the pad (new prescriptions + medicines the patient continues)
 *     → 1. local chemical match (./substances)
 *     → 2. interaction rules, pairwise, new drug vs every other drug (./reference INTERACTIONS)
 *     → 3. patient filters: allergy, age, pregnancy, conditions, duplicate therapy
 *     → alerts: HIGH (block until justified) · MEDIUM (inline warning) · LOW (quiet note)
 */
import { ageFromDob } from '@/lib/clinical/age'
import type { PrescriptionItem } from '@/features/medications/prescription'
import {
  ALLERGY_GROUPS,
  CLASSES,
  DUPLICATE_CLASSES,
  HIGH_RISK_DUPLICATES,
  INTERACTIONS,
  NO_ALLERGY,
  PATIENT_RULES,
  REFERENCE_VERSION,
  type Ref,
  type Severity,
} from './reference'
import { normalizeSubstance, substancesFromComposition, substancesFromText } from './substances'

export { REFERENCE_VERSION }
export type { Severity }

export type DrugRoute = 'systemic' | 'ear' | 'local'

export type SafetyDrug = {
  /** Prescription item id, or "current:<name>" for a medicine the patient already takes. */
  key: string
  label: string
  substances: string[]
  route: DrugRoute
  origin: 'prescription' | 'current'
}

export type PatientFacts = {
  ageYears: number | null
  /** Free text: check-in allergies plus any "Allergy: …" history items. */
  allergyText: string
  pregnant: boolean
  /** History, examination, diagnoses, complaints and procedures, joined. */
  conditionsText: string
}

export type AlertKind = 'interaction' | 'allergy' | 'age' | 'pregnancy' | 'condition' | 'duplicate' | 'label'

export type SafetyAlert = {
  id: string
  rule: string
  kind: AlertKind
  severity: Severity
  title: string
  risk: string
  action: string
  /** Involved drug keys; prescriptions first, in pad order. */
  drugs: string[]
  source: 'reference' | 'label'
  evidence?: string | null
}

export type SafetyOverride = { alert_id: string; title: string; reason: string }

export const MIN_OVERRIDE_REASON = 10
const SEVERITY_RANK: Record<Severity, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 }

// ---------- vocabulary & matching ----------

const classMembers = (cls: string) => new Set(CLASSES[cls]?.members ?? [])
const CLASS_SETS: Record<string, Set<string>> = Object.fromEntries(Object.keys(CLASSES).map((c) => [c, classMembers(c)]))

/** Every substance the reference knows by name — the only words free-text matching will recognise. */
export const VOCABULARY: string[] = Array.from(
  new Set([
    ...Object.values(CLASSES).flatMap((c) => c.members),
    ...INTERACTIONS.flatMap((r) => [r.a, r.b]).filter((r) => !r.startsWith('class:')),
    ...PATIENT_RULES.flatMap((r) => r.refs).filter((r) => !r.startsWith('class:')),
    'paracetamol', 'cetirizine', 'levocetirizine', 'montelukast', 'betahistine', 'cinnarizine', 'prochlorperazine', 'pantoprazole',
    'rabeprazole', 'ranitidine', 'famotidine', 'ambroxol', 'guaifenesin', 'xylometazoline', 'oxymetazoline', 'mometasone',
    'fluticasone', 'budesonide', 'clotrimazole', 'amoxicillin', 'clavulanic acid', 'metformin', 'amlodipine', 'atorvastatin',
    'rosuvastatin', 'pravastatin', 'ondansetron', 'colchicine', 'lithium', 'digoxin', 'tizanidine', 'theophylline', 'methotrexate',
  ]),
)

function matches(substance: string, ref: Ref): boolean {
  return ref.startsWith('class:') ? (CLASS_SETS[ref.slice(6)]?.has(substance) ?? false) : substance === ref
}

const anyMatch = (drug: SafetyDrug, ref: Ref) => drug.substances.find((s) => matches(s, ref)) ?? null
const refsMatch = (drug: SafetyDrug, refs: Ref[]) => refs.some((r) => anyMatch(drug, r))
const routeOk = (drug: SafetyDrug, route?: 'systemic' | 'ear') => !route || drug.route === route
const nice = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ---------- building the drug list ----------

const LOCAL_ROUTES = new Set(['nasal spray', 'nasal drops', 'topical', 'gargle', 'inhalation'])

/** Ear drops are "ear"; sprays, creams, gargles and inhalers are "local"; everything else is systemic. */
export function routeOf(item: { name: string; route?: string | null }): DrugRoute {
  const route = (item.route ?? '').trim().toLowerCase()
  const name = item.name.toLowerCase()
  const earPreparation = /\b(ear|otic)\b/.test(name) && /\b(drops?|otic)\b/.test(name)
  if (route === 'ear drops' || (!route && earPreparation)) return 'ear'
  if (LOCAL_ROUTES.has(route)) return 'local'
  if (route === 'oral' || route === 'injection') return 'systemic'
  // No route chosen yet (or "Other"): judge by the product name.
  if (earPreparation) return 'ear'
  if (/\b(nasal|spray|cream|gel|ointment|lotion|gargle|mouth ?wash|paint|inhaler|rotacap|respules?|eye drops?)\b/.test(name)) return 'local'
  return 'systemic'
}

export type SubstanceResolver = (name: string) => string[] | null

/** Medicines on the pad: this visit's prescriptions and the current medicines the patient continues. */
export function drugsForCheck(
  prescriptions: PrescriptionItem[],
  currentMedications: Array<{ text: string; status: string }>,
  resolve?: SubstanceResolver,
): SafetyDrug[] {
  const out: SafetyDrug[] = []
  for (const item of prescriptions) {
    let substances = substancesFromComposition(item.composition)
    if (!substances.length) substances = resolve?.(item.name) ?? []
    if (!substances.length) substances = substancesFromText(item.name, VOCABULARY)
    out.push({ key: item.id, label: item.name, substances, route: routeOf(item), origin: 'prescription' })
  }
  for (const med of currentMedications) {
    if (med.status === 'stopped') continue
    let substances = substancesFromText(med.text, VOCABULARY)
    if (!substances.length) substances = resolve?.(med.text) ?? []
    if (!substances.length) continue
    out.push({ key: `current:${normalizeSubstance(med.text)}`, label: med.text, substances, route: 'systemic', origin: 'current' })
  }
  return out
}

/** Facts the engine needs, from the patient record and this visit's report. */
export function patientFacts(
  patient: { age?: number | null; date_of_birth?: string | null; known_allergies?: string | null } | null,
  report: {
    past_history: Array<{ text: string }>
    examination: Array<{ text: string }>
    diagnoses: Array<{ name: string }>
    chief_complaints: Array<{ text: string }>
    procedures: Array<{ text: string }>
  },
  now = new Date(),
): PatientFacts {
  const fromDob = ageFromDob(patient?.date_of_birth ?? null, now)
  const ageYears = fromDob ? fromDob.years : typeof patient?.age === 'number' ? patient.age : null
  const history = report.past_history.map((h) => h.text)
  const allergyText = [patient?.known_allergies ?? '', ...history.filter((h) => /allerg/i.test(h))].filter((t) => t.trim()).join('; ')
  const conditionsText = [
    ...history,
    ...report.examination.map((e) => e.text),
    ...report.diagnoses.map((d) => d.name),
    ...report.chief_complaints.map((c) => c.text),
    ...report.procedures.map((p) => p.text),
  ].join(' | ')
  const pregnant = /\bpregnan(t|cy)\b|\bgravid\b/i.test(conditionsText) && !/\bnot pregnant\b|\bnon-?pregnant\b/i.test(conditionsText)
  return { ageYears, allergyText, pregnant, conditionsText }
}

// ---------- the checks ----------

function alertId(rule: string, drugs: string[]) {
  return `${rule}|${[...drugs].sort().join('|')}`
}

function order(drugs: SafetyDrug[], keys: string[]) {
  const pos = new Map(drugs.map((d, i) => [d.key, i]))
  return [...keys].sort((a, b) => {
    const da = drugs[pos.get(a) ?? 0]
    const db = drugs[pos.get(b) ?? 0]
    if (da.origin !== db.origin) return da.origin === 'prescription' ? -1 : 1
    return (pos.get(a) ?? 0) - (pos.get(b) ?? 0)
  })
}

function interactionAlerts(drugs: SafetyDrug[]): SafetyAlert[] {
  const out: SafetyAlert[] = []
  for (let i = 0; i < drugs.length; i++) {
    for (let j = i + 1; j < drugs.length; j++) {
      const x = drugs[i]
      const y = drugs[j]
      if (x.origin === 'current' && y.origin === 'current') continue // not this visit's decision
      let best: SafetyAlert | null = null
      for (const rule of INTERACTIONS) {
        if (rule.systemicOnly && (x.route !== 'systemic' || y.route !== 'systemic')) continue
        for (const [p, q] of [
          [x, y],
          [y, x],
        ] as const) {
          const sp = anyMatch(p, rule.a)
          const sq = anyMatch(q, rule.b)
          if (!sp || !sq || sp === sq) continue // the same substance twice is duplicate therapy, not an interaction
          if (best && SEVERITY_RANK[best.severity] <= SEVERITY_RANK[rule.severity]) continue
          const keys = order(drugs, [x.key, y.key])
          best = {
            id: alertId(rule.id, keys),
            rule: rule.id,
            kind: 'interaction',
            severity: rule.severity,
            title: `${nice(sp)} + ${nice(sq)}`,
            risk: rule.risk,
            action: rule.action,
            drugs: keys,
            source: 'reference',
          }
        }
      }
      if (best) out.push(best)
    }
  }
  return out
}

function duplicateAlerts(drugs: SafetyDrug[], already: Set<string>): SafetyAlert[] {
  const out: SafetyAlert[] = []
  const systemic = drugs.filter((d) => d.route === 'systemic')
  for (let i = 0; i < systemic.length; i++) {
    for (let j = i + 1; j < systemic.length; j++) {
      const x = systemic[i]
      const y = systemic[j]
      if (x.origin === 'current' && y.origin === 'current') continue
      const pairKey = [x.key, y.key].sort().join('|')
      if (already.has(pairKey)) continue
      const keys = order(drugs, [x.key, y.key])
      const shared = x.substances.filter((s) => y.substances.includes(s))
      if (shared.length) {
        const high = shared.some((s) => HIGH_RISK_DUPLICATES.has(s))
        const withCurrent = x.origin === 'current' || y.origin === 'current'
        out.push({
          id: alertId(`duplicate-${shared[0]}`, keys),
          rule: `duplicate-${shared[0]}`,
          kind: 'duplicate',
          severity: high ? 'HIGH' : 'MEDIUM',
          title: `Duplicate ${nice(shared[0])}`,
          risk: withCurrent
            ? `The patient already takes ${shared.join(', ')} — this doubles the dose.`
            : `${shared.map(nice).join(', ')} is in two prescribed medicines${high ? ' — the maximum daily dose is easily exceeded (liver toxicity)' : ''}.`,
          action: 'Keep one product, or adjust both doses so the total stays within the daily maximum.',
          drugs: keys,
          source: 'reference',
        })
        already.add(pairKey)
        continue
      }
      for (const cls of DUPLICATE_CLASSES) {
        const a = x.substances.find((s) => CLASS_SETS[cls]?.has(s))
        const b = y.substances.find((s) => CLASS_SETS[cls]?.has(s))
        if (!a || !b) continue
        out.push({
          id: alertId(`duplicate-class-${cls}`, keys),
          rule: `duplicate-class-${cls}`,
          kind: 'duplicate',
          severity: 'MEDIUM',
          title: `Two ${CLASSES[cls].label}`,
          risk: `${nice(a)} and ${nice(b)} are both ${CLASSES[cls].label} — duplicate therapy.`,
          action: 'Use one, unless the combination is intended.',
          drugs: keys,
          source: 'reference',
        })
        already.add(pairKey)
        break
      }
    }
  }
  return out
}

function allergyAlerts(drugs: SafetyDrug[], allergyText: string): SafetyAlert[] {
  const text = allergyText.trim()
  if (!text || NO_ALLERGY.test(text)) return []
  const out: SafetyAlert[] = []
  for (const drug of drugs) {
    if (drug.origin !== 'prescription') continue
    let hit: SafetyAlert | null = null
    for (const group of ALLERGY_GROUPS) {
      if (!group.match.test(text)) continue
      if (refsMatch(drug, group.refs)) {
        hit = {
          id: alertId(`allergy-${group.id}`, [drug.key]),
          rule: `allergy-${group.id}`,
          kind: 'allergy',
          severity: 'HIGH',
          title: `Allergy: ${group.label} — ${drug.label}`,
          risk: `The patient reports a ${group.label} allergy and ${drug.label} contains ${drug.substances.filter((s) => group.refs.some((r) => matches(s, r))).join(', ')}.`,
          action: 'Choose a drug from another class unless the allergy has been ruled out.',
          drugs: [drug.key],
          source: 'reference',
          evidence: text.slice(0, 160),
        }
        break
      }
      if (!hit && group.crossReactive && refsMatch(drug, group.crossReactive.refs)) {
        hit = {
          id: alertId(`allergy-cross-${group.id}`, [drug.key]),
          rule: `allergy-cross-${group.id}`,
          kind: 'allergy',
          severity: group.crossReactive.severity,
          title: `Possible cross-reactivity: ${group.label} allergy — ${drug.label}`,
          risk: group.crossReactive.note,
          action: 'Ask about the type of reaction; avoid after anaphylaxis.',
          drugs: [drug.key],
          source: 'reference',
          evidence: text.slice(0, 160),
        }
      }
    }
    // Allergy written as a drug name the groups do not cover, e.g. "allergic to metronidazole".
    if (!hit) {
      const named = drug.substances.find((s) => s.length >= 4 && new RegExp(`(^|[^a-z])${s}([^a-z]|$)`, 'i').test(text))
      if (named) {
        hit = {
          id: alertId(`allergy-${named}`, [drug.key]),
          rule: `allergy-${named}`,
          kind: 'allergy',
          severity: 'HIGH',
          title: `Allergy: ${named} — ${drug.label}`,
          risk: `The patient reports an allergy to ${named}.`,
          action: 'Do not prescribe unless the allergy has been ruled out.',
          drugs: [drug.key],
          source: 'reference',
          evidence: text.slice(0, 160),
        }
      }
    }
    if (hit) out.push(hit)
  }
  return out
}

function patientAlerts(drugs: SafetyDrug[], facts: PatientFacts): SafetyAlert[] {
  const out: SafetyAlert[] = []
  for (const drug of drugs) {
    if (drug.origin !== 'prescription') continue
    for (const rule of PATIENT_RULES) {
      if (!routeOk(drug, rule.route) || !refsMatch(drug, rule.refs)) continue
      if (rule.ageBelow !== undefined && !(facts.ageYears !== null && facts.ageYears < rule.ageBelow)) continue
      if (rule.ageAtLeast !== undefined && !(facts.ageYears !== null && facts.ageYears >= rule.ageAtLeast)) continue
      if (rule.kind === 'pregnancy' && !facts.pregnant) continue
      if (rule.condition && !rule.condition.test(facts.conditionsText)) continue
      const why = rule.kind === 'age' ? `Age ${facts.ageYears}` : rule.kind === 'pregnancy' ? 'Pregnancy' : (rule.label ?? 'Patient condition')
      out.push({
        id: alertId(rule.id, [drug.key]),
        rule: rule.id,
        kind: rule.kind,
        severity: rule.severity,
        title: `${nice(why)} — ${drug.label}`,
        risk: rule.risk,
        action: rule.action,
        drugs: [drug.key],
        source: 'reference',
      })
    }
  }
  return out
}

/** All reference alerts for the pad, most severe first. */
export function checkMedicationSafety(drugs: SafetyDrug[], facts: PatientFacts): SafetyAlert[] {
  if (!drugs.some((d) => d.origin === 'prescription')) return []
  const interactions = interactionAlerts(drugs)
  const pairsSeen = new Set(interactions.map((a) => [...a.drugs].sort().join('|')))
  const alerts = [...allergyAlerts(drugs, facts.allergyText), ...interactions, ...duplicateAlerts(drugs, pairsSeen), ...patientAlerts(drugs, facts)]
  const unique = new Map<string, SafetyAlert>()
  for (const a of alerts) if (!unique.has(a.id)) unique.set(a.id, a)
  return Array.from(unique.values()).sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.id.localeCompare(b.id))
}

/** HIGH alerts that have no justification recorded yet — signing is blocked until this is empty. */
export function unresolvedHighAlerts(alerts: SafetyAlert[], overrides: SafetyOverride[]): SafetyAlert[] {
  const justified = new Set(overrides.filter((o) => o.reason.trim().length >= MIN_OVERRIDE_REASON).map((o) => o.alert_id))
  return alerts.filter((a) => a.severity === 'HIGH' && !justified.has(a.id))
}
