/**
 * Label: unit. Prescription safety engine — substance matching, interaction rules, allergy / age /
 * pregnancy / condition filters, duplicate therapy, route awareness and the HIGH-alert sign gate.
 */
import { normalizeSubstance, substancesFromComposition, substancesFromText } from '@/features/medications/safety/substances'
import {
  VOCABULARY,
  checkMedicationSafety,
  drugsForCheck,
  patientFacts,
  routeOf,
  unresolvedHighAlerts,
  type PatientFacts,
} from '@/features/medications/safety/engine'
import { resolverFor } from '@/features/medications/safety/resolve'
import { CLASSES, INTERACTIONS, PATIENT_RULES } from '@/features/medications/safety/reference'
import { emptyReport } from '@/features/report/sop'
import type { PrescriptionItem } from '@/features/medications/prescription'

let n = 0
function rx(name: string, composition: string | null = null, route = ''): PrescriptionItem {
  n += 1
  return { id: `rx-${n}`, name, composition, manufacturer: null, catalogue: composition ? 'indian_medicines_csv' : 'free_text', dose: '1', route, frequency: 'BD', duration: '5 days', instructions: '', dose_source: 'clinician' }
}
const adult: PatientFacts = { ageYears: 35, allergyText: '', pregnant: false, conditionsText: '' }
const check = (items: PrescriptionItem[], facts: Partial<PatientFacts> = {}, current: Array<{ text: string; status: string }> = []) =>
  checkMedicationSafety(drugsForCheck(items, current), { ...adult, ...facts })
const rules = (alerts: ReturnType<typeof check>) => alerts.map((a) => `${a.severity}:${a.rule}`)

describe('substance matching', () => {
  it('normalises spellings, salts and strengths', () => {
    expect(normalizeSubstance('Amoxycillin  (500mg) ')).toBe('amoxicillin')
    expect(normalizeSubstance('Chlorpheniramine Maleate (4mg)')).toBe('chlorphenamine')
    expect(normalizeSubstance('Escitalopram Oxalate')).toBe('escitalopram')
    expect(normalizeSubstance('Cefpodoxime Proxetil')).toBe('cefpodoxime')
    expect(substancesFromComposition('Amoxycillin (500mg) + Clavulanic Acid (125mg)')).toEqual(['amoxicillin', 'clavulanic acid'])
  })

  it('recognises only known substances and brand hints in free text', () => {
    expect(substancesFromText('Crocin 650 as needed', VOCABULARY)).toEqual(['paracetamol'])
    expect(substancesFromText('Tab Augmentin 625 Duo', VOCABULARY).sort()).toEqual(['amoxicillin', 'clavulanic acid'])
    expect(substancesFromText('steam inhalation and rest', VOCABULARY)).toEqual([])
  })

  it('resolves a typed brand to the ingredients common to every matching product', () => {
    const resolve = resolverFor([
      { nameKey: 'pan 40 tablet', composition: 'Pantoprazole (40mg)' },
      { nameKey: 'pan d capsule', composition: 'Pantoprazole (40mg) + Domperidone (30mg)' },
      { nameKey: 'telma 40 tablet', composition: 'Telmisartan (40mg)' },
    ])
    expect(resolve('Pan')).toBeNull() // under 4 characters: too ambiguous
    expect(resolve('Pan D')).toEqual(['pantoprazole', 'domperidone'])
    expect(resolve('Telma 40 once daily')).toEqual(['telmisartan'])
  })

  it('classifies routes so ear drops and sprays are not treated as systemic', () => {
    expect(routeOf({ name: 'Ciplox Eye/Ear Drops', route: '' })).toBe('ear')
    expect(routeOf({ name: 'Gentamicin', route: 'Ear drops' })).toBe('ear')
    expect(routeOf({ name: 'Otrivin Nasal Spray', route: '' })).toBe('local')
    expect(routeOf({ name: 'Azithral 500 Tablet', route: '' })).toBe('systemic')
    expect(routeOf({ name: 'Ciplox Ear Drops', route: 'Oral' })).toBe('systemic')
  })
})

