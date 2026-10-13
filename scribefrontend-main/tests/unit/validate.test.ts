import { validate } from '@/features/questionnaire/services/history-extraction'
import { EAR_HISTORY } from '@/features/questionnaire/schemas/ear'
import { NOSE_HISTORY } from '@/features/questionnaire/schemas/nose'

describe('validate() — extract-history', () => {
  describe('input guards', () => {
    it('returns [] for null input', () => {
      expect(validate(null, EAR_HISTORY)).toEqual([])
    })

    it('returns [] for non-object input', () => {
      expect(validate('bad', EAR_HISTORY)).toEqual([])
      expect(validate(42, EAR_HISTORY)).toEqual([])
    })

    it('returns [] when detected key is missing', () => {
      expect(validate({}, EAR_HISTORY)).toEqual([])
    })

    it('returns [] when detected is not an array', () => {
      expect(validate({ detected: 'nope' }, EAR_HISTORY)).toEqual([])
    })

    it('returns [] for an empty detected array', () => {
      expect(validate({ detected: [] }, EAR_HISTORY)).toEqual([])
    })
  })

  describe('symptom validation', () => {
    it('accepts a valid symptom with matching option values', () => {
      const raw = {
        detected: [{
          symptom_id: 'ear_discharge',
          evidence: 'yellow discharge from ear',
          details: { side: 'Right Ear', duration: '<1 week', type: null },
        }],
      }
      const result = validate(raw, EAR_HISTORY)
      expect(result).toHaveLength(1)
      expect(result[0].symptom_id).toBe('ear_discharge')
      expect(result[0].evidence).toBe('yellow discharge from ear')
      expect(result[0].details.side).toBe('Right Ear')
      expect(result[0].details.duration).toBe('<1 week')
    })

    it('rejects a symptom_id not in the schema', () => {
      const raw = {
        detected: [{ symptom_id: 'invented_symptom', evidence: 'test', details: {} }],
      }
      expect(validate(raw, EAR_HISTORY)).toEqual([])
    })

    it('nullifies a detail value that is not in the allowed options', () => {
      const raw = {
        detected: [{
          symptom_id: 'ear_discharge',
          evidence: 'discharge noted',
          details: { side: 'Invalid Side', duration: '<1 week' },
        }],
      }
      const result = validate(raw, EAR_HISTORY)
      expect(result[0].details.side).toBeNull()
      expect(result[0].details.duration).toBe('<1 week')
    })

    it('nullifies all details when details object is missing', () => {
      const raw = {
        detected: [{ symptom_id: 'ear_discharge', evidence: 'noted', details: null }],
      }
      const result = validate(raw, EAR_HISTORY)
      expect(result).toHaveLength(1)
      for (const val of Object.values(result[0].details)) {
        expect(val).toBeNull()
      }
    })

    it('skips items without symptom_id or evidence strings', () => {
      const raw = {
        detected: [
          { symptom_id: 123, evidence: 'noted', details: {} },
          { symptom_id: 'ear_pain', details: {} }, // missing evidence
        ],
      }
      expect(validate(raw, EAR_HISTORY)).toEqual([])
    })

    it('validates multiple symptoms from the same schema', () => {
      const raw = {
        detected: [
          { symptom_id: 'ear_discharge', evidence: 'discharge', details: { side: 'Left Ear', duration: '>3 months' } },
          { symptom_id: 'ear_pain', evidence: 'pain in ear', details: { side: 'Right Ear', duration: '<1 week' } },
        ],
      }
      const result = validate(raw, EAR_HISTORY)
      expect(result).toHaveLength(2)
      expect(result.map(r => r.symptom_id)).toEqual(['ear_discharge', 'ear_pain'])
    })
  })

  describe('multi_select field handling', () => {
    it('accepts an array of valid options for multi_select', () => {
      const raw = {
        detected: [{
          symptom_id: 'epistaxis',
          evidence: 'has hypertension and liver disease',
          details: { lifestyle_disorders: ['Hypertension', 'Chronic Liver Disease'] },
        }],
      }
      const result = validate(raw, NOSE_HISTORY)
      expect(result).toHaveLength(1)
      expect(result[0].details.lifestyle_disorders).toBe('Hypertension, Chronic Liver Disease')
    })

    it('accepts a comma-separated string for multi_select', () => {
      const raw = {
        detected: [{
          symptom_id: 'epistaxis',
          evidence: 'hypertension',
          details: { lifestyle_disorders: 'Hypertension, Chronic Kidney Disease' },
        }],
      }
      const result = validate(raw, NOSE_HISTORY)
      expect(result[0].details.lifestyle_disorders).toBe('Hypertension, Chronic Kidney Disease')
    })

    it('filters out invalid values from multi_select array', () => {
      const raw = {
        detected: [{
          symptom_id: 'epistaxis',
          evidence: 'noted',
          details: { lifestyle_disorders: ['Hypertension', 'InvalidCondition'] },
        }],
      }
      const result = validate(raw, NOSE_HISTORY)
      expect(result[0].details.lifestyle_disorders).toBe('Hypertension')
    })

    it('returns null for multi_select with no valid values', () => {
      const raw = {
        detected: [{
          symptom_id: 'epistaxis',
          evidence: 'noted',
          details: { lifestyle_disorders: ['NotReal', 'AlsoFake'] },
        }],
      }
      const result = validate(raw, NOSE_HISTORY)
      expect(result[0].details.lifestyle_disorders).toBeNull()
    })
  })
})
