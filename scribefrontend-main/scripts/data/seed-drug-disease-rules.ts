import * as path from 'path'
import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE key in .env.local')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL!, SUPABASE_KEY!)

const RULES = [
  {
    drug_class: 'NSAID',
    condition: 'Chronic Kidney Disease',
    severity: 'contraindicated',
    mechanism: 'NSAIDs reduce renal perfusion via prostaglandin inhibition, worsening renal function.',
    recommendation: 'Avoid; use paracetamol.',
    source: 'FDA label / KDIGO',
  },
  {
    drug_class: 'NSAID',
    condition: 'Peptic Ulcer Disease',
    severity: 'contraindicated',
    mechanism: 'NSAIDs impair gastric mucosal protection, risking bleeding/perforation.',
    recommendation: 'Avoid; if essential add PPI cover.',
    source: 'FDA label',
  },
  {
    drug_class: 'NSAID',
    condition: 'Heart Failure',
    severity: 'caution',
    mechanism: 'NSAIDs cause sodium and fluid retention, worsening heart failure.',
    recommendation: 'Avoid if possible; monitor fluid status.',
    source: 'FDA label',
  },
  {
    drug_class: 'NSAID',
    condition: 'Asthma',
    severity: 'caution',
    mechanism: 'NSAIDs can precipitate bronchospasm in NSAID-sensitive asthmatics.',
    recommendation: 'Avoid if history of NSAID-induced asthma.',
    source: 'FDA label',
  },
  {
    drug_class: 'NSAID',
    condition: 'Hypertension',
    severity: 'caution',
    mechanism: 'NSAIDs raise blood pressure and blunt antihypertensives.',
    recommendation: 'Monitor BP; avoid if uncontrolled.',
    source: 'FDA label',
  },
  {
    drug_class: 'Beta-blocker',
    condition: 'Asthma',
    severity: 'contraindicated',
    mechanism: 'Beta-blockers cause bronchoconstriction via beta-2 blockade.',
    recommendation: 'Avoid non-selective; cardioselective only if essential.',
    source: 'FDA label',
  },
  {
    drug_class: 'Beta-blocker',
    condition: 'COPD',
    severity: 'caution',
    mechanism: 'Non-selective beta-blockers may worsen bronchospasm.',
    recommendation: 'Use cardioselective with caution.',
    source: 'FDA label',
  },
  {
    drug_class: 'Aminoglycoside',
    condition: 'Chronic Kidney Disease',
    severity: 'contraindicated',
    mechanism: 'Nephrotoxic and renally cleared, risking accumulation and injury.',
    recommendation: 'Avoid; if essential dose-adjust and monitor levels.',
    source: 'FDA label',
  },
  {
    drug_class: 'Aminoglycoside',
    condition: 'Pre-existing Hearing Loss',
    severity: 'caution',
    mechanism: 'Ototoxic; may worsen sensorineural hearing loss.',
    recommendation: 'Avoid where alternatives exist.',
    source: 'FDA label / ENT reference',
  },
  {
    drug_class: 'Metformin',
    condition: 'Chronic Kidney Disease',
    severity: 'contraindicated',
    mechanism: 'Reduced renal clearance increases lactic acidosis risk.',
    recommendation: 'Contraindicated if eGFR < 30; review renal function.',
    source: 'FDA label',
  },
  {
    drug_class: 'Oral Decongestant',
    condition: 'Hypertension',
    severity: 'caution',
    mechanism: 'Sympathomimetics raise blood pressure.',
    recommendation: 'Avoid in uncontrolled HTN; use saline/topical.',
    source: 'FDA label',
  },
  {
    drug_class: 'Oral Decongestant',
    condition: 'Ischemic Heart Disease',
    severity: 'caution',
    mechanism: 'Sympathomimetics increase myocardial oxygen demand.',
    recommendation: 'Avoid in significant cardiac disease.',
    source: 'FDA label',
  },
  {
    drug_class: 'Systemic Corticosteroid',
    condition: 'Diabetes Mellitus',
    severity: 'caution',
    mechanism: 'Systemic steroids raise blood glucose.',
    recommendation: 'Monitor glucose; adjust diabetic therapy.',
    source: 'FDA label',
  },
  {
    drug_class: 'First-generation Antihistamine',
    condition: 'Benign Prostatic Hyperplasia',
    severity: 'caution',
    mechanism: 'Anticholinergic effects can cause urinary retention.',
    recommendation: 'Prefer second-generation antihistamines.',
    source: 'FDA label',
  },
  {
    drug_class: 'Macrolide',
    condition: 'Cardiac Arrhythmia',
    severity: 'caution',
    mechanism: 'Can prolong the QT interval.',
    recommendation: 'Avoid in known QT prolongation; review concurrent QT drugs.',
    source: 'FDA label',
  },
  {
    drug_class: 'Fluoroquinolone',
    condition: 'Cardiac Arrhythmia',
    severity: 'caution',
    mechanism: 'Prolongs the QT interval.',
    recommendation: 'Avoid in known QT prolongation.',
    source: 'FDA label',
  },
]

async function main() {
  console.log(`Seeding ${RULES.length} drug-disease rules…`)

  const { data, error } = await supabase
    .from('drug_disease_rules')
    .insert(RULES)
    .select('id')

  if (error) {
    console.error('Seed failed:', error.message)
    process.exit(1)
  }

  console.log(`✓ ${data?.length ?? RULES.length} rows inserted/updated`)
}

main()
