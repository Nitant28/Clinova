import { HistorySchema } from './types'

const SIDE = { id: 'side', label: 'Side', type: 'single_select' as const,
  options: ['Right Ear', 'Left Ear', 'Both Ears'] }

const DURATION = { id: 'duration', label: 'Duration', type: 'single_select' as const,
  options: ['<1 week', '>1 week to <3 months', '>3 months'] }

export const EAR_HISTORY: HistorySchema = {
  region: 'ear',
  chief_complaints: [
    {
      id: 'ear_discharge',
      label: 'Ear Discharge',
      details: [
        SIDE,
        DURATION,
        { id: 'type', label: 'Type of Discharge', type: 'single_select',
          options: ['Mucoid', 'Mucopurulent', 'Purulent', 'Serous'] },
        { id: 'odour', label: 'Odour', type: 'single_select',
          options: ['Foul smelling', 'No odour', 'Fishy or mousy odour'] },
        { id: 'colour', label: 'Colour', type: 'single_select',
          options: ['Yellow', 'Green', 'White/Clear', 'Blood tinged'] },
        { id: 'quantity', label: 'Quantity', type: 'single_select',
          options: ['Profuse', 'Moderate', 'Scanty'] },
        { id: 'consistency', label: 'Consistency', type: 'single_select',
          options: ['Sticky', 'Non-sticky'] },
      ],
    },
    { id: 'ear_pain', label: 'Ear Pain', details: [SIDE, DURATION] },
    { id: 'reduced_hearing', label: 'Reduced Hearing', details: [SIDE, DURATION] },
    { id: 'ear_itching', label: 'Ear Itching', details: [SIDE, DURATION] },
    { id: 'tinnitus', label: 'Ringing Sensation in the Ear', details: [SIDE, DURATION] },
    { id: 'dizziness', label: 'Dizziness', details: [DURATION] },
    { id: 'swelling', label: 'Swelling Around the Ear', details: [SIDE, DURATION] },
  ],
}
