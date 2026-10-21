/**
 * LIVE STT bake-off: Sarvam (Batch, diarized) vs Gemini (diarized prompt) on identical synthetic consultations.
 *   LIVE_AI=1 npx jest --testPathIgnorePatterns=never-match-this-path --testPathPatterns=tests/security/live/stt-bakeoff
 *
 * Audio is fictional speech from Sarvam TTS voices, re-encoded to WebM/Opus like the browser recorder.
 * Scores: character error rate against a hand-written romanized reference, speaker attribution, latency.
 */
import path from 'path'
import { config as loadDotenv } from 'dotenv'

loadDotenv({ path: path.join(process.cwd(), '.env.local'), quiet: true })

import { transcribeWithSarvam } from '@/lib/ai/providers/sarvam/stt'
import { transcribeWithGeminiDiarized } from '@/lib/ai/providers/gemini/diarized-stt'
import type { TranscriptSegment } from '@/lib/transcript/document'
import { joinWavs, speak, toWebm, wavSeconds } from './synthetic-audio'

const RUN = process.env.LIVE_AI === '1'
const live = RUN ? describe : describe.skip
const RUNS = Number(process.env.BAKEOFF_RUNS) > 0 ? Number(process.env.BAKEOFF_RUNS) : 2

type Turn = { who: 'D' | 'P'; hi: string; ref: string }
type Case = { id: string; voices: { D: string; P: string }; turns: Turn[] }

const CASES: Case[] = [
  {
    id: 'ear · male/female · 4 turns',
    voices: { D: 'rahul', P: 'priya' },
    turns: [
      { who: 'D', hi: 'नमस्ते, बताइए क्या तकलीफ है?', ref: 'namaste bataiye kya takleef hai' },
      { who: 'P', hi: 'डॉक्टर साहब, मेरे left ear में तीन दिन से बहुत दर्द है।', ref: 'doctor sahab mere left ear mein teen din se bahut dard hai' },
      { who: 'D', hi: 'क्या कान से कुछ discharge या पानी आ रहा है? बुखार है?', ref: 'kya kaan se kuch discharge ya paani aa raha hai bukhaar hai' },
      { who: 'P', hi: 'हाँ, कल रात से थोड़ा पानी आ रहा है, और हल्का बुखार भी है।', ref: 'haan kal raat se thoda paani aa raha hai aur halka bukhaar bhi hai' },
    ],
  },
  {
    id: 'throat · male/female · 10 turns',
    voices: { D: 'aditya', P: 'neha' },
    turns: [
      { who: 'D', hi: 'बैठिए, क्या problem है?', ref: 'baithiye kya problem hai' },
      { who: 'P', hi: 'गले में दो हफ्ते से दर्द है।', ref: 'gale mein do hafte se dard hai' },
      { who: 'D', hi: 'खाना निगलने में दिक्कत होती है?', ref: 'khana nigalne mein dikkat hoti hai' },
      { who: 'P', hi: 'हाँ, और आवाज़ भी बैठ गई है।', ref: 'haan aur awaaz bhi baith gayi hai' },
      { who: 'D', hi: 'fever या cough?', ref: 'fever ya cough' },
      { who: 'P', hi: 'हल्की खांसी है, fever नहीं।', ref: 'halki khansi hai fever nahin' },
      { who: 'D', hi: 'कोई antibiotic ली थी?', ref: 'koi antibiotic li thi' },
      { who: 'P', hi: 'नहीं, बस गरम पानी से गरारे किए।', ref: 'nahin bas garam paani se garare kiye' },
      { who: 'D', hi: 'ठीक है, मुँह खोलिए, tonsils देखता हूँ।', ref: 'theek hai munh kholiye tonsils dekhta hoon' },
      { who: 'P', hi: 'जी।', ref: 'ji' },
    ],
  },
  {
    id: 'nose · male/male · 6 turns',
    voices: { D: 'rahul', P: 'amit' },
    turns: [
      { who: 'D', hi: 'नाक की क्या तकलीफ है?', ref: 'naak ki kya takleef hai' },
      { who: 'P', hi: 'नाक बंद रहती है, खासकर रात को।', ref: 'naak band rehti hai khaaskar raat ko' },
      { who: 'D', hi: 'कितने दिन से?', ref: 'kitne din se' },
      { who: 'P', hi: 'करीब एक महीने से, और सिर में भी दर्द रहता है।', ref: 'kareeb ek mahine se aur sir mein bhi dard rehta hai' },
      { who: 'D', hi: 'छींक आती है? कोई allergy?', ref: 'chheenk aati hai koi allergy' },
      { who: 'P', hi: 'हाँ, dust से छींकें आती हैं।', ref: 'haan dust se chheenkein aati hain' },
    ],
  },
]

