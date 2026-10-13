require('dotenv').config({ path: '.env.local' })
require('dotenv').config({ path: '.env' })
const fs = require('fs')
const path = require('path')
const { Client } = require('pg')

async function runMigrations() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    console.error('DATABASE_URL is not set in .env.local.')
    console.log('Please set DATABASE_URL=postgresql://postgres:[PASSWORD]@db.vygyxuqmxyzjearmabip.supabase.co:5432/postgres in .env.local')
    console.log('Or copy and paste supabase/migrations/combined_all_migrations.sql into Supabase SQL Editor.')
    process.exit(1)
  }

  const sqlFile = path.join(__dirname, '..', 'supabase', 'migrations', 'combined_all_migrations.sql')
  const sql = fs.readFileSync(sqlFile, 'utf8')

  console.log('Connecting to PostgreSQL...')
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  console.log('Connected! Executing migrations...')
  await client.query(sql)
  console.log('All migrations applied successfully!')
  await client.end()
}

runMigrations().catch((err) => {
  console.error('Migration failed:', err)
  process.exit(1)
})
