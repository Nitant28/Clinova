/**
 * End-to-end clinical flow, in a real browser, against LOCAL Supabase + real Sarvam/Gemini:
 *   super admin → clinic → doctor invitation → doctor signs up and signs in → intake link →
 *   patient self check-in (with photo) → token in the doctor's queue → patient details →
 *   consultation: consent → recording (two-voice synthetic audio as the microphone) → diarized
 *   transcript → history extraction → follow-up questions → photo + video upload → diagnosis →
 *   prescription → signed note.
 * All people and clinical content are fictional.
 */
import crypto from 'crypto'
import { test, expect, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { assertLocalTarget, loadFullFlowEnv, MEDIA } from './env'

const env = loadFullFlowEnv()
assertLocalTarget(env)
const db = createClient(env.url, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

const stamp = Date.now().toString(36)
const ADMIN = { email: `e2e-admin-${stamp}@example.test`, password: `Adm!${crypto.randomBytes(9).toString('base64url')}` }
const DOCTOR = { email: `e2e-doctor-${stamp}@example.test`, password: `Doc!${crypto.randomBytes(9).toString('base64url')}`, name: 'Dr. Kavya E2E' }
const CLINIC = { name: `E2E ENT Clinic ${stamp}`, code: `E2E-${stamp}`.toUpperCase() }
const PATIENT = { name: `Asha E2E ${stamp}`, dob: '1988-02-14', phone: '+91 90000 12345', complaint: 'Left ear pain for three days with discharge since last night' }

async function createSuperAdmin() {
  const { data, error } = await db.auth.admin.createUser({ email: ADMIN.email, password: ADMIN.password, email_confirm: true })
  if (error || !data.user) throw new Error(`could not create local super admin: ${error?.message}`)
  const { error: profileError } = await db.from('profiles').upsert({
    id: data.user.id,
    email: ADMIN.email,
    full_name: 'E2E Platform Admin',
    platform_role: 'super_admin',
    account_status: 'active',
  })
  if (profileError) throw new Error(`could not create admin profile: ${profileError.message}`)
}

async function continueStep(page: Page) {
  await page.getByRole('button', { name: /^Continue/ }).click()
}

test('admin → doctor → patient intake → consultation, end to end', async ({ browser }) => {
  await createSuperAdmin()

  const adminCtx = await browser.newContext()
  const doctorCtx = await browser.newContext()
  const patientCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const admin = await adminCtx.newPage()
  const doctor = await doctorCtx.newPage()
  const patient = await patientCtx.newPage()
  let inviteLink = ''
  let intakeToken = ''
  let queueToken = ''

  await test.step('super admin signs in', async () => {
    await admin.goto('/admin/login')
    await admin.locator('#admin-email').fill(ADMIN.email)
    await admin.locator('#admin-password').fill(ADMIN.password)
    await admin.getByRole('button', { name: /Sign in as administrator/ }).click()
    await admin.waitForURL('**/admin/dashboard')
    await expect(admin.getByRole('heading', { name: 'Platform overview' })).toBeVisible()
  })

  await test.step('super admin creates a clinic', async () => {
    await admin.goto('/admin/clinics/new')
    await admin.locator('#name').fill(CLINIC.name)
    await admin.locator('#code').fill(CLINIC.code)
    await admin.locator('#phone').fill('+91 22 4000 0000')
    await admin.getByRole('radio', { name: /professional/i }).click()
    await admin.getByRole('button', { name: 'Create clinic' }).click()
    await admin.waitForURL('**/admin/clinics')
    await expect(admin.getByText(CLINIC.name)).toBeVisible()
    const { data } = await db.from('clinics').select('id, plan_tier, status').eq('code', CLINIC.code).single()
    expect(data?.status).toBe('active')
    expect(data?.plan_tier).toBe('professional')
  })

  await test.step('super admin invites the doctor', async () => {
    await admin.goto('/admin/invitations/new')
    await admin.locator('#email').fill(DOCTOR.email)
    await admin.locator('#clinicId').selectOption({ label: CLINIC.name })
    await admin.locator('#role').selectOption('doctor')
    await admin.getByRole('button', { name: /Generate invitation link/ }).click()
    inviteLink = await admin.locator('#invite-link').inputValue()
    expect(inviteLink).toMatch(/\/invite\/[a-f0-9]{64}$/)
  })

  await test.step('doctor accepts the invitation and signs in', async () => {
    await doctor.goto(inviteLink)
    await expect(doctor.getByText(CLINIC.name).first()).toBeVisible()
    await doctor.locator('#fullName').fill(DOCTOR.name)
    await doctor.locator('#password').fill(DOCTOR.password)
    await doctor.locator('#confirmPassword').fill(DOCTOR.password)
    await doctor.getByRole('button', { name: /Create account & join clinic/ }).click()
    await doctor.waitForURL(/\/login/)
    await doctor.locator('#login-email').fill(DOCTOR.email)
    await doctor.locator('#login-password').fill(DOCTOR.password)
    await doctor.getByRole('button', { name: /^Sign in/ }).click()
    await doctor.waitForURL('**/dashboard')
    await expect(doctor.getByText(CLINIC.name).first()).toBeVisible()
  })

  await test.step('doctor creates a patient check-in link', async () => {
    await doctor.goto('/intake-links')
    await doctor.getByRole('button', { name: /Generate new link/ }).click()
    const linkText = doctor.getByText(/\/patient\/start\/[A-Za-z0-9_-]+/).first()
    await expect(linkText).toBeVisible()
    intakeToken = ((await linkText.textContent()) ?? '').trim().split('/patient/start/')[1]
    expect(intakeToken.length).toBeGreaterThan(10)
  })

  await test.step('patient checks in on a phone and gets a token', async () => {
    await patient.goto(`/patient/start/${intakeToken}`)
    await expect(patient.getByText(CLINIC.name).first()).toBeVisible()
    await patient.locator('#intake-full-name').fill(PATIENT.name)
    await patient.locator('#intake-dob').fill(PATIENT.dob)
    await patient.locator('#intake-gender').selectOption('female')
    await patient.locator('#intake-phone').fill(PATIENT.phone)
    await patient.locator('#intake-what').fill(PATIENT.complaint)
    await patient.locator('#intake-start').fill('3 days ago')
    await patient.getByRole('radio', { name: 'Moderate' }).click()
    await patient.getByText('Ear pain', { exact: true }).click()
    await patient.locator('#intake-allergies').fill('Penicillin')
    await patient.locator('input[type="file"]').setInputFiles(MEDIA.image)
    await expect(patient.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 60_000 })
    await patient.getByText(/I explicitly consent/).click()
    await patient.getByRole('button', { name: /Submit check-in/ }).click()
    await expect(patient.getByText('You’re checked in')).toBeVisible({ timeout: 30_000 })
    queueToken = ((await patient.locator('p.font-mono').first().textContent()) ?? '').trim()
    expect(queueToken).toMatch(/\S+/)
  })

  await test.step('doctor sees the token in today’s queue and opens the patient', async () => {
    await doctor.goto('/dashboard')
    const row = doctor.locator('tr', { hasText: PATIENT.name })
    await expect(row).toBeVisible()
    await expect(row.getByText(queueToken)).toBeVisible()
    await row.getByRole('link', { name: PATIENT.name }).click()
    await doctor.waitForURL(/\/patients\/[0-9a-f-]+$/)
    await expect(doctor.getByText('Penicillin').first()).toBeVisible()
    await expect(doctor.getByText(PATIENT.complaint).first()).toBeVisible()
    await doctor.goBack()
    await doctor.locator('tr', { hasText: PATIENT.name }).getByRole('link', { name: 'Start' }).click()
    await doctor.waitForURL(/\/consultations\/new\?patient_id=/)
  })

  await test.step('consultation: patient, region and consent', async () => {
    await expect(doctor.getByText(PATIENT.complaint)).toBeVisible()
    await expect(doctor.getByText('Penicillin')).toBeVisible()
    await doctor.getByRole('radio', { name: /^ear/i }).click()
    await continueStep(doctor)
    await doctor.getByLabel(/Collection and use of health information/).check()
    await doctor.getByLabel(/Recording this consultation/).check()
    await doctor.getByLabel(/AI processing of the transcript/).check()
    await continueStep(doctor)
    await expect(doctor.getByRole('heading', { name: 'Record the consultation' })).toBeVisible()
  })

  await test.step('consultation: record, transcribe and diarize', async () => {
    await doctor.getByRole('button', { name: /Start recording/ }).click()
    await expect(doctor.getByRole('button', { name: /Stop & transcribe/ })).toBeVisible()
    await doctor.waitForTimeout(19_000) // the synthetic conversation is ~17 s
    await doctor.getByRole('button', { name: /Stop & transcribe/ }).click()
    const transcript = doctor.locator('div.max-h-80')
    await expect(transcript.getByText(/SPEAKER 1/).first()).toBeVisible({ timeout: 150_000 })
    await expect(transcript.getByText(/SPEAKER 2/).first()).toBeVisible()
    const text = (await transcript.textContent()) ?? ''
    expect(text).toMatch(/ear/i)
    expect(text).toMatch(/dard|discharge|paani/i)
    expect(/[ऀ-ॿ]/.test(text)).toBe(false) // romanized, not Devanagari
    console.log(`E2E_TRANSCRIPT ${text.replace(/\s+/g, ' ').slice(0, 700)}`)
  })

  await test.step('consultation: doctor uploads a photo and a video', async () => {
    const panel = doctor.locator('section', { has: doctor.getByRole('heading', { name: /Clinical photos & videos/ }) })
    await panel.locator('input[type="file"]').first().setInputFiles([MEDIA.consultImage, MEDIA.video])
    await expect(panel.getByText(/Uploading/)).toHaveCount(0, { timeout: 90_000 })
    await expect(panel.getByRole('img').first()).toBeVisible({ timeout: 30_000 })
  })

  await test.step('consultation: history is extracted from the transcript', async () => {
    await continueStep(doctor)
    await expect(doctor.getByText(/symptoms? found in the transcript/)).toBeVisible({ timeout: 90_000 })
    await expect(doctor.locator('input[type="checkbox"]:checked').first()).toBeVisible()
    await continueStep(doctor)
  })

  await test.step('consultation: follow-up questions come from the conversation', async () => {
    await expect(doctor.getByText(/^Why:/).first()).toBeVisible({ timeout: 90_000 })
    const questions = await doctor.locator('li p.text-sm.font-medium').allTextContents()
    console.log(`E2E_FOLLOW_UPS ${JSON.stringify(questions)}`)
    const answer = doctor.getByPlaceholder("Patient's answer, as you heard it").first()
    if (await answer.isVisible()) await answer.fill('No hearing loss, no dizziness')
    await continueStep(doctor)
  })

  await test.step('consultation: diagnosis and prescription', async () => {
    await doctor.getByRole('button', { name: 'Acute otitis media', exact: true }).click()
    await doctor.getByPlaceholder(/Search brand or ingredient/).fill('augmentin')
    await doctor.getByRole('option').first().click()
    await doctor.getByLabel(/^Dose for /).first().fill('1 tablet')
    await doctor.getByLabel(/^Frequency for /).first().fill('Twice daily')
    await doctor.getByLabel(/^Duration for /).first().fill('5 days')
    await doctor.getByPlaceholder(/Otoscopy/).fill('Left TM bulging and congested. Right ear normal.')
    await continueStep(doctor)
  })

  await test.step('consultation: review and sign', async () => {
    const note = doctor.locator('textarea.note-display')
    await expect(note).toHaveValue(/Acute otitis media/i)
    await doctor.getByLabel(/I have reviewed this note/).check()
    await doctor.getByRole('button', { name: /Sign & finalize/ }).click()
    await doctor.waitForURL(/\/consultations\/[0-9a-f-]{36}$/, { timeout: 60_000 })
    await expect(doctor.getByText('Signed — read-only')).toBeVisible()
  })

  await test.step('records are consistent in the database', async () => {
    const { data: clinic } = await db.from('clinics').select('id').eq('code', CLINIC.code).single()
    const { data: patients } = await db.from('patients').select('id, date_of_birth, known_allergies, clinic_id').eq('full_name', PATIENT.name)
    expect(patients).toHaveLength(1)
    expect(patients![0].clinic_id).toBe(clinic!.id)
    expect(patients![0].date_of_birth).toBe(PATIENT.dob)
    const { data: consults } = await db
      .from('consultations')
      .select('id, status, diagnosis_name, region, transcript_text, clinic_id, stt_job')
      .eq('patient_id', patients![0].id)
    expect(consults).toHaveLength(1)
    expect(consults![0]).toMatchObject({ status: 'COMPLETED', diagnosis_name: 'Acute otitis media', region: 'ear', clinic_id: clinic!.id, stt_job: null })
    // The recording was held only while it was transcribed.
    const { data: leftover } = await db.storage.from('consultation-audio').list(`${clinic!.id}/${consults![0].id}`)
    expect(leftover ?? []).toHaveLength(0)
    const { data: media } = await db.from('patient_media').select('source, mime_type, consultation_id').eq('patient_id', patients![0].id)
    expect(media).toHaveLength(3) // intake photo + consultation photo + consultation video
    expect(media!.filter((m) => m.source === 'patient_intake')).toHaveLength(1)
    const consultMedia = media!.filter((m) => m.source === 'doctor')
    expect(consultMedia.map((m) => m.mime_type).sort()).toEqual(['image/png', 'video/mp4'])
    expect(consultMedia.every((m) => m.consultation_id)).toBe(true)
  })

  await Promise.all([adminCtx.close(), doctorCtx.close(), patientCtx.close()])
})
