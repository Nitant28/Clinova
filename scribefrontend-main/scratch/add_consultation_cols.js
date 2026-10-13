require('dotenv').config({ path: '.env.local' });
const { Client } = require('pg');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();
  await client.query(`
    ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS ai_summary text;
    ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS professional_brief text;
    ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS summary_provider text;
    ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS current_medications text;
  `);
  console.log('Successfully added ai_summary, professional_brief, summary_provider, current_medications to consultations table!');
  await client.end();
}

main().catch(console.error);
