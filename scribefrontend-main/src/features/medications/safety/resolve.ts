/**
 * Server-only: maps a typed medicine name ("Augmentin 625", "Telma 40", "Pan D") to its active substances
 * using the medicine catalogue. When several products share the name prefix, only the substances common to
 * all of them are returned ("Pan" → pantoprazole), so an ambiguous name never invents an ingredient.
 */
import { loadCatalogue } from '@/features/medications/catalogue'
import type { SubstanceResolver } from './engine'
import { substancesFromComposition } from './substances'

type Entry = { nameKey: string; composition: string | null }

const cache = new Map<string, string[] | null>()
const MAX_CACHE = 5000
const MAX_MATCHES = 300

/** A name prefix matches a product when it ends at a word boundary ("telma 40" → "telma 40 tablet", "allegra 120" → "allegra 120mg"). */
function prefixMatches(nameKey: string, prefix: string): boolean {
  if (!nameKey.startsWith(prefix)) return false
  const next = nameKey.charAt(prefix.length)
  return next === '' || next === ' ' || next === '-' || (/\d$/.test(prefix) && /[a-z]/.test(next))
}

/** Ingredients found in at least this share of the products with the name (tolerates an odd variant, e.g. a spray). */
const CONSENSUS = 0.8

function resolvePrefix(entries: Entry[], prefix: string): string[] | null {
  // "pan d" is listed as "Pan-D": accept either spelling.
  const hyphenated = prefix.includes(' ') ? prefix.replace(/ /g, '-') : null
  const counts = new Map<string, number>()
  let products = 0
  for (const e of entries) {
    if (!prefixMatches(e.nameKey, prefix) && !(hyphenated && prefixMatches(e.nameKey, hyphenated))) continue
    const subs = substancesFromComposition(e.composition)
    if (!subs.length) continue
    products++
    for (const s of subs) counts.set(s, (counts.get(s) ?? 0) + 1)
    if (products >= MAX_MATCHES) break
  }
  if (!products) return null
  const agreed = Array.from(counts.entries())
    .filter(([, c]) => c / products >= CONSENSUS)
    .map(([s]) => s)
  return agreed.length ? agreed : null
}

export function resolverFor(entries: Entry[]): SubstanceResolver {
  return (name) => {
    const key = name.toLowerCase().replace(/[^a-z0-9 -]+/g, ' ').replace(/\s+/g, ' ').trim()
    if (key.length < 4) return null
    if (cache.has(key)) return cache.get(key) ?? null
    const words = key.split(' ')
    let result: string[] | null = null
    // Longest prefix first: "augmentin 625 duo tablet" → "augmentin 625 duo" → … → "augmentin".
    for (let n = Math.min(words.length, 4); n >= 1 && !result; n--) {
      const prefix = words.slice(0, n).join(' ')
      if (prefix.length >= 4) result = resolvePrefix(entries, prefix)
    }
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string)
    cache.set(key, result)
    return result
  }
}

/** Resolver backed by the on-disk catalogue; undefined if the catalogue cannot load (checks still run on compositions). */
export async function catalogueResolver(): Promise<SubstanceResolver | undefined> {
  try {
    return resolverFor(await loadCatalogue())
  } catch {
    return undefined
  }
}
