import { promises as fs } from 'fs'
import path from 'path'
import { NextRequest, NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'

export const runtime = 'nodejs'

// The 10 MB catalogue is read from disk on first use instead of being bundled into the route:
// bundling it made every compile slow and every cold start parse it before auth even ran.
const ICD_DATA_PATH = path.join(process.cwd(), 'data', 'icd', 'icd10cm_codes_2022-2.json')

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

function buildIndex(rawCodes: { code: string; description: string }[]): IndexedEntry[] {
  return rawCodes
    .map((e) => {
      const nameLower = e.description.toLowerCase()
      return {
        code: e.code,
        name: e.description,
        codeLower: e.code.toLowerCase(),
        nameLower,
        words: nameLower.split(/[\s,\-()/;:]+/).filter((w) => w.length >= 3),
      }
    })
    .sort((a, b) => a.code.localeCompare(b.code))
}

let indexPromise: Promise<IndexedEntry[]> | null = null

/** Loads and indexes the catalogue once per server instance; a failed load is retried on the next request. */
function loadIndex(): Promise<IndexedEntry[]> {
  if (!indexPromise) {
    indexPromise = fs
      .readFile(ICD_DATA_PATH, 'utf8')
      .then((text) => buildIndex(JSON.parse(text)))
      .catch((err) => {
        indexPromise = null
        throw err
      })
  }
  return indexPromise
}

// ---------------------------------------------------------------------------

/**
 * ICD-10-CM blocks that belong to each ENT region, used only to rank results (never to hide codes).
 * Ear: H60–H95. Nose/sinus: J01, J30–J34, R04.0. Throat/larynx/neck: J02–J06, J35–J39, K21, R13, R22.1, R49.
 */
const REGION_PREFIXES: Record<string, string[]> = {
  ear: ['H6', 'H7', 'H8', 'H9'],
  nose: ['J01', 'J30', 'J31', 'J32', 'J33', 'J34', 'R040'],
  throat: ['J02', 'J03', 'J04', 'J05', 'J06', 'J35', 'J36', 'J37', 'J38', 'J39', 'K21', 'R13', 'R221', 'R49'],
}

function rankByRegion<T extends { code: string }>(entries: T[], region: string | null): T[] {
  const prefixes = region ? REGION_PREFIXES[region] : undefined
  if (!prefixes) return entries
  const inRegion = entries.filter((e) => prefixes.some((p) => e.code.startsWith(p)))
  return [...inRegion, ...entries.filter((e) => !inRegion.includes(e))]
}

const regionOrders = new WeakMap<IndexedEntry[], Map<string, IndexedEntry[]>>()

/** The catalogue with the region's codes first (computed once per region per loaded index). */
function orderedForRegion(entries: IndexedEntry[], region: string | null): IndexedEntry[] {
  const prefixes = region ? REGION_PREFIXES[region] : undefined
  if (!region || !prefixes) return entries
  let byRegion = regionOrders.get(entries)
  if (!byRegion) {
    byRegion = new Map()
    regionOrders.set(entries, byRegion)
  }
  let ordered = byRegion.get(region)
  if (!ordered) {
    const inRegion = entries.filter((e) => prefixes.some((p) => e.code.startsWith(p)))
    const inSet = new Set(inRegion)
    ordered = [...inRegion, ...entries.filter((e) => !inSet.has(e))]
    byRegion.set(region, ordered)
  }
  return ordered
}

export async function GET(req: NextRequest) {
  // The index warms up while authorization runs; nothing is returned before auth succeeds.
  const index = loadIndex()
  index.catch(() => {})
  try {
    await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message }, { status: message.startsWith('Forbidden') ? 403 : 401 })
  }
  let sorted: IndexedEntry[]
  try {
    sorted = await index
  } catch {
    return NextResponse.json({ error: 'ICD-10 catalogue unavailable' }, { status: 503 })
  }
  const params = new URL(req.url).searchParams
  const q = params.get('q')?.trim().slice(0, 80) ?? ''
  const region = params.get('region')
  if (!q) return NextResponse.json([])
  // Search the region's codes first, so a broad term ("acute") fills the 80 slots with relevant codes
  // instead of the alphabetically first ones.
  const SORTED = orderedForRegion(sorted, region)
  const respond = (entries: ICD10Entry[]) =>
    NextResponse.json(rankByRegion(entries, region).slice(0, 80).map(({ code, name }) => ({ code, name })))

  const qLower = q.toLowerCase()
  const qTokens = qLower.split(/\s+/).filter(t => t.length >= 3)

  // Phase 1: exact/substring matches ----------------------------------------
  const exactSet = new Set<string>()
  const exact: ICD10Entry[] = []

  // Code prefix (strip dots: "H660" → matches "H66.0")
  const qCode = qLower.replace(/\./g, '')
  for (const e of SORTED) {
    if (e.codeLower.startsWith(qCode) || e.codeLower.startsWith(qLower)) {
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

  if (exact.length >= 5) return respond(exact)

  // Phase 2: word-level Levenshtein fuzzy fallback --------------------------
  // "otetis" (dist 2 from "otitis") scores better than "other specified…"
  if (qTokens.length === 0) {
    return respond(exact)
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

  // No match is an honest empty list — never pad with unrelated codes.
  return respond(combined)
}
