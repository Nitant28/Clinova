import { NextResponse } from 'next/server'
import { getAuthorizedClinicContext } from '@/lib/security/auth'

export type ComorbidityFlag = {
  condition: string
  medication: string
  severity: 'info' | 'caution' | 'avoid'
  note: string
}

export type ComorbidityResult = {
  flags: ComorbidityFlag[]
  warning?: string | null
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
      conditions?: string[]
      patientHistory?: string
    } = {}

    try {
      body = await req.json()
    } catch {
      // Empty body
    }

    const meds = (Array.isArray(body.medications) ? body.medications : []).map(normalize)
    const conditions = (Array.isArray(body.conditions) ? body.conditions : []).map(normalize)
    const historyText = typeof body.patientHistory === 'string' ? normalize(body.patientHistory) : ''

    const allConditions = [...conditions]
    if (historyText) allConditions.push(historyText)

    const flags: ComorbidityFlag[] = []

    // 1. Hypertension + Decongestants (Xylometazoline, Oxymetazoline, Pseudoephedrine)
    const hasHypertension = allConditions.some(
      (c) => c.includes('hypertension') || c.includes('high bp') || c.includes('cardiac') || c.includes('heart'),
    )
    const decongestant = meds.find(
      (m) => m.includes('xylometazoline') || m.includes('otrivin') || m.includes('oxymetazoline') || m.includes('pseudoephedrine'),
    )
    if (hasHypertension && decongestant) {
      flags.push({
        condition: 'Hypertension / Cardiovascular Disease',
        medication: decongestant,
        severity: 'caution',
        note: 'Sympathomimetic decongestants cause vasoconstriction and can elevate blood pressure. Limit duration to <5 days and monitor BP.',
      })
    }

    // 2. Diabetes + Systemic Corticosteroids
    const hasDiabetes = allConditions.some((c) => c.includes('diabetes') || c.includes('diabetic') || c.includes('sugar'))
    const steroid = meds.find(
      (m) => m.includes('deflazacort') || m.includes('prednis') || m.includes('dexamethasone') || m.includes('defcort'),
    )
    if (hasDiabetes && steroid) {
      flags.push({
        condition: 'Diabetes Mellitus',
        medication: steroid,
        severity: 'caution',
        note: 'Systemic glucocorticoids increase hepatic gluconeogenesis and induce insulin resistance, causing significant blood glucose elevations. Monitor blood sugar closely.',
      })
    }

    // 3. Peptic Ulcer / Gastritis + Corticosteroid or NSAID
    const hasGastritis = allConditions.some(
      (c) => c.includes('ulcer') || c.includes('gastritis') || c.includes('gerd') || c.includes('acid'),
    )
    if (hasGastritis && steroid) {
      flags.push({
        condition: 'Peptic Ulcer Disease / Gastritis',
        medication: steroid,
        severity: 'caution',
        note: 'Corticosteroids compromise gastric mucosal defenses. Gastroprotection with a proton pump inhibitor (e.g. Pantoprazole) is recommended.',
      })
    }

    // 4. Glaucoma + Antihistamines / Steroids
    const hasGlaucoma = allConditions.some((c) => c.includes('glaucoma') || c.includes('ocular pressure'))
    const antihistamine = meds.find(
      (m) => m.includes('cetirizine') || m.includes('allegra') || m.includes('avil') || m.includes('pheniramine'),
    )
    if (hasGlaucoma && (antihistamine || steroid)) {
      flags.push({
        condition: 'Glaucoma',
        medication: (antihistamine || steroid) as string,
        severity: 'caution',
        note: 'Anticholinergic or corticosteroid effects may increase intraocular pressure. Use with caution.',
      })
    }

    // 5. Renal Impairment + Aminoglycosides / NSAIDs
    const hasRenal = allConditions.some((c) => c.includes('renal') || c.includes('kidney') || c.includes('ckd'))
    const nsaid = meds.find(
      (m) => m.includes('ibuprofen') || m.includes('diclofenac') || m.includes('combiflam'),
    )
    if (hasRenal && nsaid) {
      flags.push({
        condition: 'Renal Impairment',
        medication: nsaid,
        severity: 'avoid',
        note: 'NSAIDs decrease renal blood flow and can precipitate acute kidney injury. Consider alternative analgesia (e.g. Paracetamol).',
      })
    }

    const warning =
      flags.length > 0
        ? 'Potential comorbidity interaction detected. Review before finalizing.'
        : null

    return NextResponse.json({ flags, alerts: flags, warning })
  } catch {
    return NextResponse.json({ error: 'Could not check comorbidities' }, { status: 500 })
  }
}
