import { NextRequest, NextResponse } from 'next/server'
import rawCodes from '../../../../../../data/icd/icd10cm_codes_2022-2.json'

export interface ICD10Entry {
  code: string
  name: string
}

// --- Word-level Levenshtein with early termination -------------------------

function lev(a: string, b: string, maxDist: number): number {
  const la = a.length, lb = b.length
  if (Math.abs(la - lb) > maxDist) return maxDist + 1
  if (la === 0) return lb
  if (lb === 0) return la

  const prev: number[] = []
  const curr: number[] = []
  for (let j = 0; j <= lb; j++) prev[j] = j

  for (let i = 1; i <= la; i++) {
    curr[0] = i
    let rowMin = i
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost)
      if (curr[j] < rowMin) rowMin = curr[j]
    }
    if (rowMin > maxDist) return maxDist + 1
    for (let j = 0; j <= lb; j++) prev[j] = curr[j]
  }
  return prev[lb]
}

// Score how well entry words match a query token.
// Returns 0.0–1.0: fraction of query-token length that is "correct".
function bestWordMatch(entryWords: string[], qt: string): number {
  const maxDist = Math.max(1, Math.floor(qt.length / 3))  // allow ~33% error
  let best = 0
  for (const ew of entryWords) {
    if (Math.abs(ew.length - qt.length) > maxDist + 1) continue
    const dist = lev(qt, ew, maxDist)
    if (dist <= maxDist) {
      const score = (qt.length - dist) / qt.length
      if (score > best) best = score
    }
  }
  return best
}

// --- Pre-built index (loaded once at module startup) -----------------------

interface IndexedEntry extends ICD10Entry {
  codeLower: string
  nameLower: string
  words: string[]   // meaningful words (len ≥ 3) from the description
}

const SORTED: IndexedEntry[] = (rawCodes as { code: string; description: string }[])
  .map(e => {
    const nameLower = e.description.toLowerCase()
    return {
      code: e.code,
      name: e.description,
      codeLower: e.code.toLowerCase(),
      nameLower,
      words: nameLower.split(/[\s,\-()/;:]+/).filter(w => w.length >= 3),
    }
  })
  .sort((a, b) => a.code.localeCompare(b.code))

// ---------------------------------------------------------------------------

export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams.get('q')?.trim() ?? ''
  if (!q) return NextResponse.json([])

  const qLower = q.toLowerCase()
  const qTokens = qLower.split(/\s+/).filter(t => t.length >= 3)

  // Phase 1: exact/substring matches ----------------------------------------
  const exactSet = new Set<string>()
  const exact: ICD10Entry[] = []

  // Code prefix (strip dots: "H660" → matches "H66.0")
  const qCode = qLower.replace(/\./g, '')
  for (const e of SORTED) {
    if (e.codeLower.startsWith(qLower) || e.codeLower.replace(/\./g, '').startsWith(qCode)) {
      exact.push(e)
      exactSet.add(e.code)
      if (exact.length >= 80) break
    }
  }

  // All query tokens present in name (conjunctive substring)
  if (exact.length < 80 && qTokens.length > 0) {
    for (const e of SORTED) {
      if (exactSet.has(e.code)) continue
      if (qTokens.every(t => e.nameLower.includes(t))) {
        exact.push(e)
        exactSet.add(e.code)
        if (exact.length >= 80) break
      }
    }
  }

  if (exact.length >= 5) return NextResponse.json(exact.slice(0, 80))

  // Phase 2: word-level Levenshtein fuzzy fallback --------------------------
  // "otetis" (dist 2 from "otitis") scores better than "other specified…"
  if (qTokens.length === 0) {
    return NextResponse.json(exact.length > 0 ? exact : SORTED.slice(0, 20))
  }

  const scored: Array<{ e: ICD10Entry; score: number }> = []
  for (const entry of SORTED) {
    if (exactSet.has(entry.code)) continue
    let total = 0
    for (const qt of qTokens) {
      total += bestWordMatch(entry.words, qt)
    }
    const score = total / qTokens.length
    if (score > 0.4) scored.push({ e: entry, score })
  }

  scored.sort((a, b) => b.score - a.score)

  const combined = [...exact, ...scored.slice(0, 80 - exact.length).map(s => s.e)]

  // Absolute fallback: never return empty
  return NextResponse.json(combined.length > 0 ? combined.slice(0, 80) : SORTED.slice(0, 20))
}
