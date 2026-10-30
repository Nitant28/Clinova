/**
 * "I am suffering from" suggestions: the curated patient-friendly list first, then the whole ICD-10
 * catalogue. Server-only (reads the catalogue from disk). Used by the public check-in form and by the
 * doctor's consultation and report screens.
 */
import { searchCommonConditions } from '@/features/intake/conditions'
import { loadIcd10Index, type IndexedEntry } from '@/lib/reference/icd10-index'

export const MAX_CONDITION_SUGGESTIONS = 12

/** True when `token` starts a word in `text` (both lower-case). */
function startsWord(text: string, token: string): boolean {
  for (let i = text.indexOf(token); i !== -1; i = text.indexOf(token, i + 1)) {
    if (i === 0 || !/[a-z0-9]/.test(text[i - 1])) return true
  }
  return false
}

/**
 * External causes (V00–Y99, e.g. "Courthouse as the place of occurrence") and health-service factors
 * (Z00–Z99, e.g. "Counseling, unspecified") are not conditions a patient suffers from.
 */
const NON_CONDITION_CHAPTERS = /^[V-Z]/

/**
 * ICD-10 descriptions for a typed query: names starting with it first, then names where every word of
 * the query starts a word, then substring matches; shorter (plainer) names first in each tier.
 */
export function searchIcdNames(index: IndexedEntry[], query: string, limit: number): string[] {
  const q = query.toLowerCase().replace(/\s+/g, ' ')
  const tokens = q.split(' ')
  // Bounded, sorted top-N: the catalogue has ~73k names and a short query can match thousands.
  const best: { name: string; lower: string; score: number }[] = []
  for (const e of index) {
    if (NON_CONDITION_CHAPTERS.test(e.code)) continue
    const tier = e.nameLower.startsWith(q)
      ? 0
      : tokens.every((t) => startsWord(e.nameLower, t))
        ? 1
        : e.nameLower.includes(q)
          ? 2
          : -1
    if (tier < 0) continue
    const score = tier * 10_000 + e.name.length
    if (best.length >= limit && score >= best[best.length - 1].score) continue
    if (best.some((b) => b.lower === e.nameLower)) continue
    const at = best.findIndex((b) => score < b.score)
    best.splice(at === -1 ? best.length : at, 0, { name: e.name, lower: e.nameLower, score })
    if (best.length > limit) best.pop()
  }
  return best.map((b) => b.name)
}

/** Curated matches first, topped up from ICD-10. If the catalogue cannot load, the curated list alone is returned. */
export async function suggestConditions(query: string, index: Promise<IndexedEntry[]> = loadIcd10Index()): Promise<string[]> {
  const q = query.trim().slice(0, 80)
  if (q.length < 2) return []
  const suggestions = searchCommonConditions(q)
  const seen = new Set(suggestions.map((s) => s.toLowerCase()))
  try {
    for (const name of searchIcdNames(await index, q, MAX_CONDITION_SUGGESTIONS)) {
      if (suggestions.length >= MAX_CONDITION_SUGGESTIONS) break
      if (seen.has(name.toLowerCase())) continue
      seen.add(name.toLowerCase())
      suggestions.push(name)
    }
  } catch {
    // Catalogue unavailable: the curated list alone still works.
  }
  return suggestions.slice(0, MAX_CONDITION_SUGGESTIONS)
}
