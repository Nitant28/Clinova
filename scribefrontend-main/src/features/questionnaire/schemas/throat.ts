import { HistorySchema } from './types'

// Structured history-taking prompts for throat complaints, mirroring the ear/nose schemas.
// These are documentation fields (what to ask), not diagnostic rules. Clinical owner sign-off
// is tracked in docs/clinical/README.md before production use.

const DURATION = {
  id: 'duration', label: 'Duration', type: 'single_select' as const,
  options: ['<1 week', '>1 week to <3 months', '>3 months'],
}

const ONSET = {
  id: 'onset', label: 'Onset', type: 'single_select' as const,
  options: ['Sudden', 'Gradual'],
}

const PROGRESSION = {
  id: 'progression', label: 'Progression', type: 'single_select' as const,
  options: ['Progressive', 'Static', 'Intermittent'],
}

const yn = (id: string, label: string) => ({
  id, label, type: 'single_select' as const, options: ['Yes', 'No'],
})

export const THROAT_HISTORY: HistorySchema = {
  region: 'throat',
  chief_complaints: [
    {
      id: 'sore_throat',
      label: 'Sore Throat',
      details: [DURATION, ONSET, yn('fever', 'Associated Fever'), yn('cough', 'Associated Cough')],
    },
    {
      id: 'difficulty_swallowing',
      label: 'Difficulty in Swallowing',
      details: [
        DURATION,
        { id: 'type', label: 'Difficulty With', type: 'single_select',
          options: ['Solids', 'Liquids', 'Both solids and liquids'] },
        PROGRESSION,
        yn('weight_loss', 'H/O Weight Loss'),
      ],
    },
    {
      id: 'painful_swallowing',
      label: 'Pain While Swallowing',
      details: [DURATION, yn('referred_ear_pain', 'Pain Radiating to Ear')],
    },
    {
      id: 'voice_change',
      label: 'Change in Voice / Hoarseness',
      details: [DURATION, ONSET, PROGRESSION, yn('voice_overuse', 'H/O Voice Overuse'), yn('smoking_tobacco', 'H/O Smoking/Tobacco Consumption')],
    },
    {
      id: 'foreign_body_sensation',
      label: 'Foreign Body Sensation in Throat',
      details: [DURATION, yn('acid_reflux', 'Associated Heartburn / Acid Reflux')],
    },
    {
      id: 'neck_swelling',
      label: 'Swelling in the Neck',
      details: [
        DURATION,
        { id: 'side', label: 'Side', type: 'single_select',
          options: ['Right', 'Left', 'Midline', 'Bilateral'] },
        { id: 'pain', label: 'Pain', type: 'single_select', options: ['Painful', 'Painless'] },
        PROGRESSION,
      ],
    },
    {
      id: 'recurrent_throat_infections',
      label: 'Recurrent Throat Infections',
      details: [
        { id: 'episodes', label: 'Episodes in Past Year', type: 'single_select',
          options: ['1 to 3', '4 to 6', '>6'] },
        yn('snoring_mouth_breathing', 'Associated Snoring / Mouth Breathing'),
      ],
    },
  ],
}
