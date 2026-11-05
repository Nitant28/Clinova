/**
 * Server-only live reference: US FDA structured product labels via openFDA (https://open.fda.gov/apis/drug/label/).
 * Adds advisory alerts the curated rules do not cover: interactions named in a label's "Drug interactions"
 * section, boxed warnings, and pediatric/pregnancy statements for the patient in front of the doctor.
 *
 * - Only generic substance names are sent — never patient data.
 * - Advisory only: label alerts are MEDIUM or LOW and never block signing (the curated rules decide that).
 * - Cached per substance for 24 h; a slow or unreachable service is skipped after a short timeout.
 * - Disable with DRUG_LABEL_LOOKUP=off. OPENFDA_API_KEY raises the daily quota (optional).
 *
 * (NLM retired the RxNav drug-interaction API in January 2024, so it is not used.)
 */
import type { PatientFacts, SafetyAlert, SafetyDrug } from './engine'
import { US_NAMES } from './substances'

export type LabelInfo = { interactions: string; contraindications: string; boxed: string; pediatric: string; pregnancy: string }
export type LabelStatus = 'ok' | 'partial' | 'unavailable' | 'disabled'
type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

const BASE = 'https://api.fda.gov/drug/label.json'
const TTL_MS = 24 * 3600_000
const MISS_TTL_MS = 6 * 3600_000
const TIMEOUT_MS = 3500
const MAX_SUBSTANCES = 12

const cache = new Map<string, { at: number; ttl: number; label: LabelInfo | null }>()
const inflight = new Map<string, Promise<LabelInfo | null>>()

export function labelLookupEnabled() {
  return (process.env.DRUG_LABEL_LOOKUP ?? 'on').toLowerCase() !== 'off'
}

/** Test hook. */
export function clearLabelCache() {
  cache.clear()
  inflight.clear()
}

const joinText = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').join(' ') : typeof v === 'string' ? v : '').replace(/\s+/g, ' ')

async function query(search: string, fetcher: Fetcher): Promise<Response> {
  const key = process.env.OPENFDA_API_KEY?.trim()
  const url = `${BASE}?search=${encodeURIComponent(search)}&limit=1${key ? `&api_key=${encodeURIComponent(key)}` : ''}`
  return fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Accept: 'application/json' } })
}

