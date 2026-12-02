require('dotenv').config({ path: '.env.local' })
require('dotenv').config({ path: '.env' })
const fs = require('fs')
const path = require('path')
const { Client } = require('pg')

async function runMigrations() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    console.error('DATABASE_URL is not set in .env.local.')
    console.log('Please set DATABASE_URL=postgresql://postgres:[PASSWORD]@db.<your-project-ref>.supabase.co:5432/postgres in .env.local')
    console.log('Or apply the numbered SQL files in supabase/migrations/ (001 through 018+) in order via Supabase SQL Editor.')
    process.exit(1)
  }

  const migrationsDir = path.join(__dirname, '..', 'supabase', 'migrations')
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))

  if (files.length === 0) {
    console.error('No numbered migration files found in supabase/migrations/.')
    process.exit(1)
  }

  console.log('Connecting to PostgreSQL...')
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  try {
    await client.query(`
      create table if not exists public._medikiosk_migrations (
        filename text primary key,
        applied_at timestamptz not null default now()
      )
    `)

    const { rows } = await client.query('select filename from public._medikiosk_migrations')
    const applied = new Set(rows.map((r) => r.filename))

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`Skipping already applied: ${file}`)
        continue
      }
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
      console.log(`Applying ${file}...`)
      await client.query(sql)
      await client.query('insert into public._medikiosk_migrations (filename) values ($1)', [file])
    }
    console.log('All migrations applied successfully!')
  } finally {
    await client.end()
  }
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err)
  process.exit(1)
})
