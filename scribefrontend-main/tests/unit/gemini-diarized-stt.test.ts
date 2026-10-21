import { looksIncomplete, segmentsFromGemini } from '@/lib/ai/providers/gemini/diarized-stt'

describe('segmentsFromGemini', () => {
  it('maps speaker letters to stable ids in order of first appearance', () => {
    const segs = segmentsFromGemini({
      segments: [
        { speaker: 'B', start_seconds: 0.2, text: 'Namaste, bataiye kya takleef hai?' },
        { speaker: 'A', start_seconds: 3.1, text: 'Mere left ear mein dard hai.' },
        { speaker: 'b', start_seconds: 7.8, text: 'Discharge aa raha hai?' },
      ],
    })
    expect(segs.map((s) => s.speakerId)).toEqual(['0', '1', '0'])
    expect(segs[1]).toEqual({ speakerId: '1', text: 'Mere left ear mein dard hai.' }) // unreliable timestamps dropped
  })

  it('merges consecutive pieces from the same speaker and drops empty text', () => {
    const segs = segmentsFromGemini({
      segments: [
        { speaker: 'A', text: 'Teen din se' },
        { speaker: 'A', text: 'bahut dard hai.' },
        { speaker: 'B', text: '   ' },
        { speaker: 'B', text: 'Bukhaar hai?' },
      ],
    })
    expect(segs).toEqual([
      { speakerId: '0', text: 'Teen din se bahut dard hai.' },
      { speakerId: '1', text: 'Bukhaar hai?' },
    ])
  })

  it('returns nothing for malformed model output', () => {
    expect(segmentsFromGemini(null)).toEqual([])
    expect(segmentsFromGemini({ segments: 'nope' })).toEqual([])
    expect(segmentsFromGemini({})).toEqual([])
  })
})

describe('looksIncomplete', () => {
  const seg = (chars: number) => [{ speakerId: '0', text: 'x'.repeat(chars) }]
  it('flags a long recording whose transcript stops early', () => {
    expect(looksIncomplete(seg(305), 900)).toBe(true) // measured truncation: 305 chars for 15 min
  })
  it('accepts normal speech density and short recordings', () => {
    expect(looksIncomplete(seg(9696), 900)).toBe(false) // measured complete 15-min transcript
    expect(looksIncomplete(seg(40), 60)).toBe(false) // short clips are never judged
    expect(looksIncomplete(seg(40), null)).toBe(false)
  })
})