describe('reference data integrity', () => {
  it('every rule refers to a defined class', () => {
    const refs = [...INTERACTIONS.flatMap((r) => [r.a, r.b]), ...PATIENT_RULES.flatMap((r) => r.refs)]
    for (const ref of refs) if (ref.startsWith('class:')) expect(CLASSES[ref.slice(6)]).toBeDefined()
    expect(new Set(INTERACTIONS.map((r) => r.id)).size).toBe(INTERACTIONS.length)
    expect(new Set(PATIENT_RULES.map((r) => r.id)).size).toBe(PATIENT_RULES.length)
    // Every condition rule names the condition in plain words for the alert title.
    expect(PATIENT_RULES.filter((r) => r.kind === 'condition' && !r.label)).toEqual([])
  })
})

describe('interactions', () => {
  it('flags the documented examples with the right severity', () => {
    expect(rules(check([rx('Methotrexate 7.5'), rx('Naprosyn', 'Naproxen (250mg)')]))).toEqual(['HIGH:methotrexate-nsaid'])
    expect(rules(check([rx('Amlodac', 'Amlodipine (5mg)'), rx('Simvotin', 'Simvastatin (20mg)')]))).toEqual(['MEDIUM:amlodipine-simvastatin'])
  })

  it('keeps only the most severe rule for a pair', () => {
    // clarithromycin + domperidone matches the CYP3A4 rule (HIGH) and two QT rules (MEDIUM).
    const alerts = check([rx('Claribid 500', 'Clarithromycin (500mg)'), rx('Domstal', 'Domperidone (10mg)')])
    expect(rules(alerts)).toEqual(['HIGH:domperidone-cyp3a4'])
    expect(alerts[0].drugs).toHaveLength(2)
  })

  it('checks new prescriptions against the medicines the patient continues, not stopped ones', () => {
    const items = [rx('Zerodol', 'Aceclofenac (100mg)')]
    expect(rules(check(items, {}, [{ text: 'Warfarin 5 mg', status: 'continue' }]))).toEqual(['HIGH:vka-nsaid'])
    expect(check(items, {}, [{ text: 'Warfarin 5 mg', status: 'stopped' }])).toEqual([])
  })

  it('ignores systemic interactions for ear drops and nasal sprays', () => {
    expect(check([rx('Ciplox Ear Drops', 'Ciprofloxacin (0.3% w/v)', 'Ear drops'), rx('Tizan', 'Tizanidine (2mg)')])).toEqual([])
    expect(rules(check([rx('Ciplox 500', 'Ciprofloxacin (500mg)', 'Oral'), rx('Tizan', 'Tizanidine (2mg)')]))).toEqual(['HIGH:cipro-tizanidine'])
  })

  it('gives stable ids so the server re-check matches what the doctor saw', () => {
    const items = [rx('Ultracet', 'Tramadol (37.5mg) + Paracetamol (325mg)'), rx('Nexito', 'Escitalopram Oxalate (10mg)')]
    expect(check(items).map((a) => a.id)).toEqual(check(items).map((a) => a.id))
  })
})