/** Folds common Hinglish spelling variants so "bukhar"/"bukhaar" or "nahi"/"nahin" are not scored as errors. */
export function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/\[review\]/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/(\w)\1+/g, '$1')
    .replace(/\b(\w+?)n\b/g, '$1')
    .replace(/h/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function lev(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

const cer = (hyp: string, ref: string) => lev(norm(hyp).replace(/ /g, ''), norm(ref).replace(/ /g, '')) / Math.max(1, norm(ref).replace(/ /g, '').length)

function bigrams(s: string) {
  const t = norm(s).replace(/ /g, '')
  const set = new Map<string, number>()
  for (let i = 0; i < t.length - 1; i++) set.set(t.slice(i, i + 2), (set.get(t.slice(i, i + 2)) ?? 0) + 1)
  return set
}
function dice(a: string, b: string) {
  const A = bigrams(a)
  const B = bigrams(b)
  let inter = 0
  let total = 0
  A.forEach((n, k) => {
    inter += Math.min(n, B.get(k) ?? 0)
    total += n
  })
  B.forEach((n) => (total += n))
  return total ? (2 * inter) / total : 0
}

/**
 * Speaker scoring: every reference turn is matched to the output segment that best contains its words;
 * attribution = share of turns whose segment carries the right speaker under the best label mapping.
 * A turn merged into the other speaker's segment counts as wrong.
 */
function scoreSpeakers(turns: Turn[], segments: TranscriptSegment[]) {
  const labels = Array.from(new Set(segments.map((s) => s.speakerId ?? '∅')))
  const assigned = turns.map((t) => {
    let best = -1
    let bestScore = 0
    segments.forEach((seg, i) => {
      const score = dice(t.ref, seg.text)
      if (score > bestScore) {
        bestScore = score
        best = i
      }
    })
    return best >= 0 ? segments[best].speakerId ?? '∅' : null
  })
  let bestCorrect = 0
  for (const dLabel of labels.length ? labels : ['∅']) {
    for (const pLabel of labels.length ? labels : ['∅']) {
      if (dLabel === pLabel && labels.length > 1) continue
      const correct = turns.filter((t, i) => assigned[i] === (t.who === 'D' ? dLabel : pLabel) && dLabel !== pLabel).length
      bestCorrect = Math.max(bestCorrect, correct)
    }
  }
  return { speakers: labels.filter((l) => l !== '∅').length, attribution: bestCorrect / turns.length }
}

type Row = { case: string; provider: string; run: number; ms: number | null; cer: number | null; speakers: number | null; attribution: number | null; error?: string }

live('LIVE STT bake-off (synthetic consultations)', () => {
  jest.setTimeout(30 * 60_000)
  const rows: Row[] = []

  afterAll(() => {
    console.log(`STT_BAKEOFF_ROWS ${JSON.stringify(rows)}`)
    const summary: Record<string, Record<string, unknown>> = {}
    for (const provider of ['sarvam', 'gemini']) {
      const mine = rows.filter((r) => r.provider === provider)
      const ok = mine.filter((r) => !r.error)
      const avg = (k: 'ms' | 'cer' | 'attribution') => (ok.length ? ok.reduce((s, r) => s + (r[k] ?? 0), 0) / ok.length : null)
      summary[provider] = {
        runs: mine.length,
        failures: mine.length - ok.length,
        avgLatencyMs: avg('ms') && Math.round(avg('ms')!),
        avgCER: avg('cer') && Number(avg('cer')!.toFixed(3)),
        avgSpeakerAttribution: avg('attribution') && Number(avg('attribution')!.toFixed(3)),
        perfectSpeakerRuns: ok.filter((r) => r.attribution === 1).length,
      }
    }
    console.log(`STT_BAKEOFF_SUMMARY ${JSON.stringify(summary, null, 2)}`)
  })

  for (const c of CASES) {
    it(c.id, async () => {
      const clips = []
      for (const t of c.turns) clips.push(await speak(t.hi, c.voices[t.who]))
      const webm = toWebm(joinWavs(clips))
      const reference = c.turns.map((t) => t.ref).join(' ')
      const seconds = Math.round(clips.reduce((s, w) => s + wavSeconds(w), 0))

      for (let run = 1; run <= RUNS; run++) {
        for (const provider of ['sarvam', 'gemini'] as const) {
          const started = Date.now()
          try {
            const segments =
              provider === 'sarvam'
                ? (await transcribeWithSarvam({ base64: webm.toString('base64'), mimeType: 'audio/webm', languageCode: 'hi-IN' })).segments
                : (await transcribeWithGeminiDiarized({ base64: webm.toString('base64'), mimeType: 'audio/webm', languageCode: 'hi-IN' })).segments
            const ms = Date.now() - started
            const text = segments.map((s) => s.text).join(' ')
            const sp = scoreSpeakers(c.turns, segments)
            rows.push({ case: `${c.id} (${seconds}s)`, provider, run, ms, cer: Number(cer(text, reference).toFixed(3)), speakers: sp.speakers, attribution: Number(sp.attribution.toFixed(3)) })
            if (run === 1) console.log(`TRANSCRIPT ${provider} · ${c.id}\n${segments.map((s) => `  [${s.speakerId ?? '-'}] ${s.text}`).join('\n')}`)
          } catch (err) {
            rows.push({ case: c.id, provider, run, ms: Date.now() - started, cer: null, speakers: null, attribution: null, error: err instanceof Error ? err.message.slice(0, 120) : 'error' })
          }
        }
      }
      expect(rows.filter((r) => r.case.startsWith(c.id)).length).toBe(RUNS * 2)
    })
  }
})
