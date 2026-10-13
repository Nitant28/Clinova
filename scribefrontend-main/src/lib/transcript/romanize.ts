/** Deterministic Indic → Latin transliteration. Not translation. */

const DEV_INDEPENDENT: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ee',
  उ: 'u',
  ऊ: 'oo',
  ऋ: 'ri',
  ऌ: 'li',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऍ: 'e',
  ऑ: 'o',
}

const DEV_MATRA: Record<string, string> = {
  'ा': 'aa',
  'ि': 'i',
  'ी': 'ee',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'ॄ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॅ': 'e',
  'ॉ': 'o',
  'ॆ': 'e',
  'ॊ': 'o',
}

const DEV_CONSONANT: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'ng',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'ny',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  ळ: 'l',
  ऴ: 'zh',
  ऱ: 'r',
  ऩ: 'n',
  य़: 'y',
}

const DEV_NUKTA: Record<string, string> = {
  क़: 'q',
  ख़: 'kh',
  ग़: 'gh',
  ज़: 'z',
  ड़: 'd',
  ढ़: 'rh',
  फ़: 'f',
  य़: 'y',
}

const DEV_DIGIT: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
}

const VIRAMA = '\u094D'
const NUKTA = '\u093C'
const ANUSVARA = '\u0902'
const CANDRABINDU = '\u0901'
const VISARGA = '\u0903'
const AVAGRAHA = '\u093D'

const INDIC_RANGE =
  /[\u0900-\u097F\u0980-\u09FF\u0A00-\u0A7F\u0A80-\u0AFF\u0B00-\u0B7F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/

export function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text)
}

export function containsIndicScript(text: string): boolean {
  return INDIC_RANGE.test(text)
}

function isDevanagariConsonant(ch: string): boolean {
  return Boolean(DEV_CONSONANT[ch] || DEV_NUKTA[ch])
}

function consonantBase(ch: string, nukta: boolean): string {
  if (nukta && DEV_NUKTA[ch + NUKTA]) return DEV_NUKTA[ch + NUKTA]
  return DEV_CONSONANT[ch] || DEV_NUKTA[ch] || ''
}

function nasalAfter(vowel: string): string {
  if (vowel === 'e' || vowel === 'ai') return 'in'
  if (vowel === 'o' || vowel === 'au') return 'n'
  return 'n'
}

function dropFinalSchwa(word: string): string {
  if (word.length < 2) return word
  if (!word.endsWith('a')) return word
  if (word.endsWith('aa') || word.endsWith('ia') || word.endsWith('ea')) return word
  return word.slice(0, -1)
}

function romanizeDevanagariRun(run: string): { text: string; flagged: string[] } {
  const flagged: string[] = []
  let out = ''
  let i = 0

  while (i < run.length) {
    const ch = run[i]

    if (DEV_DIGIT[ch]) {
      out += DEV_DIGIT[ch]
      i += 1
      continue
    }
    if (ch === '।' || ch === '॥') {
      out += '.'
      i += 1
      continue
    }
    if (ch === AVAGRAHA) {
      i += 1
      continue
    }
    if (ch === 'ॐ') {
      out += 'om'
      i += 1
      continue
    }
    if (DEV_INDEPENDENT[ch]) {
      let vowel = DEV_INDEPENDENT[ch]
      i += 1
      if (run[i] === ANUSVARA || run[i] === CANDRABINDU) {
        vowel += nasalAfter(vowel)
        i += 1
      } else if (run[i] === VISARGA) {
        vowel += 'h'
        i += 1
      }
      out += vowel
      continue
    }

    if (isDevanagariConsonant(ch)) {
      const hasNukta = run[i + 1] === NUKTA
      let base = consonantBase(ch, hasNukta)
      i += hasNukta ? 2 : 1

      while (run[i] === VIRAMA && isDevanagariConsonant(run[i + 1])) {
        const nextNukta = run[i + 2] === NUKTA
        const nextCh = run[i + 1]
        if (ch === 'क' && nextCh === 'ष' && base === 'k') base = 'ksh'
        else if (ch === 'ज' && nextCh === 'ञ' && base === 'j') base = 'gy'
        else if (ch === 'त' && nextCh === 'र' && base === 't') base = 'tr'
        else if (ch === 'श' && nextCh === 'र' && base === 'sh') base = 'shr'
        else base += consonantBase(nextCh, nextNukta)
        i += nextNukta ? 3 : 2
      }

      let vowel = 'a'
      if (run[i] === VIRAMA) {
        vowel = ''
        i += 1
      } else if (DEV_MATRA[run[i]]) {
        vowel = DEV_MATRA[run[i]]
        i += 1
      }

      if (run[i] === ANUSVARA || run[i] === CANDRABINDU) {
        if (vowel === '') vowel = nasalAfter('a')
        else vowel += nasalAfter(vowel === 'a' ? 'a' : vowel)
        i += 1
      } else if (run[i] === VISARGA) {
        vowel += 'h'
        i += 1
      }

      out += base + vowel
      continue
    }

    if (ch === ANUSVARA || ch === CANDRABINDU) {
      out += 'n'
      i += 1
      continue
    }
    if (ch === VISARGA) {
      out += 'h'
      i += 1
      continue
    }
    if (ch === VIRAMA || ch === NUKTA || /[\u0900-\u097F]/.test(ch)) {
      flagged.push(ch)
      i += 1
      continue
    }

    out += ch
    i += 1
  }

  return { text: out, flagged }
}

function applyWordSchwa(text: string): string {
  return text.replace(/[A-Za-z]+/g, (word) => dropFinalSchwa(word))
}

function capitalizeSentences(text: string): string {
  return text.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix: string, letter: string) => prefix + letter.toUpperCase())
}

/**
 * Transliterate Indic scripts to Latin characters. Latin/English is unchanged.
 * Remaining unmapped Indic graphemes are flagged, not deleted.
 */
export function romanizeIndic(input: string): { text: string; reviewFlags: string[] } {
  if (!input) return { text: '', reviewFlags: [] }
  const reviewFlags: string[] = []
  let i = 0
  let out = ''

  while (i < input.length) {
    const ch = input[i]
    if (/[\u0900-\u097F]/.test(ch)) {
      let j = i
      while (j < input.length && /[\u0900-\u097F]/.test(input[j])) j += 1
      const { text, flagged } = romanizeDevanagariRun(input.slice(i, j))
      out += applyWordSchwa(text)
      reviewFlags.push(...flagged)
      i = j
      continue
    }
    if (INDIC_RANGE.test(ch)) {
      let j = i
      while (j < input.length && INDIC_RANGE.test(input[j]) && !/[\u0900-\u097F]/.test(input[j])) j += 1
      const span = input.slice(i, j)
      reviewFlags.push(`unmapped_indic:${span}`)
      out += `[review:${span}]`
      i = j
      continue
    }
    out += ch
    i += 1
  }

  const spaced = out.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').trim()
  return { text: capitalizeSentences(spaced), reviewFlags }
}

export function assertNoDevanagari(text: string): boolean {
  return !containsDevanagari(text)
}