describe('patient-specific checks', () => {
  it('blocks a penicillin for a penicillin-allergic patient and warns on cephalosporins', () => {
    const augmentin = rx('Augmentin 625 Duo Tablet', 'Amoxycillin (500mg) + Clavulanic Acid (125mg)')
    const cef = rx('Zifi 200', 'Cefixime (200mg)')
    const alerts = check([augmentin, cef], { allergyText: 'Penicillin (rash)' })
    expect(rules(alerts)).toEqual(['HIGH:allergy-penicillin', 'MEDIUM:allergy-cross-penicillin'])
    expect(check([augmentin], { allergyText: 'No known drug allergies' })).toEqual([])
    expect(check([augmentin], { allergyText: 'NKDA' })).toEqual([])
  })

  it('catches an allergy written as a drug name', () => {
    expect(rules(check([rx('Flagyl 400', 'Metronidazole (400mg)')], { allergyText: 'allergic to metronidazole' }))).toEqual(['HIGH:allergy-metronidazole'])
  })

  it('applies age limits', () => {
    expect(rules(check([rx('Ecosprin', 'Aspirin (75mg)')], { ageYears: 10 }))).toEqual(['HIGH:age-aspirin'])
    expect(rules(check([rx('Nise', 'Nimesulide (100mg)')], { ageYears: 9 }))).toContain('HIGH:age-nimesulide')
    expect(check([rx('Nise', 'Nimesulide (100mg)')], { ageYears: 30 })).toEqual([])
    expect(rules(check([rx('Avil', 'Pheniramine (25mg)')], { ageYears: 72 }))).toEqual(['MEDIUM:age-elderly-antihistamine'])
  })

  it('blocks codeine/tramadol in a child after tonsillectomy', () => {
    const alerts = check([rx('Ultracet', 'Tramadol (37.5mg) + Paracetamol (325mg)')], { ageYears: 14, conditionsText: 'Post-tonsillectomy pain' })
    expect(rules(alerts)).toEqual(['HIGH:cond-tonsillectomy-codeine'])
  })

  it('applies pregnancy rules only when pregnancy is recorded', () => {
    const report = emptyReport()
    report.past_history = [{ text: 'Pregnancy', source: 'doctor' }]
    const facts = patientFacts(null, report)
    expect(facts.pregnant).toBe(true)
    expect(rules(checkMedicationSafety(drugsForCheck([rx('Telma 40', 'Telmisartan (40mg)')], []), facts))).toEqual(['HIGH:preg-raas'])
    expect(check([rx('Telma 40', 'Telmisartan (40mg)')])).toEqual([])
  })

  it('blocks aminoglycoside ear drops with a perforated eardrum, not quinolone drops (ENT)', () => {
    const conditions = { conditionsText: 'Ear: central perforation | Chronic suppurative otitis media' }
    expect(rules(check([rx('Genticyn Ear Drops', 'Gentamicin (0.3% w/v)', 'Ear drops')], conditions))).toEqual(['HIGH:cond-perforation-ototoxic-drops'])
    expect(check([rx('Ciplox Ear Drops', 'Ciprofloxacin (0.3% w/v)', 'Ear drops')], conditions)).toEqual([])
  })

  it('reads allergies from check-in and from "Allergy:" history items', () => {
    const report = { ...emptyReport(), past_history: [{ text: 'Allergy: sulfa drugs', source: 'transcript' as const }] }
    const facts = patientFacts({ age: 40, known_allergies: 'Penicillin' }, report)
    expect(facts.allergyText).toBe('Penicillin; Allergy: sulfa drugs')
    expect(facts.ageYears).toBe(40)
  })
})

describe('duplicate therapy', () => {
  it('blocks paracetamol in two products and warns on two drugs of one class', () => {
    expect(rules(check([rx('Dolo 650', 'Paracetamol (650mg)'), rx('Sinarest', 'Paracetamol (500mg) + Phenylephrine (10mg)')]))).toEqual(['HIGH:duplicate-paracetamol'])
    expect(rules(check([rx('Montair LC', 'Montelukast (10mg) + Levocetirizine (5mg)'), rx('Allegra 120', 'Fexofenadine (120mg)')]))).toEqual([
      'MEDIUM:duplicate-class-antihistamine',
    ])
  })

  it('tells the doctor when the patient already takes the same medicine', () => {
    const alerts = check([rx('Crocin 650', 'Paracetamol (650mg)')], {}, [{ text: 'Paracetamol 650 mg as needed', status: 'continue' }])
    expect(alerts[0]).toMatchObject({ severity: 'HIGH', kind: 'duplicate' })
    expect(alerts[0].risk).toMatch(/already takes/)
  })
})

describe('sign gate', () => {
  it('needs a justification of at least 10 characters for every HIGH alert', () => {
    const alerts = check([rx('Augmentin 625', 'Amoxycillin (500mg) + Clavulanic Acid (125mg)')], { allergyText: 'penicillin' })
    expect(unresolvedHighAlerts(alerts, [])).toHaveLength(1)
    expect(unresolvedHighAlerts(alerts, [{ alert_id: alerts[0].id, title: '', reason: 'ok' }])).toHaveLength(1)
    expect(unresolvedHighAlerts(alerts, [{ alert_id: alerts[0].id, title: '', reason: 'Tolerated amoxicillin in 2025; rash was to penicillin V' }])).toHaveLength(0)
  })

  it('returns nothing when no medicine is prescribed', () => {
    expect(checkMedicationSafety(drugsForCheck([], [{ text: 'Warfarin', status: 'continue' }]), adult)).toEqual([])
  })
})
