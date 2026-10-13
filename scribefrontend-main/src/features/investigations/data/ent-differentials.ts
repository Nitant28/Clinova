export type EntDifferential = {
  id: string
  region: 'ear' | 'nose' | 'both'
  symptoms: string[]
  label: string
  explanation: string
  icd10: string
  icd10Name: string
}

export const ENT_DIFFERENTIALS: EntDifferential[] = [
  {
    id: 'aom',
    region: 'ear',
    symptoms: ['ear_pain', 'ear_discharge', 'reduced_hearing', 'fever'],
    label: 'Acute otitis media',
    explanation: 'Acute middle-ear infection. Typical with ear pain, fever, and a bulging tympanic membrane.',
    icd10: 'H6690',
    icd10Name: 'Otitis media, unspecified, unspecified ear',
  },
  {
    id: 'csom',
    region: 'ear',
    symptoms: ['ear_discharge', 'reduced_hearing'],
    label: 'Chronic suppurative otitis media',
    explanation: 'Persistent ear discharge through a perforation, often with hearing loss.',
    icd10: 'H663X9',
    icd10Name: 'Other chronic suppurative otitis media, unspecified ear',
  },
  {
    id: 'otitis_externa',
    region: 'ear',
    symptoms: ['ear_pain', 'ear_itching', 'ear_discharge', 'swelling'],
    label: 'Otitis externa',
    explanation: 'Infection of the ear canal (swimmer’s ear). Pain on tragal pressure is characteristic.',
    icd10: 'H6090',
    icd10Name: 'Unspecified otitis externa, unspecified ear',
  },
  {
    id: 'ome',
    region: 'ear',
    symptoms: ['reduced_hearing', 'ear_pain'],
    label: 'Otitis media with effusion',
    explanation: 'Fluid in the middle ear without acute infection. Hearing often feels blocked.',
    icd10: 'H6590',
    icd10Name: 'Unspecified nonsuppurative otitis media, unspecified ear',
  },
  {
    id: 'otomycosis',
    region: 'ear',
    symptoms: ['ear_itching', 'ear_discharge'],
    label: 'Otomycosis',
    explanation: 'Fungal canal infection. Itching is often more prominent than pain.',
    icd10: 'H608',
    icd10Name: 'Other otitis externa',
  },
  {
    id: 'tinnitus_snhl',
    region: 'ear',
    symptoms: ['tinnitus', 'reduced_hearing'],
    label: 'Sensorineural hearing loss with tinnitus',
    explanation: 'Inner-ear or nerve hearing loss. Confirm with audiometry before treating as conductive disease.',
    icd10: 'H9110',
    icd10Name: 'Presbycusis, unspecified ear',
  },
  {
    id: 'bppv',
    region: 'ear',
    symptoms: ['dizziness'],
    label: 'Benign paroxysmal positional vertigo',
    explanation: 'Brief spinning triggered by head position. Dix–Hallpike is the clinical test.',
    icd10: 'H8110',
    icd10Name: 'Benign paroxysmal vertigo, unspecified ear',
  },
  {
    id: 'meniere',
    region: 'ear',
    symptoms: ['dizziness', 'tinnitus', 'reduced_hearing'],
    label: 'Ménière disease',
    explanation: 'Episodic vertigo with fluctuating hearing loss, tinnitus, and aural fullness.',
    icd10: 'H8109',
    icd10Name: 'Ménière disease, unspecified ear',
  },
  {
    id: 'mastoiditis',
    region: 'ear',
    symptoms: ['swelling', 'ear_pain', 'ear_discharge'],
    label: 'Acute mastoiditis',
    explanation: 'Post-auricular swelling and tenderness after otitis media. Needs urgent review.',
    icd10: 'H7000',
    icd10Name: 'Acute mastoiditis without complications, unspecified ear',
  },
  {
    id: 'allergic_rhinitis',
    region: 'nose',
    symptoms: ['sneezing', 'nasal_discharge', 'nasal_obstruction', 'itching_nose_eyes'],
    label: 'Allergic rhinitis',
    explanation: 'Itchy nose, sneezing, and watery discharge, often seasonal or perennial.',
    icd10: 'J301',
    icd10Name: 'Allergic rhinitis due to pollen',
  },
  {
    id: 'acute_rs',
    region: 'nose',
    symptoms: ['nasal_discharge', 'nasal_obstruction', 'headache', 'fever'],
    label: 'Acute rhinosinusitis',
    explanation: 'Blocked nose, facial pressure, and mucopurulent discharge of short duration.',
    icd10: 'J01',
    icd10Name: 'Acute sinusitis',
  },
  {
    id: 'chronic_rs',
    region: 'nose',
    symptoms: ['nasal_obstruction', 'nasal_discharge', 'smell_disturbance', 'headache'],
    label: 'Chronic rhinosinusitis',
    explanation: 'Nasal blockage and discharge lasting more than 12 weeks. Examine for polyps.',
    icd10: 'J32',
    icd10Name: 'Chronic sinusitis',
  },
  {
    id: 'dns',
    region: 'nose',
    symptoms: ['nasal_obstruction', 'snoring'],
    label: 'Deviated nasal septum',
    explanation: 'Structural blockage, often unilateral. Diagnosis is clinical on anterior rhinoscopy.',
    icd10: 'J342',
    icd10Name: 'Deviated nasal septum',
  },
  {
    id: 'epistaxis_ant',
    region: 'nose',
    symptoms: ['epistaxis'],
    label: 'Anterior epistaxis (Little’s area)',
    explanation: 'Most common nosebleed source. Look for a bleeding point on the septum.',
    icd10: 'R040',
    icd10Name: 'Epistaxis',
  },
  {
    id: 'nasal_polyps',
    region: 'nose',
    symptoms: ['nasal_obstruction', 'smell_disturbance', 'nasal_discharge'],
    label: 'Nasal polyps',
    explanation: 'Pale grape-like masses causing blockage and reduced smell, often bilateral.',
    icd10: 'J33',
    icd10Name: 'Nasal polyp',
  },
  {
    id: 'osa_snoring',
    region: 'nose',
    symptoms: ['snoring', 'nasal_obstruction'],
    label: 'Snoring / possible sleep-disordered breathing',
    explanation: 'Night snoring with obstruction. Screen for apnoea symptoms before attributing to nose alone.',
    icd10: 'G4733',
    icd10Name: 'Obstructive sleep apnea (adult) (pediatric)',
  },
]

export function differentialsFor(region: 'ear' | 'nose', symptomIds: string[]): EntDifferential[] {
  const matched = ENT_DIFFERENTIALS.filter((d) => {
    if (d.region !== region && d.region !== 'both') return false
    if (!symptomIds.length) return true
    return d.symptoms.some((s) => symptomIds.includes(s))
  })
  const rest = ENT_DIFFERENTIALS.filter((d) => (d.region === region || d.region === 'both') && !matched.includes(d))
  return [...matched, ...rest]
}
