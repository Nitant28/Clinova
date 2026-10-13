import * as fs from 'fs'
import * as path from 'path'
import Papa from 'papaparse'
import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'

const ROOT = process.cwd()

// Load .env.local
dotenv.config({ path: path.resolve(ROOT, '.env.local') })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing SUPABASE_URL or SUPABASE key in .env.local')
  process.exit(1)
}

if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn(
    'Warning: SUPABASE_SERVICE_ROLE_KEY not found — falling back to anon key. ' +
    'RLS policies may block inserts.',
  )
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

const CSV_PATH = path.resolve(ROOT, 'data/medications/indian_medicines.csv')
const BATCH_SIZE = 500

interface RawRow {
  name: string
  'price(₹)': string
  Is_discontinued: string
  manufacturer_name: string
  type: string
  pack_size_label: string
  short_composition1: string
  short_composition2: string
}

interface MedicationInsert {
  brand_name: string
  generic_name: string | null
  composition: string | null
  manufacturer: string | null
  drug_class: string | null
  pack_size: string | null
  is_discontinued: boolean
  default_dosage: null
  default_frequency: null
  default_duration: null
}

async function main() {
  console.log(`Reading ${CSV_PATH} …`)
  const csvText = fs.readFileSync(CSV_PATH, 'utf-8')

  const { data: rows, errors } = Papa.parse<RawRow>(csvText, {
    header: true,
    skipEmptyLines: true,
  })

  if (errors.length) {
    console.warn(`Parse warnings: ${errors.length} (first: ${errors[0]?.message})`)
  }

  const total = rows.length
  console.log(`Parsed ${total} rows. Starting import …\n`)

  let inserted = 0
  let skipped = 0
  let batch: MedicationInsert[] = []

  async function flushBatch() {
    if (batch.length === 0) return
    const { error } = await supabase.from('medications').insert(batch)
    if (error) {
      console.error(`Insert error on batch ending at row ${inserted + batch.length}:`, error.message)
    } else {
      inserted += batch.length
    }
    batch = []
  }

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]

    const brandName = (row.name ?? '').trim()
    if (!brandName) {
      skipped++
      continue
    }

    const comp1 = (row.short_composition1 ?? '').trim()
    const comp2 = (row.short_composition2 ?? '').trim()
    const composition = comp1 && comp2 ? `${comp1} + ${comp2}` : comp1 || null

    batch.push({
      brand_name: brandName,
      generic_name: comp1 || null,
      composition,
      manufacturer: (row.manufacturer_name ?? '').trim() || null,
      drug_class: (row.type ?? '').trim() || null,
      pack_size: (row.pack_size_label ?? '').trim() || null,
      is_discontinued: row.Is_discontinued?.trim().toUpperCase() === 'TRUE',
      default_dosage: null,
      default_frequency: null,
      default_duration: null,
    })

    if (batch.length === BATCH_SIZE) {
      await flushBatch()
      if (inserted % 1000 === 0 && inserted > 0) {
        console.log(`Imported ${inserted} / ${total} …`)
      }
    }
  }

  // Flush remaining
  await flushBatch()

  console.log(`\nImport complete. Total inserted: ${inserted}. Skipped: ${skipped}.`)
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
