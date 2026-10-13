require('dotenv').config({ path: '.env.local' });
const { Client } = require('pg');

async function main() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  await client.connect();
  await client.query(`
    ALTER TABLE public.consultations DROP CONSTRAINT IF EXISTS consultations_status_check;
    ALTER TABLE public.consultations ADD CONSTRAINT consultations_status_check CHECK (
      status IN (
        'CREATED',
        'CONSENT_PENDING',
        'CONSENT_GRANTED',
        'RECORDING',
        'PROCESSING',
        'AI_REVIEW',
        'DOCTOR_REVIEW',
        'CLINICAL_ENTRY',
        'COMPLETED',
        'CANCELLED',
        'TRANSCRIPTION_FAILED',
        'AI_PROCESSING_FAILED',
        'RECORDING_FAILED',
        'CONSENT_DECLINED',
        'draft',
        'completed'
      )
    );
  `);
  console.log('Successfully updated consultations_status_check constraint!');
  await client.end();
}

main().catch(console.error);
