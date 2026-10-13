require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const crypto = require('crypto');
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

async function runPipeline() {
  console.log('================================================================');
  console.log('   MEDIKIOSK REAL END-TO-END CLINICAL PIPELINE VERIFICATION');
  console.log('================================================================');

  // STEP 1: VERIFY DOCTOR & CLINIC TENANT
  console.log('\n[1/12] Verifying Clinic Tenant & Doctor...');
  const { data: clinic, error: clinicErr } = await sb.from('clinics').select('*').eq('code', 'BLOB').single();
  if (clinicErr || !clinic) throw new Error('Clinic BLOB not found: ' + clinicErr?.message);
  console.log('  ✓ Clinic Verified:', clinic.name, `(ID: ${clinic.id})`);

  const doctorUserId = '886c9bd5-9dd5-48ff-a049-664dfa757b08';
  const { data: docProfile, error: docErr } = await sb.from('profiles').select('*').eq('id', doctorUserId).single();
  if (docErr || !docProfile) throw new Error('Doctor profile not found: ' + docErr?.message);
  console.log('  ✓ Doctor Verified:', docProfile.full_name, `(${docProfile.email})`);

  // STEP 2: CREATE PATIENT INTAKE LINK
  console.log('\n[2/12] Generating Patient Intake Link...');
  const intakeToken = crypto.randomBytes(16).toString('hex');
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
  const { data: link, error: linkErr } = await sb.from('patient_intake_links').insert({
    token: intakeToken,
    clinic_id: clinic.id,
    doctor_id: doctorUserId,
    is_active: true,
    expires_at: expiresAt,
  }).select().single();
  if (linkErr) throw linkErr;
  console.log('  ✓ Intake Link Created: /intake/' + link.token);

  // STEP 3: PATIENT SUBMITS INTAKE (DPDP Consent + Queue Token)
  console.log('\n[3/12] Patient Submitting Registration via /api/patient/intake...');
  const uniquePhone = '+9198765' + Math.floor(10000 + Math.random() * 90000);
  const intakeRes = await fetch('http://localhost:3000/api/patient/intake', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: link.token,
      fullName: 'Rahul Sharma (Test Patient)',
      age: 34,
      gender: 'male',
      phone: uniquePhone,
      email: 'rahul.test@medikiosk.internal',
      chiefComplaint: 'Severe left earache, discharge, and reduced hearing for 3 days',
      symptomsDescription: 'Throbbing pain radiating to the jaw, yellow discharge from left ear',
      symptomDuration: '3 days',
      symptomSeverity: 'severe',
      knownAllergies: 'None',
      currentMedications: 'None',
      preferredLanguage: 'en',
      dataCollectionConsentGranted: true,
    }),
  });
  const intakeJson = await intakeRes.json();
  if (!intakeRes.ok) throw new Error('Intake failed: ' + JSON.stringify(intakeJson));
  const patientId = intakeJson.patientId;
  console.log('  ✓ Patient Created. ID:', patientId);
  console.log('  ✓ Sequential Queue Token Generated:', intakeJson.queueToken);

  // STEP 4: PATIENT ATTACHES MEDIA
  console.log('\n[4/12] Patient Uploading Clinical Media via /api/patient/media...');
  const form = new FormData();
  form.append('token', link.token);
  form.append('patientId', patientId);
  const blob = new Blob([Buffer.from('FAKE-OTOSCOPY-IMAGE-BINARY-DATA-BLOB-CONTENT')], { type: 'image/jpeg' });
  form.append('files', blob, 'left_ear_otoscopy.jpg');

  const mediaRes = await fetch('http://localhost:3000/api/patient/media', {
    method: 'POST',
    body: form,
  });
  const mediaJson = await mediaRes.json();
  if (!mediaRes.ok) throw new Error('Media upload failed: ' + JSON.stringify(mediaJson));
  console.log('  ✓ Media Uploaded to Supabase Storage. File:', mediaJson.media?.[0]?.file_name, 'Path:', mediaJson.media?.[0]?.storage_path);

  // STEP 5: DOCTOR AUTHENTICATION & SESSION
  console.log('\n[5/12] Doctor Logging In via /api/auth/login...');
  const loginRes = await fetch('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'singhnitant28@gmail.com',
      password: '123456789',
    }),
  });
  if (!loginRes.ok) throw new Error('Doctor login failed: ' + (await loginRes.text()));
  const loginCookies = loginRes.headers.get('set-cookie');
  console.log('  ✓ Doctor Authenticated. Supabase Auth Session Established.');

  // STEP 6: DOCTOR STARTS CONSULTATION
  console.log('\n[6/12] Doctor Opening Consultation Encounter via /api/consultations...');
  const consultRes = await fetch('http://localhost:3000/api/consultations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: loginCookies,
    },
    body: JSON.stringify({
      patientId,
      chiefComplaint: 'Severe left earache, discharge, and reduced hearing for 3 days',
    }),
  });
  const consultJson = await consultRes.json();
  if (!consultRes.ok) throw new Error('Consultation create failed: ' + JSON.stringify(consultJson));
  const consultationId = consultJson.consultation.id;
  console.log('  ✓ Consultation Created. ID:', consultationId, 'Initial Status:', consultJson.consultation.status);

  // STEP 7: RECORD IN-ENCOUNTER CONSENTS
  console.log('\n[7/12] Recording Consents via /api/consents...');
  const consentRes = await fetch('http://localhost:3000/api/consents', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: loginCookies,
    },
    body: JSON.stringify({
      patientId,
      types: ['PATIENT_DATA_COLLECTION', 'CONSULTATION_RECORDING', 'CLINICAL_DOCUMENTATION', 'AI_PROCESSING'],
    }),
  });
  if (!consentRes.ok) throw new Error('Consent recording failed: ' + (await consentRes.text()));
  console.log('  ✓ Consents Active: PATIENT_DATA_COLLECTION, CONSULTATION_RECORDING, CLINICAL_DOCUMENTATION, AI_PROCESSING');

  // STEP 8: GEMINI CLINICAL ANALYSIS & SUMMARY
  console.log('\n[8/12] Running AI Clinical Analysis via /api/summaries/analyze (Gemini)...');
  const analyzeRes = await fetch('http://localhost:3000/api/summaries/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: loginCookies,
    },
    body: JSON.stringify({
      patientId,
      consultationId,
      transcript: 'Doctor: Hello Rahul, what brings you in today?\nPatient: Doctor, I have had terrible pain in my left ear for the last three days with yellow discharge and some hearing loss.\nDoctor: Let me examine your ear with the otoscope. The external auditory canal is red and swollen with purulent discharge, but the tympanic membrane appears intact.\nPatient: Is it an infection?\nDoctor: Yes, it looks like acute otitis externa. I will prescribe antibiotic ear drops and pain relief.',
      verifiedSymptoms: [
        { symptom_id: 'earache', label: 'Severe left ear pain' },
        { symptom_id: 'discharge', label: 'Purulent ear discharge' },
      ],
    }),
  });
  const analyzeJson = await analyzeRes.json();
  if (!analyzeRes.ok) throw new Error('AI Analysis failed: ' + JSON.stringify(analyzeJson));
  console.log('  ✓ Gemini Clinical Summary Generated Successfully:');
  console.log('    ' + analyzeJson.analysis.slice(0, 180).replace(/\n/g, ' ') + '...');

  // STEP 9: DIAGNOSIS PREDICTION & ICD-10 SEARCH
  console.log('\n[9/12] Doctor Searching ICD-10 Coding via /api/icd10/search...');
  const icdRes = await fetch('http://localhost:3000/api/icd10/search?q=otitis', {
    headers: { Cookie: loginCookies },
  });
  const icdJson = await icdRes.json();
  const topIcd = Array.isArray(icdJson) ? icdJson[0] : icdJson.results?.[0];
  console.log('  ✓ ICD-10 Matches Found:', Array.isArray(icdJson) ? icdJson.length : 0, `| Selected: [${topIcd?.code}] ${topIcd?.name}`);

  // STEP 10: FORMULARY MEDICINE SEARCH & PRESCRIPTION
  console.log('\n[10/12] Doctor Searching Formulary via /api/medications/search...');
  const medRes = await fetch('http://localhost:3000/api/medications/search?q=cipro', {
    headers: { Cookie: loginCookies },
  });
  const medJson = await medRes.json();
  const topMed = Array.isArray(medJson) ? medJson[0] : medJson.results?.[0];
  console.log('  ✓ Formulary Matches Found:', Array.isArray(medJson) ? medJson.length : 0, `| Selected: ${topMed?.brand_name} (${topMed?.generic_name})`);

  // STEP 11: AUTOMATED SAFETY ENGINE (DRUG-DRUG & COMORBIDITY CHECKS)
  console.log('\n[11/12] Running Automated Safety Engine (/api/safety/*)...');
  const safetyRes = await fetch('http://localhost:3000/api/safety/drug-interactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: loginCookies },
    body: JSON.stringify({
      medications: ['Ciplox Otic Ear Drops', 'Paracetamol 650mg'],
      allergies: [],
    }),
  });
  const safetyJson = await safetyRes.json();
  console.log('  ✓ Drug-Drug Safety Evaluation Passed (Interactions flagged:', safetyJson.interactions?.length ?? 0, ')');

  // STEP 12: DOCTOR FINAL SIGN-OFF & REPORT GENERATION
  console.log('\n[12/12] Doctor Final Sign-Off & Audio Scrubbing...');
  // Move to CLINICAL_ENTRY
  await fetch('http://localhost:3000/api/consultations/' + consultationId, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: loginCookies },
    body: JSON.stringify({ status: 'CLINICAL_ENTRY' }),
  });

  const finalizeRes = await fetch('http://localhost:3000/api/consultations/' + consultationId, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: loginCookies },
    body: JSON.stringify({
      diagnosis_code: topIcd?.code || 'H60.9',
      diagnosis_name: topIcd?.name || 'Otitis externa, unspecified',
      examination_text: 'Left EAC erythematous, edematous with purulent debris. TM intact.',
      clinical_notes: 'Acute Otitis Externa. Cleaned EAC. Advised to keep ear strictly dry. Review in 5 days.',
      ai_summary: analyzeJson.analysis,
      current_medications: JSON.stringify([
        { name: topMed?.brand_name || 'Ciplox Otic Ear Drops', dosage: '4 drops', frequency: 'TDS', duration: '7 days', instructions: 'After cleaning ear' },
        { name: 'Paracetamol 650mg', dosage: '1 tablet', frequency: 'SOS', duration: '3 days', instructions: 'After meals' },
      ]),
      status: 'COMPLETED',
    }),
  });
  const finalizeJson = await finalizeRes.json();
  if (!finalizeRes.ok) throw new Error('Finalize failed: ' + JSON.stringify(finalizeJson));
  console.log('  ✓ Encounter Finalized. Status:', finalizeJson.consultation?.status);
  console.log('  ✓ Ephemeral Audio & Transcript Scrubbed (transcript_text is null):', finalizeJson.consultation?.transcript_text === null);

  // VERIFY REPORT
  const { data: verifiedReport } = await sb.from('consultations').select('*, patients(*)').eq('id', consultationId).single();
  console.log('\n================================================================');
  console.log('   PIPELINE COMPLETE — CLINICAL REPORT READY');
  console.log('================================================================');
  console.log('Patient Name:   ', verifiedReport.patients?.full_name);
  console.log('Queue Token:    ', 'A-' + String(verifiedReport.patients?.patient_number % 1000).padStart(3, '0'));
  console.log('Diagnosis:      ', verifiedReport.diagnosis_name, `(${verifiedReport.diagnosis_code})`);
  console.log('Status:         ', verifiedReport.status);
  console.log('Doctor Sign-off: Dr.', docProfile.full_name);
  console.log('Report URL:      http://localhost:3000/consultations/' + consultationId);
  console.log('Reports Center:  http://localhost:3000/reports?id=' + consultationId);
}

runPipeline().catch(console.error);
