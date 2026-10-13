require('dotenv').config({ path: '.env.local' });
const { Client } = require('pg');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();
  const res = await client.query(`
    SELECT column_name, data_type 
    FROM information_schema.columns 
    WHERE table_name = 'consultations' 
    ORDER BY ordinal_position;
  `);
  console.log('Consultations columns:', res.rows.map(r => r.column_name));
  await client.end();
}

main().catch(console.error);
