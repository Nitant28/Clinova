import { HistorySchema } from './types'

const DURATION = {
  id: 'duration', label: 'Duration', type: 'single_select' as const,
  options: ['<1 week', '>1 week to <3 months', '>3 months'],
}

const yn = (id: string, label: string) => ({
  id, label, type: 'single_select' as const, options: ['Yes', 'No'],
})

export const NOSE_HISTORY: HistorySchema = {
  region: 'nose',
  chief_complaints: [
    {
      id: 'nasal_discharge',
      label: 'Nasal Discharge',
      details: [
        DURATION,
        { id: 'side', label: 'Side', type: 'single_select',
          options: ['Unilateral (Right or Left)', 'Bilateral'] },
        { id: 'character', label: 'Character of Discharge', type: 'single_select',
          options: ['Watery', 'Clear fluid-like', 'Mucoid', 'Purulent', 'Blood stained'] },
      ],
    },
    {
      id: 'nasal_obstruction',
      label: 'Nasal Obstruction',
      details: [
        DURATION,
        { id: 'side', label: 'Site of Involvement', type: 'single_select',
          options: ['Unilateral (Right or Left)', 'Unilateral initially followed by bilateral', 'Bilateral'] },
      ],
    },
    {
      id: 'crust_formation',
      label: 'Crust Formation',
      details: [
        { id: 'side', label: 'Site of Involvement', type: 'single_select',
          options: ['Unilateral (Right/Left)', 'Bilateral'] },
      ],
    },
    {
      id: 'recent_nasal_surgery',
      label: 'History of Recent Nasal Surgery',
      details: [],
    },
    {
      id: 'headache',
      label: 'Headache',
      details: [
        DURATION,
        { id: 'site', label: 'Site of Headache', type: 'single_select',
          options: [
            'Below the eyes (infraorbital)',
            'Above the eyes (supraorbital)',
            'Pain over bridge of nose and between eyes',
            'Pain behind the eyes',
            'Pain around the teeth',
          ] },
        { id: 'character', label: 'Character of Pain', type: 'single_select',
          options: ['Sharp shooting throbbing pain', 'Dull aching pain'] },
      ],
    },
    {
      id: 'smell_disturbance',
      label: 'Disturbances in Sense of Smell',
      details: [
        DURATION,
        { id: 'character', label: 'Character of Change', type: 'single_select',
          options: [
            'Loss of sense of smell',
            'Bad sense of smell',
            'Reduced sense of smell',
            'Increased sense of smell',
            'Perverted sense of smell',
          ] },
      ],
    },
    {
      id: 'associated_symptoms',
      label: 'Associated Symptoms',
      details: [
        yn('trauma_nose_head',   'H/O Trauma to Nose/Head'),
        yn('smoking_tobacco',    'H/O Smoking/Tobacco Consumption'),
        yn('dental_infection',   'H/O Dental Infection/Procedure'),
        yn('seizure_disorder',   'H/O Seizure Disorder'),
        yn('radiation_therapy',  'H/O Receiving Radiation Therapy'),
        { id: 'other', label: 'Additional associated findings', type: 'multi_select' as const,
          options: ['None', 'Facial pain', 'Post-nasal drip', 'Halitosis', 'Voice change', 'Cough', 'Fever'] },
      ],
    },
    {
      id: 'sneezing',
      label: 'Sneezing',
      details: [
        DURATION,
        { id: 'frequency', label: 'Frequency', type: 'single_select',
          options: ['Intermittent', 'Continuous', 'Seasonal', 'Perennial'] },
        { id: 'associated_discharge', label: 'Associated with Discharge', type: 'multi_select',
          options: ['Mucoid', 'Purulent', 'Watery'] },
        yn('itching_nose_eyes',    'Associated with Itching Around Nose and Eyes'),
        yn('fragrance_emotional',  'Associated with Exposure to Strong Fragrances/Emotional States'),
      ],
    },
    {
      id: 'epistaxis',
      label: 'Bleeding from the Nose',
      details: [
        { id: 'frequency', label: 'Frequency of Bleeding', type: 'single_select',
          options: ['Intermittent', 'Continuous'] },
        { id: 'episodes', label: 'Number of Episodes', type: 'single_select',
          options: ['1 to 3', '3 to 5', '>5'] },
        yn('bleeding_since_childhood',  'H/O Bleeding Since Childhood'),
        yn('trauma_nose',               'H/O Trauma to the Nose'),
        yn('nasal_discharge_bleeding',  'H/O Nasal Discharge with Bleeding'),
        yn('malignancy',                'Any Recent Diagnosis of Malignancy'),
        { id: 'lifestyle_disorders', label: 'H/O Lifestyle Related Disorders', type: 'multi_select',
          options: ['Hypertension', 'Chronic Liver Disease', 'Chronic Kidney Disease', 'Diabetes mellitus', 'Coronary artery disease', 'Thyroid disorder', 'Other'] },
      ],
    },
    {
      id: 'snoring',
      label: 'Snoring at Night',
      details: [],
    },
  ],
}
