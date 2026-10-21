import { promises as fs } from 'fs'
import path from 'path'

/**
 * Searchable medicine catalogue backed by data/medications/indian_medicines.csv
 * (brand name, manufacturer, pack, active-ingredient composition). Reference data only — no PHI —
 * so it is safe to cache per server instance across users.
 *
 * The dataset contains NO dosing information. Results therefore carry no default dose, frequency
 * or duration: the clinician enters those, or applies an approved dosing rule (see ./dosing).
 */

export type CatalogueMedication = {
  id: string
  brand_name: string
  generic_name: string | null
  composition: string | null
  manufacturer: string | null
  pack: string | null
  source: 'indian_medicines_csv'
}

type Indexed = CatalogueMedication & { nameKey: string; compositionKey: string }

export const CATALOGUE_PATH = path.join(process.cwd(), 'data', 'medications', 'indian_medicines.csv')

/** Minimal RFC 4180 line parser (fields may be quoted; no embedded newlines in this dataset). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      out.push(field)
      field = ''
    } else {
      field += ch
    }
  }
  out.push(field)
  return out
}

function clean(value: string | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim()
}

/** "Amoxycillin  (500mg) " + " Clavulanic Acid (125mg)" → "Amoxycillin (500mg) + Clavulanic Acid (125mg)" */
export function compositionFrom(c1?: string, c2?: string): string | null {
  const parts = [clean(c1), clean(c2)].filter(Boolean)
  return parts.length ? parts.join(' + ') : null
}

/** Active ingredient names without strengths: "Amoxycillin + Clavulanic Acid". */
export function genericFromComposition(composition: string | null): string | null {
  if (!composition) return null
  const names = composition
    .split('+')
    .map((p) => p.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  return names.length ? names.join(' + ') : null
}

export function parseCatalogueCsv(text: string): Indexed[] {
  const lines = text.split(/\r?\n/)
  const header = parseCsvLine(lines[0] ?? '').map((h) => h.trim().toLowerCase())
  const col = (name: string) => header.indexOf(name)
  const iId = col('id')
  const iName = col('name')
  const iDisc = col('is_discontinued')
  const iMfr = col('manufacturer_name')
  const iType = col('type')
  const iPack = col('pack_size_label')
  const iC1 = col('short_composition1')
  const iC2 = col('short_composition2')
  if (iName < 0 || iC1 < 0) throw new Error('Medication catalogue header is not recognised')

  const out: Indexed[] = []
  for (let n = 1; n < lines.length; n++) {
    const line = lines[n]
    if (!line) continue
    const f = parseCsvLine(line)
    if (f.length < header.length) continue
    if (iDisc >= 0 && clean(f[iDisc]).toUpperCase() === 'TRUE') continue
    if (iType >= 0 && clean(f[iType]) && clean(f[iType]).toLowerCase() !== 'allopathy') continue
    const name = clean(f[iName])
    if (!name) continue
    const composition = compositionFrom(f[iC1], iC2 >= 0 ? f[iC2] : undefined)
    out.push({
      id: `in-${clean(f[iId]) || n}`,
      brand_name: name,
      generic_name: genericFromComposition(composition),
      composition,
      manufacturer: clean(f[iMfr]) || null,
      pack: clean(f[iPack]) || null,
      source: 'indian_medicines_csv',
      nameKey: name.toLowerCase(),
      compositionKey: (composition ?? '').toLowerCase(),
    })
  }
  return out
}

let cache: Promise<Indexed[]> | null = null

export function loadCatalogue(): Promise<Indexed[]> {
  if (!cache) {
    cache = fs
      .readFile(CATALOGUE_PATH, 'utf8')
      .then(parseCatalogueCsv)
      .catch((err) => {
        cache = null
        throw err
      })
  }
  return cache
}

/** Brand-name prefix matches first, then brand substring, then composition (active ingredient) matches. */
export function searchCatalogue(entries: Indexed[], query: string, limit = 25): CatalogueMedication[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ')
  if (q.length < 2) return []
  const prefix: Indexed[] = []
  const brand: Indexed[] = []
  const comp: Indexed[] = []
  for (const e of entries) {
    if (e.nameKey.startsWith(q)) {
      prefix.push(e)
      if (prefix.length >= limit) break
    } else if (e.nameKey.includes(q)) {
      if (brand.length < limit) brand.push(e)
    } else if (e.compositionKey.includes(q)) {
      if (comp.length < limit) comp.push(e)
    }
  }
  prefix.sort((a, b) => a.nameKey.length - b.nameKey.length || a.nameKey.localeCompare(b.nameKey))
  return [...prefix, ...brand, ...comp].slice(0, limit).map(({ nameKey: _n, compositionKey: _c, ...rest }) => rest)
}
