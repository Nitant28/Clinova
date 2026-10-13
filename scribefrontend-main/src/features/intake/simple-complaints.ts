export const PATIENT_COMPLAINTS = {
  ear: [
    { id: 'ear_discharge', en: 'Fluid coming from the ear' },
    { id: 'ear_pain', en: 'Ear pain' },
    { id: 'reduced_hearing', en: 'Hearing is less' },
    { id: 'ear_itching', en: 'Itching in the ear' },
    { id: 'tinnitus', en: 'Ringing in the ear' },
    { id: 'dizziness', en: 'Dizziness or spinning' },
    { id: 'swelling', en: 'Swelling around the ear' },
  ],
  nose: [
    { id: 'nasal_discharge', en: 'Runny nose' },
    { id: 'nasal_obstruction', en: 'Blocked nose' },
    { id: 'sneezing', en: 'Sneezing' },
    { id: 'epistaxis', en: 'Nose bleed' },
    { id: 'headache', en: 'Headache with nose problem' },
    { id: 'smell_disturbance', en: 'Smell is reduced or changed' },
    { id: 'snoring', en: 'Snoring at night' },
  ],
} as const

export type IntakeRegion = keyof typeof PATIENT_COMPLAINTS
