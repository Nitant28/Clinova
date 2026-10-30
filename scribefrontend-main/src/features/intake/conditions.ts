/**
 * Plain-English symptoms and conditions patients pick from at check-in (ENT-heavy, but general).
 * Client-safe: no server imports. Roughly most-common first, because that order breaks ties in search.
 * The full ICD-10 catalogue is searched server-side by /api/patient/conditions.
 */
export const COMMON_CONDITIONS: string[] = [
  // Most frequent reasons for a visit
  'Fever',
  'Cough',
  'Cold',
  'Sore throat',
  'Ear pain',
  'Headache',
  'Blocked nose',
  'Runny nose',
  'Sneezing',
  'Dizziness',
  'Body ache',
  'Tiredness or weakness',
  'Follow-up visit',
  'General check-up',

  // Ear
  'Ear discharge',
  'Ear itching',
  'Blocked ear',
  'Ear wax',
  'Ear infection',
  'Hearing loss',
  'Ringing in the ear',
  'Spinning sensation (vertigo)',
  'Fullness in the ear',
  'Water in the ear',
  'Bleeding from the ear',
  'Something stuck in the ear',
  'Swelling behind the ear',
  'Hole in the ear drum',
  'Ear injury',

  // Nose and sinuses
  'Nose bleed',
  'Loss of smell',
  'Nasal allergy',
  'Sinus pain',
  'Sinusitis',
  'Mucus dripping into the throat',
  'Thick nasal discharge',
  'Bad smell from the nose',
  'Dry nose',
  'Nasal polyps',
  'Deviated nasal septum',
  'Nose injury',
  'Something stuck in the nose',
  'Facial pain',
  'Snoring',
  'Mouth breathing',

  // Throat, mouth and neck
  'Throat pain',
  'Throat infection',
  'Tonsillitis',
  'Hoarse voice',
  'Loss of voice',
  'Difficulty swallowing',
  'Pain while swallowing',
  'Feeling of something stuck in the throat',
  'Fish bone stuck in the throat',
  'Frequent throat clearing',
  'Repeated throat infections',
  'Mouth ulcer',
  'Tongue ulcer',
  'Bad breath',
  'Dry mouth',
  'Bleeding gums',
  'Toothache',
  'Jaw pain',
  'Neck swelling',
  'Lump in the neck',
  'Swollen glands',
  'Neck pain',
  'Thyroid problem',
  'Sleep apnoea',

  // Chest and breathing
  'Dry cough',
  'Cough with phlegm',
  'Coughing up blood',
  'Chest pain',
  'Breathlessness',
  'Wheezing',
  'Chest congestion',
  'Asthma',
  'Bronchitis',
  'Pneumonia',
  'Tuberculosis (TB)',
  'Palpitations',

  // Stomach and digestion
  'Stomach pain',
  'Acidity',
  'Heartburn',
  'Acid reflux',
  'Gas or bloating',
  'Indigestion',
  'Nausea',
  'Vomiting',
  'Diarrhoea (loose motions)',
  'Constipation',
  'Blood in stool',
  'Piles',
  'Loss of appetite',
  'Food poisoning',
  'Jaundice',

  // Head, eyes and nerves
  'Migraine',
  'Fainting',
  'Fits (seizures)',
  'Numbness or tingling',
  'Facial weakness',
  'Red eyes',
  'Eye pain',
  'Watery eyes',
  'Itchy eyes',
  'Blurred vision',
  'Eye discharge',
  'Swollen eyelid',

  // Skin
  'Rash',
  'Itching',
  'Hives',
  'Pimples (acne)',
  'Fungal infection',
  'Eczema',
  'Psoriasis',
  'Boil',
  'Hair loss',
  'Dandruff',
  'Wound',
  'Burn',
  'Insect bite',
  'Dog bite',

  // Bones, joints and muscles
  'Back pain',
  'Joint pain',
  'Knee pain',
  'Shoulder pain',
  'Muscle cramps',
  'Swelling in the feet',
  'Arthritis',
  'Sprain',
  'Injury',

  // Urinary and women's health
  'Burning while passing urine',
  'Frequent urination',
  'Urine infection',
  'Kidney stone',
  'Irregular periods',
  'Painful periods',
  'White discharge',
  'Pregnancy check-up',

  // Long-term conditions
  'Diabetes (sugar)',
  'High blood pressure (BP)',
  'Low blood pressure',
  'High cholesterol',
  'Heart disease',
  'Kidney disease',
  'Anaemia (low haemoglobin)',
  'Allergy',
  'Weight gain',
  'Weight loss',

  // Infections
  'Viral fever',
  'Flu',
  'COVID-19',
  'Dengue',
  'Malaria',
  'Typhoid',
  'Chickenpox',
  'Mumps',
  'Conjunctivitis',

  // Mind and sleep
  'Anxiety',
  'Low mood or depression',
  'Stress',
  'Trouble sleeping',
]

const INDEX = COMMON_CONDITIONS.map((label) => {
  const lower = label.toLowerCase()
  return { label, lower, words: lower.split(/[^a-z0-9]+/).filter(Boolean) }
})

/**
 * Case-insensitive search: labels starting with the query first, then labels where every query word
 * starts some word ("thr pa" → "Throat pain"), then plain substring matches. List order breaks ties.
 */
export function searchCommonConditions(query: string, limit = 10): string[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!q || limit <= 0) return []
  const tokens = q.split(' ')
  const starts: string[] = []
  const wordPrefix: string[] = []
  const contains: string[] = []
  for (const item of INDEX) {
    if (item.lower.startsWith(q)) starts.push(item.label)
    else if (tokens.every((t) => item.words.some((w) => w.startsWith(t)))) wordPrefix.push(item.label)
    else if (item.lower.includes(q)) contains.push(item.label)
  }
  return [...starts, ...wordPrefix, ...contains].slice(0, limit)
}