/** The label for one substance; null when FDA has none; throws when the service is unavailable. */
export async function fetchLabel(substance: string, fetcher: Fetcher = fetch): Promise<LabelInfo | null> {
  const name = (US_NAMES[substance] ?? substance).toUpperCase()
  const hit = cache.get(name)
  if (hit && Date.now() - hit.at < hit.ttl) return hit.label
  const pending = inflight.get(name)
  if (pending) return pending

  const run = (async () => {
    try {
      let res = await query(`openfda.generic_name.exact:"${name}"`, fetcher)
      if (res.status === 404) res = await query(`openfda.generic_name:"${name}"`, fetcher)
      if (res.status === 404) {
        cache.set(name, { at: Date.now(), ttl: MISS_TTL_MS, label: null })
        return null
      }
      if (!res.ok) throw new Error(`openFDA ${res.status}`)
      const json = (await res.json()) as { results?: Array<Record<string, unknown>> }
      const r = json.results?.[0]
      const label: LabelInfo | null = r
        ? {
            interactions: joinText(r.drug_interactions),
            contraindications: joinText(r.contraindications),
            boxed: joinText(r.boxed_warning),
            pediatric: joinText(r.pediatric_use),
            pregnancy: joinText(r.pregnancy) || joinText(r.pregnancy_or_breast_feeding),
          }
        : null
      cache.set(name, { at: Date.now(), ttl: label ? TTL_MS : MISS_TTL_MS, label })
      return label
    } finally {
      inflight.delete(name)
    }
  })()
  inflight.set(name, run)
  return run
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** "…text around the match…", for showing the doctor why. */
function snippet(text: string, re: RegExp): string | null {
  const m = re.exec(text)
  if (!m) return null
  const start = Math.max(0, m.index - 120)
  const end = Math.min(text.length, m.index + m[0].length + 140)
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}

const nameRe = (s: string) => new RegExp(`\\b(${[s, US_NAMES[s]].filter(Boolean).map((n) => escape(n!)).join('|')})\\b`, 'i')
const PEDIATRIC_RISK = /not (been )?established|not recommended|contraindicated|should not be (used|given)|death|respiratory depression/i
const PREGNANCY_RISK = /contraindicated|teratogen|fetal (harm|death|toxicity)|can cause fetal|embryo-?fetal|should not be used/i

/**
 * Advisory alerts from FDA labels for the systemic drugs on the pad. Pairs already covered by a curated
 * rule are skipped, so the same interaction is never shown twice.
 */
export async function labelReferenceAlerts(
  drugs: SafetyDrug[],
  facts: PatientFacts,
  existing: SafetyAlert[],
  fetcher: Fetcher = fetch,
): Promise<{ alerts: SafetyAlert[]; status: LabelStatus }> {
  if (!labelLookupEnabled()) return { alerts: [], status: 'disabled' }
  const systemic = drugs.filter((d) => d.route === 'systemic' && d.substances.length)
  const rx = systemic.filter((d) => d.origin === 'prescription')
  if (!rx.length) return { alerts: [], status: 'ok' }

  const wanted = Array.from(new Set(rx.flatMap((d) => d.substances))).slice(0, MAX_SUBSTANCES)
  const results = await Promise.allSettled(wanted.map((s) => fetchLabel(s, fetcher)))
  const labels = new Map<string, LabelInfo | null>()
  let failures = 0
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') labels.set(wanted[i], r.value)
    else failures++
  })
  const status: LabelStatus = failures === 0 ? 'ok' : failures === wanted.length ? 'unavailable' : 'partial'

  const covered = new Set(existing.map((a) => [...a.drugs].sort().join('|')))
  // A curated age/pregnancy alert for the same drug already says it; the label would only repeat it.
  const coveredPatient = new Set(existing.filter((a) => a.kind === 'age' || a.kind === 'pregnancy').map((a) => `${a.kind}|${a.drugs[0]}`))
  const out: SafetyAlert[] = []
  const pairDone = new Set<string>()

  for (const x of rx) {
    for (const s of x.substances) {
      const label = labels.get(s)
      if (!label) continue
      for (const y of systemic) {
        if (y.key === x.key) continue
        const pair = [x.key, y.key].sort().join('|')
        if (covered.has(pair) || pairDone.has(pair)) continue
        for (const t of y.substances) {
          if (t === s) continue
          const re = nameRe(t)
          const where = re.test(label.contraindications) ? 'contraindications' : re.test(label.interactions) ? 'interactions' : null
          if (!where) continue
          const text = where === 'contraindications' ? label.contraindications : label.interactions
          out.push({
            id: `label-${s}-${t}|${[x.key, y.key].sort().join('|')}`,
            rule: `label-${s}-${t}`,
            kind: 'label',
            severity: 'MEDIUM',
            title: `${s.charAt(0).toUpperCase() + s.slice(1)} + ${t.charAt(0).toUpperCase() + t.slice(1)}`,
            risk: `The US FDA label for ${US_NAMES[s] ?? s} lists ${US_NAMES[t] ?? t} under ${where === 'contraindications' ? 'contraindications' : 'drug interactions'}.`,
            action: 'Review the interaction before prescribing; monitor or choose an alternative.',
            drugs: [x.key, y.key],
            source: 'label',
            evidence: snippet(text, nameRe(t)),
          })
          pairDone.add(pair)
          break
        }
      }
      if (label.boxed) {
        out.push({
          id: `label-boxed-${s}|${x.key}`,
          rule: `label-boxed-${s}`,
          kind: 'label',
          severity: 'LOW',
          title: `Boxed warning — ${s}`,
          risk: label.boxed.slice(0, 280) + (label.boxed.length > 280 ? '…' : ''),
          action: 'Note for prescribing and counselling.',
          drugs: [x.key],
          source: 'label',
        })
      }
      if (facts.ageYears !== null && facts.ageYears < 12 && !coveredPatient.has(`age|${x.key}`) && PEDIATRIC_RISK.test(label.pediatric)) {
        out.push({
          id: `label-pediatric-${s}|${x.key}`,
          rule: `label-pediatric-${s}`,
          kind: 'label',
          severity: 'LOW',
          title: `Pediatric use — ${s}`,
          risk: snippet(label.pediatric, PEDIATRIC_RISK) ?? 'The label restricts use in children.',
          action: 'Check the pediatric indication and dose.',
          drugs: [x.key],
          source: 'label',
        })
      }
      if (facts.pregnant && !coveredPatient.has(`pregnancy|${x.key}`) && (PREGNANCY_RISK.test(label.pregnancy) || /pregnan/i.test(label.contraindications))) {
        out.push({
          id: `label-pregnancy-${s}|${x.key}`,
          rule: `label-pregnancy-${s}`,
          kind: 'label',
          severity: 'MEDIUM',
          title: `Pregnancy — ${s}`,
          risk: snippet(label.pregnancy, PREGNANCY_RISK) ?? snippet(label.contraindications, /pregnan/i) ?? 'The label warns about use in pregnancy.',
          action: 'Confirm the benefit outweighs the risk, or choose an alternative.',
          drugs: [x.key],
          source: 'label',
        })
      }
    }
  }
  return { alerts: out, status }
}
