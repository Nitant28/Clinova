/**
 * Structured prescription rows, stored as JSON in consultations.current_medications.
 * Every clinical field starts empty: nothing is pre-filled from the catalogue (it has no dosing data).
 * dose_source records whether the clinician typed the dose or applied an approved rule suggestion.
 */

export type PrescriptionItem = {
  id: string
  name: string
  composition: string | null
  manufacturer: string | null
  catalogue: 'indian_medicines_csv' | 'free_text'
  dose: string
  route: string
  frequency: string
  duration: string
  instructions: string
  dose_source: 'clinician' | `rule:${string}`
}

export const ROUTE_OPTIONS = ['Oral', 'Ear drops', 'Nasal spray', 'Nasal drops', 'Topical', 'Gargle', 'Inhalation', 'Injection', 'Other']

function asString(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

export function newPrescriptionItem(input: {
  name: string
  composition?: string | null
  manufacturer?: string | null
  catalogue?: PrescriptionItem['catalogue']
}): PrescriptionItem {
  return {
    id: globalThis.crypto.randomUUID(),
    name: input.name.trim(),
    composition: input.composition ?? null,
    manufacturer: input.manufacturer ?? null,
    catalogue: input.catalogue ?? 'indian_medicines_csv',
    dose: '',
    route: '',
    frequency: '',
    duration: '',
    instructions: '',
    dose_source: 'clinician',
  }
}

/**
 * Reads stored prescriptions. Accepts the structured JSON form and the older shapes (the previous
 * workspace JSON with `dosage`/`genericName`, or plain text lines) without inventing values.
 */
export function parsePrescriptions(stored: string | null | undefined): PrescriptionItem[] {
  if (!stored?.trim()) return []
  try {
    const parsed = JSON.parse(stored)
    if (Array.isArray(parsed)) {
      return parsed
        .filter((row) => row && typeof row === 'object')
        .map((row: Record<string, unknown>, index) => ({
          id: asString(row.id) || `legacy-${index}`,
          name: asString(row.name) || 'Unnamed medication',
          composition: asString(row.composition) || asString(row.genericName) || null,
          manufacturer: asString(row.manufacturer) || null,
          catalogue: row.catalogue === 'indian_medicines_csv' ? 'indian_medicines_csv' : 'free_text',
          dose: asString(row.dose) || asString(row.dosage),
          route: asString(row.route),
          frequency: asString(row.frequency),
          duration: asString(row.duration),
          instructions: asString(row.instructions),
          dose_source:
            typeof row.dose_source === 'string' && row.dose_source.startsWith('rule:')
              ? (row.dose_source as `rule:${string}`)
              : 'clinician',
        }))
    }
  } catch {
    // plain text (older wizard format) handled below
  }
  return stored
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => ({
      id: `legacy-${index}`,
      name: line,
      composition: null,
      manufacturer: null,
      catalogue: 'free_text' as const,
      dose: '',
      route: '',
      frequency: '',
      duration: '',
      instructions: '',
      dose_source: 'clinician' as const,
    }))
}

export function serializePrescriptions(items: PrescriptionItem[]): string {
  return JSON.stringify(items)
}

/** Rows that cannot be signed: a prescription needs at least dose and frequency from the clinician. */
export function incompletePrescriptions(items: PrescriptionItem[]): PrescriptionItem[] {
  return items.filter((i) => !i.dose.trim() || !i.frequency.trim())
}

export function formatPrescriptionsForNote(items: PrescriptionItem[]): string {
  if (!items.length) return ''
  return items
    .map((i, n) => {
      const detail = [i.dose, i.route, i.frequency, i.duration ? `for ${i.duration}` : '', i.instructions].filter((v) => v && v.trim()).join(', ')
      const comp = i.composition ? ` [${i.composition}]` : ''
      const src = i.dose_source.startsWith('rule:') ? ' (dose from approved rule, verified by doctor)' : ''
      return `${n + 1}. ${i.name}${comp}${detail ? ` — ${detail}` : ''}${src}`
    })
    .join('\n')
}
