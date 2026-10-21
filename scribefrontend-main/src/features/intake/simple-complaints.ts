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
  throat: [
    { id: 'sore_throat', en: 'Sore throat or throat pain' },
    { id: 'difficulty_swallowing', en: 'Difficulty swallowing' },
    { id: 'painful_swallowing', en: 'Pain while swallowing' },
    { id: 'voice_change', en: 'Hoarse or changed voice' },
    { id: 'foreign_body_sensation', en: 'Feeling of something stuck in the throat' },
    { id: 'neck_swelling', en: 'Swelling or lump in the neck' },
    { id: 'recurrent_throat_infections', en: 'Repeated throat infections' },
  ],
} as const

export const INTAKE_REGIONS = Object.keys(PATIENT_COMPLAINTS) as Array<keyof typeof PATIENT_COMPLAINTS>

export type IntakeRegion = keyof typeof PATIENT_COMPLAINTS
