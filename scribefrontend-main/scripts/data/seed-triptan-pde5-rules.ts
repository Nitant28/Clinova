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
    drug_class: 'Triptan',
    condition: 'Ischemic Heart Disease',
    severity: 'contraindicated',
    mechanism: 'Triptans cause coronary vasoconstriction via 5-HT1B receptor agonism, risking myocardial ischaemia or infarction in patients with coronary artery disease.',
    recommendation: 'Absolutely contraindicated. Use non-triptan analgesics or prophylactic migraine therapy instead.',
    source: 'FDA label / ESC Guidelines',
  },
  {
    drug_class: 'Triptan',
    condition: 'Heart Failure',
    severity: 'contraindicated',
    mechanism: 'Triptans cause vasospasm and increased cardiac workload, which is dangerous in heart failure.',
    recommendation: 'Avoid. Discuss alternative migraine management with a neurologist.',
    source: 'FDA label',
  },
  {
    drug_class: 'Triptan',
    condition: 'Hypertension',
    severity: 'caution',
    mechanism: 'Triptans may transiently raise blood pressure via vasoconstriction.',
    recommendation: 'Avoid if uncontrolled hypertension; monitor BP.',
    source: 'FDA label',
  },
  {
    drug_class: 'PDE5 Inhibitor',
    condition: 'Ischemic Heart Disease',
    severity: 'contraindicated',
    mechanism: 'PDE5 inhibitors cause systemic vasodilation; in IHD patients often on nitrates, concurrent use causes life-threatening hypotension. Vasodilation also steals coronary perfusion.',
    recommendation: 'Absolutely contraindicated with nitrates. Consult cardiologist before any use in IHD.',
    source: 'FDA label / ACC/AHA Guidelines',
  },
  {
    drug_class: 'PDE5 Inhibitor',
    condition: 'Heart Failure',
    severity: 'caution',
    mechanism: 'Can cause symptomatic hypotension, especially with concurrent nitrates or antihypertensives.',
    recommendation: 'Avoid with nitrates; use only under cardiologist supervision.',
    source: 'FDA label',
  },
  {
    drug_class: 'PDE5 Inhibitor',
    condition: 'Hypertension',
    severity: 'caution',
    mechanism: 'Additive hypotensive effect with antihypertensives.',
    recommendation: 'Monitor BP; avoid with alpha-blockers unless clinically indicated.',
    source: 'FDA label',
  },
]

async function main() {
  console.log(`Inserting ${RULES.length} Triptan / PDE5 Inhibitor rules…`)

  const { data, error } = await supabase
    .from('drug_disease_rules')
    .insert(RULES)
    .select('id')

  if (error) {
    console.error('Seed failed:', error.message)
    process.exit(1)
  }

  console.log(`✓ ${data?.length ?? RULES.length} rows inserted`)
}

main()
