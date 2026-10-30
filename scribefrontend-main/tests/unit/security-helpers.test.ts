import { safeNextPath } from '@/lib/security/safe-redirect'
import { classifySttError, MAX_TRANSCRIBE_AUDIO_BYTES, sttFallbackProvider } from '@/lib/ai/stt-policy'
import { groundDetected, normalizeForGrounding, buildExtractionUserPrompt } from '@/features/questionnaire/services/extraction-prompt'
import { THROAT_HISTORY } from '@/features/questionnaire/schemas/throat'
import { IntakeError, parseIntakePayload } from '@/lib/db/intake'

describe('safeNextPath (open-redirect guard)', () => {
  it.each([
    ['/consultations/abc', '/consultations/abc'],
    ['/reset-password', '/reset-password'],
    ['https://evil.com', '/dashboard'],
    ['//evil.com', '/dashboard'],
    ['/\\evil.com', '/dashboard'],
    ['@evil.com', '/dashboard'],
    ['javascript:alert(1)', '/dashboard'],
    [null, '/dashboard'],
  ])('%p → %p', (input, expected) => {
    expect(safeNextPath(input as string | null)).toBe(expected)
  })
})

describe('STT error classification', () => {
  it.each([
    ['SARVAM_AUTH_FAILED: Invalid key', 'stt_auth_failed', false],
    ['SARVAM_NOT_CONFIGURED: missing', 'stt_not_configured', false],
    ['SARVAM_TIMEOUT: Request timed out', 'stt_timeout', true],
    ['SARVAM_RATE_LIMIT: slow down', 'stt_rate_limit', true],
    ['SARVAM_UNSUPPORTED_FORMAT: nope', 'audio_rejected', true],
    ['SARVAM_BATCH_DOWNLOAD: unexpected JSON', 'stt_malformed_response', true],
    ['SARVAM_ERROR_500: boom', 'stt_provider_error', true],
  ])('%s → %s', (message, code, retryable) => {
    const c = classifySttError(new Error(message))
    expect(c.code).toBe(code)
    expect(c.retryable).toBe(retryable)
    expect(c.message).not.toContain('SARVAM') // never echo provider internals to the UI
  })

  it('keeps recordings under the serverless request limit', () => {
    expect(MAX_TRANSCRIBE_AUDIO_BYTES).toBeLessThan(4.5 * 1024 * 1024)
  })

  it('has no fallback provider unless explicitly enabled', () => {
    const prev = { fallback: process.env.AI_STT_FALLBACK, gemini: process.env.GEMINI_API_KEY, google: process.env.GOOGLE_API_KEY }
    delete process.env.AI_STT_FALLBACK
    delete process.env.GEMINI_API_KEY
    delete process.env.GOOGLE_API_KEY
    expect(sttFallbackProvider()).toBeNull() // no Gemini key → no backup
    process.env.GEMINI_API_KEY = 'test-key'
    expect(sttFallbackProvider()).toBe('gemini') // key configured → backup on by default
    process.env.AI_STT_FALLBACK = 'off'
    expect(sttFallbackProvider()).toBeNull() // explicit opt-out wins
    for (const [name, value] of [['AI_STT_FALLBACK', prev.fallback], ['GEMINI_API_KEY', prev.gemini], ['GOOGLE_API_KEY', prev.google]] as const) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
})

describe('extraction grounding', () => {
  const source = 'Mera gala bahut kharab hai, nigalne mein dard hota hai. Bukhar nahi hai.'

  it('normalises punctuation and case', () => {
    expect(normalizeForGrounding('Gala, BAHUT kharab!')).toBe('gala bahut kharab')
  })

  it('keeps only quotes present in the source, once per symptom', () => {
    const { grounded, dropped } = groundDetected(
      [
        { symptom_id: 'sore_throat', evidence: 'gala bahut kharab hai', details: {} },
        { symptom_id: 'painful_swallowing', evidence: 'nigalne mein dard hota hai', details: {} },
        { symptom_id: 'voice_change', evidence: 'awaaz baith gayi', details: {} },
        { symptom_id: 'sore_throat', evidence: 'gala bahut kharab hai', details: {} },
      ],
      source,
    )
    expect(grounded.map((g) => g.symptom_id)).toEqual(['sore_throat', 'painful_swallowing'])
    expect(dropped).toBe(2)
  })

  it('lists allowed option strings for the throat schema in the prompt', () => {
    const prompt = buildExtractionUserPrompt(THROAT_HISTORY, 'Consultation transcript', source)
    expect(prompt).toContain('difficulty_swallowing')
    expect(prompt).toContain('"Solids"')
    expect(prompt).toContain(source)
  })
})

describe('parseIntakePayload', () => {
  const NOW = new Date(2026, 9, 21)
  const valid = {
    token: 'tok',
    fullName: 'Asha Verma',
    dateOfBirth: '1988-02-14',
    chiefComplaint: 'Ear pain',
    dataCollectionConsentGranted: true,
  }

  it('accepts a valid DOB-based payload and ignores any client-sent age', () => {
    const parsed = parseIntakePayload({ ...valid, age: 99 }, NOW)
    expect(parsed.dateOfBirth).toBe('1988-02-14')
    expect('age' in parsed).toBe(false)
  })

  it.each([
    [{ dateOfBirth: '' }, /required/i],
    [{ dateOfBirth: '2030-01-01' }, /future/i],
    [{ dataCollectionConsentGranted: false }, /consent/i],
    [{ chiefComplaint: '   ' }, /suffering from/i],
    [{ phone: 'abc' }, /phone/i],
    [{ email: 'not-an-email' }, /email/i],
    [{ gender: 'unknown' }, /gender/i],
    [{ symptomSeverity: 'Extreme' }, /severity/i],
  ])('rejects %p', (override, message) => {
    expect(() => parseIntakePayload({ ...valid, ...override }, NOW)).toThrow(message)
    try {
      parseIntakePayload({ ...valid, ...override }, NOW)
    } catch (err) {
      expect(err).toBeInstanceOf(IntakeError)
      expect((err as IntakeError).statusCode).toBe(400)
    }
  })

  it('caps oversize free text', () => {
    expect(() => parseIntakePayload({ ...valid, knownAllergies: 'x'.repeat(2001) }, NOW)).toThrow(/too long/)
  })
})
