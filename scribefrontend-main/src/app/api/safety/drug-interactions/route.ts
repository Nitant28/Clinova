import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'

export type DrugInteraction = {
  severity: 'minor' | 'moderate' | 'major' | 'unknown'
  description: string
  drugs: string[]
  pair?: string[]
}

export type DrugInteractionResult = {
  interactions: DrugInteraction[]
  warning?: string | null
  warnings?: string[]
}

function normalize(s: string): string {
  return s.trim().toLowerCase()
}

export async function POST(req: Request) {
  // Patient allergies/conditions are sent here, so only authenticated clinic members may call it.
  try {
    await getAuthorizedClinicContext()
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unauthorized'
    return NextResponse.json({ error: message }, { status: message.startsWith('Forbidden') ? 403 : 401 })
  }
  try {
    let body: {
      medications?: string[]
      existingMedications?: string[]
      allergies?: string[]
    } = {}

    try {
      body = await req.json()
    } catch {
      // Empty body
    }

    const meds = Array.isArray(body.medications) ? body.medications : []
    const existing = Array.isArray(body.existingMedications) ? body.existingMedications : []
    const allergies = Array.isArray(body.allergies) ? body.allergies : []

    const allPrescribed = [...meds, ...existing].map(normalize)
    const interactions: DrugInteraction[] = []

    // 1. Quinolone + Antacid / Cation check
    const quinoloneMed = allPrescribed.find((m) =>
      m.includes('cipro') || m.includes('oflox') || m.includes('levoflox'),
    )
    const antacidMed = allPrescribed.find((m) =>
      m.includes('mucaine') ||
      m.includes('aluminium') ||
      m.includes('magnesium') ||
      m.includes('antacid') ||
      m.includes('gelusil'),
    )

    if (quinoloneMed && antacidMed) {
      interactions.push({
        severity: 'moderate',
        description:
          'Chelation interaction: Co-administration of fluoroquinolones with magnesium/aluminium-containing antacids significantly reduces antibiotic absorption. Space doses by at least 2 hours.',
        drugs: ['Fluoroquinolone', 'Antacid'],
        pair: [quinoloneMed, antacidMed],
      })
    }

    // 2. Corticosteroids + NSAIDs
    const steroidMed = allPrescribed.find((m) =>
      m.includes('deflazacort') ||
      m.includes('prednis') ||
      m.includes('dexamethasone') ||
      m.includes('defcort'),
    )
    const nsaidMed = allPrescribed.find((m) =>
      m.includes('ibuprofen') ||
      m.includes('diclofenac') ||
      m.includes('naproxen') ||
      m.includes('aspirin') ||
      m.includes('combiflam'),
    )

    if (steroidMed && nsaidMed) {
      interactions.push({
        severity: 'major',
        description:
          'Marked increase in gastrointestinal ulceration and bleeding risk when systemic corticosteroids are combined with NSAIDs. Consider co-prescribing gastroprotection (e.g. Pantoprazole).',
        drugs: ['Systemic Corticosteroid', 'NSAID'],
        pair: [steroidMed, nsaidMed],
      })
    }

    // 3. Duplicate Antihistamines
    const antihistamines = allPrescribed.filter((m) =>
      m.includes('cetirizine') ||
      m.includes('fexofenadine') ||
      m.includes('allegra') ||
      m.includes('cetzine') ||
      m.includes('avil') ||
      m.includes('pheniramine') ||
      m.includes('montair lc'),
    )
    if (antihistamines.length >= 2) {
      interactions.push({
        severity: 'minor',
        description:
          'Therapeutic duplication: Multiple antihistamines detected. May cause excessive sedation or anticholinergic effects without added efficacy.',
        drugs: antihistamines.slice(0, 2),
        pair: antihistamines.slice(0, 2),
      })
    }

    // 4. Duplicate Antibiotics
    const antibiotics = allPrescribed.filter((m) =>
      m.includes('augmentin') ||
      m.includes('amoxicillin') ||
      m.includes('azithral') ||
      m.includes('azithromycin') ||
      m.includes('cefixime') ||
      m.includes('taxim'),
    )
    if (antibiotics.length >= 2) {
      interactions.push({
        severity: 'moderate',
        description:
          'Therapeutic duplication: Multiple systemic antibiotics detected. Verify dual-coverage clinical indication.',
        drugs: antibiotics.slice(0, 2),
        pair: antibiotics.slice(0, 2),
      })
    }

    // 5. Penicillin Allergy Cross-Reactivity
    const hasPenicillinAllergy = allergies.some((a) =>
      normalize(a).includes('penicillin') ||
      normalize(a).includes('amoxicillin') ||
      normalize(a).includes('beta-lactam'),
    )
    const hasPenicillinMed = allPrescribed.find((m) =>
      m.includes('amoxicillin') || m.includes('augmentin') || m.includes('ampicillin'),
    )

    if (hasPenicillinAllergy && hasPenicillinMed) {
      interactions.push({
        severity: 'major',
        description:
          'CRITICAL ALLERGY ALERT: Patient has a recorded Penicillin allergy. Prescription of Amoxicillin / Augmentin carries high risk of severe hypersensitivity or anaphylaxis.',
        drugs: ['Penicillin Allergy', 'Amoxicillin/Augmentin'],
        pair: ['Penicillin Allergy', hasPenicillinMed],
      })
    }

    const warning =
      interactions.length > 0
        ? 'Potential interaction detected. Review before finalizing.'
        : null

    const warnings = interactions.map((i) => i.description)
    if (warning) warnings.unshift(warning)

    return NextResponse.json({ interactions, warning, warnings })
  } catch {
    return NextResponse.json({ error: 'Could not check interactions' }, { status: 500 })
  }
}
