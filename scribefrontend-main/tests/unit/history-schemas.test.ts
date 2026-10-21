import { EAR_HISTORY } from '@/features/questionnaire/schemas/ear'
import { NOSE_HISTORY } from '@/features/questionnaire/schemas/nose'
import { HISTORY_SCHEMAS } from '@/features/questionnaire/schemas'
import { THROAT_HISTORY } from '@/features/questionnaire/schemas/throat'
import { PATIENT_COMPLAINTS } from '@/features/intake/simple-complaints'

describe('EAR_HISTORY schema', () => {
  it('has region set to "ear"', () => {
    expect(EAR_HISTORY.region).toBe('ear')
  })

  it('has at least one chief complaint', () => {
    expect(EAR_HISTORY.chief_complaints.length).toBeGreaterThan(0)
  })

  it('every complaint has a non-empty id and label', () => {
    for (const c of EAR_HISTORY.chief_complaints) {
      expect(typeof c.id).toBe('string')
      expect(c.id.length).toBeGreaterThan(0)
      expect(typeof c.label).toBe('string')
      expect(c.label.length).toBeGreaterThan(0)
    }
  })

  it('every detail field has a non-empty options array or empty array (for boolean fields)', () => {
    for (const c of EAR_HISTORY.chief_complaints) {
      for (const d of c.details) {
        expect(Array.isArray(d.options)).toBe(true)
        expect(['single_select', 'multi_select']).toContain(d.type)
      }
    }
  })

  it('contains ear_discharge with side and duration fields', () => {
    const discharge = EAR_HISTORY.chief_complaints.find(c => c.id === 'ear_discharge')
    expect(discharge).toBeDefined()
    const fieldIds = discharge!.details.map(d => d.id)
    expect(fieldIds).toContain('side')
    expect(fieldIds).toContain('duration')
  })

  it('duration field options contain the three standard ranges', () => {
    for (const c of EAR_HISTORY.chief_complaints) {
      const dur = c.details.find(d => d.id === 'duration')
      if (dur) {
        expect(dur.options).toContain('<1 week')
        expect(dur.options).toContain('>1 week to <3 months')
        expect(dur.options).toContain('>3 months')
      }
    }
  })

  it('has no duplicate symptom ids', () => {
    const ids = EAR_HISTORY.chief_complaints.map(c => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('NOSE_HISTORY schema', () => {
  it('has region set to "nose"', () => {
    expect(NOSE_HISTORY.region).toBe('nose')
  })

  it('has at least one chief complaint', () => {
    expect(NOSE_HISTORY.chief_complaints.length).toBeGreaterThan(0)
  })

  it('contains nasal_discharge with duration and character', () => {
    const nd = NOSE_HISTORY.chief_complaints.find(c => c.id === 'nasal_discharge')
    expect(nd).toBeDefined()
    const fieldIds = nd!.details.map(d => d.id)
    expect(fieldIds).toContain('duration')
    expect(fieldIds).toContain('character')
  })

  it('epistaxis lifestyle_disorders is multi_select with Other option', () => {
    const epistaxis = NOSE_HISTORY.chief_complaints.find(c => c.id === 'epistaxis')
    expect(epistaxis).toBeDefined()
    const lifestyle = epistaxis!.details.find(d => d.id === 'lifestyle_disorders')
    expect(lifestyle).toBeDefined()
    expect(lifestyle!.type).toBe('multi_select')
    expect(lifestyle!.options).toContain('Other')
  })

  it('associated_symptoms has an "other" MCQ field', () => {
    const assoc = NOSE_HISTORY.chief_complaints.find(c => c.id === 'associated_symptoms')
    expect(assoc).toBeDefined()
    const other = assoc!.details.find(d => d.id === 'other')
    expect(other).toBeDefined()
    expect(other!.type).toBe('multi_select')
    expect(other!.options.length).toBeGreaterThan(0)
  })

  it('has no duplicate symptom ids', () => {
    const ids = NOSE_HISTORY.chief_complaints.map(c => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('HISTORY_SCHEMAS index', () => {
  it('exports both ear and nose', () => {
    expect(HISTORY_SCHEMAS).toHaveProperty('ear')
    expect(HISTORY_SCHEMAS).toHaveProperty('nose')
  })

  it('exports throat as an anatomical region', () => {
    expect(HISTORY_SCHEMAS).toHaveProperty('throat')
    expect(HISTORY_SCHEMAS.throat.region).toBe('throat')
    expect(HISTORY_SCHEMAS.throat.chief_complaints.length).toBeGreaterThan(0)
  })

  it('schemas match their individual exports', () => {
    expect(HISTORY_SCHEMAS['ear']).toBe(EAR_HISTORY)
    expect(HISTORY_SCHEMAS['nose']).toBe(NOSE_HISTORY)
    expect(HISTORY_SCHEMAS['throat']).toBe(THROAT_HISTORY)
  })

  it('every schema has unique symptom ids and non-empty options', () => {
    for (const schema of Object.values(HISTORY_SCHEMAS)) {
      const ids = schema.chief_complaints.map((s) => s.id)
      expect(new Set(ids).size).toBe(ids.length)
      for (const s of schema.chief_complaints) {
        for (const f of s.details) expect(f.options.length).toBeGreaterThan(0)
      }
    }
  })

  it('patient intake tags map to schema symptom ids for every region', () => {
    for (const region of Object.keys(PATIENT_COMPLAINTS) as Array<keyof typeof PATIENT_COMPLAINTS>) {
      const schemaIds = new Set(HISTORY_SCHEMAS[region].chief_complaints.map((s) => s.id))
      for (const tag of PATIENT_COMPLAINTS[region]) {
        expect(schemaIds.has(tag.id)).toBe(true)
      }
    }
  })
})
