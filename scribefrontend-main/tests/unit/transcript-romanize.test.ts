import { containsDevanagari, romanizeIndic } from '@/lib/transcript/romanize'

describe('romanizeIndic', () => {
  it('transliterates Hindi Devanagari without translating to English', () => {
    const { text } = romanizeIndic('मेरे कान में दर्द है')
    expect(containsDevanagari(text)).toBe(false)
    expect(text.toLowerCase()).toContain('mere')
    expect(text.toLowerCase()).toContain('kaan')
    expect(text.toLowerCase()).toContain('dard')
    expect(text.toLowerCase()).toContain('hai')
    expect(text.toLowerCase()).not.toContain('my ear')
    expect(text.toLowerCase()).not.toContain('hurts')
  })

  it('leaves English speech in English', () => {
    const { text } = romanizeIndic('Please sit down. I will examine your ear.')
    expect(text).toContain('Please sit down')
    expect(text).toContain('examine your ear')
  })

  it('keeps English words in mixed Hindi-English speech', () => {
    const { text } = romanizeIndic('Doctor, मेरे कान se blood nikal raha hai')
    expect(text).toMatch(/Doctor/)
    expect(text.toLowerCase()).toContain('blood')
    expect(text.toLowerCase()).toContain('nikal')
    expect(containsDevanagari(text)).toBe(false)
  })

  it('does not strip Devanagari by deleting it', () => {
    const { text } = romanizeIndic('खून निकल रहा है')
    expect(text.replace(/[^a-z]/gi, '').length).toBeGreaterThan(8)
    expect(text.toLowerCase()).toMatch(/khoon|nikal|raha|hai/)
  })
})
