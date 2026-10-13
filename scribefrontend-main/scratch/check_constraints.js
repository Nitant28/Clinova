require('dotenv').config({ path: '.env.local' });
const { Client } = require('pg');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();
  const res = await client.query(`
    SELECT conname, pg_get_constraintdef(oid) 
    FROM pg_constraint 
    WHERE conrelid = 'public.consultations'::regclass;
  `);
  console.log('Consultations constraints:');
  res.rows.forEach(r => console.log(r.conname, '-->', r.pg_get_constraintdef));
  await client.end();
}

main().catch(console.error);
