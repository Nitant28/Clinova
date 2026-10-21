import {
  buildFollowUpUserPrompt,
  formatFollowUpsForNote,
  mergeFollowUps,
  questionSimilarity,
  validateFollowUpGeneration,
  MAX_QUESTIONS,
  type FollowUpInput,
} from '@/features/followup/follow-up'
import { followUpInputHash } from '@/features/followup/follow-up-hash'
import type { FollowUpItem } from '@/types/database'

const transcript = 'Doctor sahab mere left ear mein teen din se bahut dard hai aur kal raat se thoda discharge bhi aa raha hai.'

const base: FollowUpInput = {
  region: 'ear',
  transcript,
  verifiedHistory: [],
  intakeComplaint: null,
  answered: [],
}

function item(partial: Partial<FollowUpItem>): FollowUpItem {
  return {
    id: partial.id ?? 'q1',
    text: partial.text ?? 'Is there any fever?',
    gap: partial.gap ?? 'associated_symptoms',
    rationale: partial.rationale ?? 'Not stated',
    source: 'ai',
    generated_at: '2026-10-21T00:00:00.000Z',
    answer: partial.answer ?? null,
    answer_source: partial.answer ? 'doctor' : null,
    answered_by: partial.answer ? 'doc-1' : null,
    answered_at: partial.answer ? '2026-10-21T00:01:00.000Z' : null,
  }
}

describe('follow-up prompt', () => {
  it('embeds the actual transcript, region and prior answers (no fixed question list)', () => {
    const prompt = buildFollowUpUserPrompt({ ...base, answered: [{ question: 'Any fever?', answer: 'No fever' }] })
    expect(prompt).toContain(transcript)
    expect(prompt).toContain('Anatomical region: ear')
    expect(prompt).toContain('Q: Any fever?')
    expect(prompt).toContain('A (doctor-recorded): No fever')
  })

  it('labels intake text as patient-reported and unverified', () => {
    expect(buildFollowUpUserPrompt({ ...base, intakeComplaint: 'ear pain' })).toContain('patient-reported, unverified')
    const withDetails = buildFollowUpUserPrompt({ ...base, intakeComplaint: 'ear pain', intakeDetails: { allergies: 'Penicillin', currentMedications: null } })
    expect(withDetails).toContain('- Allergies: Penicillin')
    expect(withDetails).toContain('- Current medicines: (not provided)')
  })
})

describe('followUpInputHash', () => {
  it('changes when the transcript changes', () => {
    expect(followUpInputHash(base)).not.toBe(followUpInputHash({ ...base, transcript: 'Mera gala kharab hai, nigalne mein dard hota hai.' }))
  })

  it('changes when an answer is recorded', () => {
    expect(followUpInputHash(base)).not.toBe(followUpInputHash({ ...base, answered: [{ question: 'Any fever?', answer: 'No' }] }))
  })

  it('is stable for identical inputs', () => {
    expect(followUpInputHash(base)).toBe(followUpInputHash({ ...base }))
  })
})

describe('validateFollowUpGeneration', () => {
  it('keeps grounded facts and drops facts whose evidence is not in the transcript', () => {
    const out = validateFollowUpGeneration(
      {
        stated_facts: [
          { fact: 'Left ear pain for three days', evidence: 'left ear mein teen din se bahut dard hai' },
          { fact: 'High fever', evidence: 'tez bukhar hai' },
        ],
        gaps: [],
        questions: [],
      },
      transcript,
      [],
    )
    expect(out.statedFacts.map((f) => f.fact)).toEqual(['Left ear pain for three days'])
  })

  it('rejects unknown gap categories, empty rationale and too-short questions', () => {
    const out = validateFollowUpGeneration(
      {
        stated_facts: [],
        gaps: [{ category: 'diagnosis', description: 'x' }],
        questions: [
          { text: 'Fever?', gap_category: 'associated_symptoms', rationale: 'r' },
          { text: 'Is the discharge foul smelling?', gap_category: 'character', rationale: '' },
          { text: 'Do you have a prescription for antibiotics', gap_category: 'not_a_category', rationale: 'r' },
          { text: 'Has there been any fever with the ear pain', gap_category: 'associated_symptoms', rationale: 'Fever not mentioned' },
        ],
      },
      transcript,
      [],
    )
    expect(out.gaps).toEqual([])
    expect(out.questions).toHaveLength(1)
    expect(out.questions[0].text.endsWith('?')).toBe(true)
  })

  it('removes questions that repeat an already-answered question', () => {
    const out = validateFollowUpGeneration(
      {
        stated_facts: [],
        gaps: [],
        questions: [
          { text: 'Do you have any fever along with the ear pain?', gap_category: 'associated_symptoms', rationale: 'r' },
          { text: 'Is your hearing reduced in the left ear?', gap_category: 'associated_symptoms', rationale: 'r' },
        ],
      },
      transcript,
      ['Do you have fever along with the ear pain?'],
    )
    expect(out.questions.map((q) => q.text)).toEqual(['Is your hearing reduced in the left ear?'])
  })

  it(`caps output at ${MAX_QUESTIONS} questions and removes near-duplicates`, () => {
    const texts = [
      'Has there been any fever?',
      'Is your hearing reduced on the left side?',
      'Does the discharge have a foul smell?',
      'Have you used any ear drops already?',
      'Do you feel dizziness or spinning?',
      'Any history of ear surgery before?',
      'Do you have diabetes or high blood pressure?',
      'Any allergies to antibiotics like penicillin?',
      'Did water enter the ear recently while swimming?',
    ]
    const questions = texts.map((text) => ({ text, gap_category: 'other', rationale: 'r' }))
    questions.unshift({ text: 'Has there been any fever at all?', gap_category: 'other', rationale: 'dup' })
    const out = validateFollowUpGeneration({ stated_facts: [], gaps: [], questions }, transcript, [])
    expect(out.questions.length).toBe(MAX_QUESTIONS)
  })

  it('returns empty output for malformed responses instead of throwing', () => {
    expect(validateFollowUpGeneration('nonsense', transcript, [])).toEqual({ statedFacts: [], gaps: [], questions: [] })
  })
})

describe('mergeFollowUps', () => {
  it('keeps answered questions and replaces unanswered ones', () => {
    const existing = [item({ id: 'a', text: 'Any fever?', answer: 'No' }), item({ id: 'b', text: 'Any dizziness?' })]
    let n = 0
    const merged = mergeFollowUps(existing, [{ text: 'Is hearing reduced?', gap: 'associated_symptoms', rationale: 'r' }], new Date(), () => `new-${++n}`)
    expect(merged.map((m) => m.id)).toEqual(['a', 'new-1'])
    expect(merged[0].answer).toBe('No')
    expect(merged[1].answer).toBeNull()
    expect(merged[1].source).toBe('ai')
  })

  it('never re-adds a question similar to an answered one', () => {
    const merged = mergeFollowUps([item({ id: 'a', text: 'Do you have any fever?', answer: 'No' })], [{ text: 'Do you have a fever?', gap: 'associated_symptoms', rationale: 'r' }])
    expect(merged).toHaveLength(1)
  })
})

describe('formatFollowUpsForNote', () => {
  it('includes only doctor-answered questions with provenance', () => {
    const text = formatFollowUpsForNote([item({ id: 'a', text: 'Any fever?', answer: 'No fever' }), item({ id: 'b', text: 'Any dizziness?' })])
    expect(text).toContain('answers recorded by the doctor')
    expect(text).toContain('No fever')
    expect(text).not.toContain('dizziness')
  })

  it('returns null when nothing is answered', () => {
    expect(formatFollowUpsForNote([item({})])).toBeNull()
  })
})

describe('questionSimilarity', () => {
  it('scores rewordings high and unrelated questions low', () => {
    expect(questionSimilarity('Do you have any fever?', 'Do you have fever?')).toBeGreaterThan(0.6)
    expect(questionSimilarity('Do you have any fever?', 'Which ear is affected?')).toBeLessThan(0.2)
  })
})
