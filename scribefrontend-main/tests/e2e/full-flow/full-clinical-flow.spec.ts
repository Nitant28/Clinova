/**
 * End-to-end clinical flow, in a real browser, against LOCAL Supabase + real Sarvam/Gemini:
 *   super admin → clinic → doctor invitation → doctor signs up and signs in → intake link →
 *   patient self check-in (with photo) → token in the doctor's queue → patient details →
 *   new consultation by name search → photo + video upload → recording (two-voice synthetic audio as the
 *   microphone, consent given at check-in) → diarized transcript → SOP report drafted from the
 *   conversation → follow-up questions → doctor completes required sections → signed report.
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
const PATIENT = { name: `Asha E2E ${stamp}`, dob: '1988-02-14', phone: '+91 90000 12345', complaint: 'Ear pain; Ear discharge' }
const REGISTRATION = 'MMC 2026/E2E/0001'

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

/** Fills the dose and frequency of every prescription row the doctor has not completed yet. */
async function completePrescriptions(page: Page) {
  for (const [label, value] of [
    [/^Dose for /, '1 tablet'],
    [/^Frequency for /, 'Twice daily'],
  ] as const) {
    for (const field of await page.getByLabel(label).all()) if (!(await field.inputValue()).trim()) await field.fill(value)
  }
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
    // Entered once, here, at onboarding — never asked again.
    await doctor.locator('#registrationNumber').fill(REGISTRATION)
    await doctor.getByRole('button', { name: /Create account & join clinic/ }).click()
    await doctor.waitForURL(/\/login/)
    await doctor.locator('#login-email').fill(DOCTOR.email)
    await doctor.locator('#login-password').fill(DOCTOR.password)
    await doctor.getByRole('button', { name: /^Sign in/ }).click()
    await doctor.waitForURL('**/dashboard')
    await expect(doctor.getByText(CLINIC.name).first()).toBeVisible()
  })

  await test.step('the administrator sees the doctor’s registration number on Clinicians', async () => {
    await admin.goto('/admin/doctors')
    const row = admin.locator('tr', { hasText: DOCTOR.email })
    await expect(row.getByText(`Reg. No. ${REGISTRATION}`)).toBeVisible()
  })

  await test.step('the doctor’s settings do not show or ask for the registration number', async () => {
    await doctor.goto('/settings')
    await expect(doctor.getByRole('heading', { name: 'Profile' })).toBeVisible()
    await expect(doctor.getByText(/registration number/i)).toHaveCount(0)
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
    // "I am suffering from": type part of a word and pick from the suggestions.
    for (const [typed, pick] of [
      ['ear p', 'Ear pain'],
      ['ear d', 'Ear discharge'],
    ] as const) {
      await patient.locator('#intake-suffering').fill(typed)
      await patient.getByRole('option', { name: new RegExp(`^${pick}`) }).first().click()
    }
    await patient.locator('#intake-meds').fill('Paracetamol 650')
    await patient.locator('#intake-allergies').fill('Penicillin')
    await patient.locator('input[type="file"]').setInputFiles(MEDIA.image)
    await expect(patient.getByText('Uploaded', { exact: true })).toBeVisible({ timeout: 60_000 })
    // One tap accepts the Terms & Conditions and submits.
    await patient.getByRole('button', { name: /Agree & submit/ }).click()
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
  })

  await test.step('new consultation: typing part of the name finds the patient', async () => {
    await doctor.goto('/consultations/new')
    await doctor.getByLabel('Search patient by name').fill(PATIENT.name.slice(0, 4).toUpperCase())
    await doctor.getByRole('option', { name: new RegExp(PATIENT.name) }).click()
    await doctor.waitForURL(/\/consultations\/new\?patient_id=/)
  })

  await test.step('consultation step 1: check-in details, no region, no consent tab', async () => {
    // "I am suffering from" replaces the region selector: prefilled from check-in, editable by the doctor.
    for (const item of PATIENT.complaint.split('; ')) await expect(doctor.getByRole('button', { name: `Remove ${item}` })).toBeVisible()
    await doctor.locator('#wiz-suffering').fill('fev')
    await doctor.getByRole('option', { name: /^Fever/ }).first().click()
    await expect(doctor.getByRole('button', { name: 'Remove Fever' })).toBeVisible()
    await expect(doctor.getByText('Penicillin')).toBeVisible()
    await expect(doctor.getByText('Paracetamol 650')).toBeVisible()
    await expect(doctor.getByRole('radio', { name: /^ear/i })).toHaveCount(0)
    await expect(doctor.getByRole('navigation', { name: 'Consultation progress' }).getByText('Consent')).toHaveCount(0)
    await doctor.getByRole('button', { name: 'Start consultation' }).click()
    await expect(doctor.getByRole('heading', { name: 'Record the consultation' })).toBeVisible()
    await expect(doctor).toHaveURL(/\/consultations\/[0-9a-f-]{36}$/)
  })

  await test.step('consultation step 2: doctor uploads a photo and a video', async () => {
    const panel = doctor.locator('section', { has: doctor.getByRole('heading', { name: /Photos & videos/ }) })
    await panel.locator('input[type="file"]').first().setInputFiles([MEDIA.consultImage, MEDIA.video])
    await expect(panel.getByText(/Uploading/)).toHaveCount(0, { timeout: 90_000 })
    await expect(panel.getByRole('img').first()).toBeVisible({ timeout: 30_000 })
  })

  await test.step('consultation step 2: record; the report opens once it is transcribed', async () => {
    // Consent was given with the check-in Terms & Conditions, so recording starts directly.
    await doctor.getByRole('button', { name: /^Start recording/ }).click()
    await expect(doctor.getByRole('button', { name: /Stop & create report/ })).toBeVisible()
    await doctor.waitForTimeout(19_000) // the synthetic conversation is ~17 s
    await doctor.getByRole('button', { name: /Stop & create report/ }).click()
    await expect(doctor.getByRole('heading', { name: 'Ready to sign' })).toBeVisible({ timeout: 150_000 })
    await doctor.getByRole('button', { name: /Conversation transcript/ }).click()
    const transcript = doctor.locator('div.max-h-96')
    await expect(transcript.getByText(/SPEAKER 1/).first()).toBeVisible()
    await expect(transcript.getByText(/SPEAKER 2/).first()).toBeVisible()
    const text = (await transcript.textContent()) ?? ''
    expect(text).toMatch(/ear/i)
    expect(text).toMatch(/dard|discharge|paani/i)
    expect(/[ऀ-ॿ]/.test(text)).toBe(false) // romanized, not Devanagari
    console.log(`E2E_TRANSCRIPT ${text.replace(/\s+/g, ' ').slice(0, 700)}`)
  })

  await test.step('consultation step 3: the conversation is filed under the SOP headings', async () => {
    await expect(doctor.getByText(/Filed from the conversation/)).toBeVisible({ timeout: 90_000 })
    await expect(doctor.getByText('From conversation').first()).toBeVisible()
    await expect(doctor.getByText('From check-in').first()).toBeVisible()
    const filed = await doctor.locator('section[aria-labelledby="sop-2"] li').allTextContents()
    console.log(`E2E_REPORT_DRAFT ${JSON.stringify(filed).slice(0, 700)}`)
  })

  await test.step('consultation step 3: follow-up questions come from the conversation', async () => {
    await expect(doctor.getByText(/^Why:/).first()).toBeVisible({ timeout: 90_000 })
    const questions = await doctor.locator('li p.text-sm.font-medium').allTextContents()
    console.log(`E2E_FOLLOW_UPS ${JSON.stringify(questions)}`)
  })

  await test.step('consultation step 3: doctor completes what was not said, using the dropdowns', async () => {
    await doctor.getByRole('combobox', { name: 'Add diagnosis' }).fill('acute oti')
    await doctor.getByRole('option', { name: 'Acute otitis media', exact: true }).click()
    await doctor.getByRole('combobox', { name: 'Add examination finding' }).fill('bulging')
    await doctor.getByRole('option', { name: /tympanic membrane bulging/ }).click()
    await doctor.getByPlaceholder(/Search brand or ingredient/).fill('augmentin')
    await doctor.getByRole('option', { name: /Augmentin/ }).first().click()
    await completePrescriptions(doctor)
    const followUp = doctor.getByRole('combobox', { name: 'Follow-up plan' })
    if (await followUp.isVisible()) {
      await followUp.fill('1 week')
      await doctor.getByRole('option', { name: 'Review after 1 week' }).click()
    }
    // The doctor is never asked for (or shown) the registration number while writing the report.
    await expect(doctor.getByText(/registration number/i)).toHaveCount(0)
  })

  await test.step('consultation step 3: medication safety blocks Augmentin for a penicillin-allergic patient', async () => {
    const augmentinAlert = doctor.getByText(/High risk · Allergy: penicillin — Augmentin/)
    await expect(augmentinAlert).toBeVisible({ timeout: 20_000 })
    await expect(doctor.getByRole('button', { name: 'Sign report' })).toBeDisabled()
    // Every HIGH alert needs a written clinical justification (or the medicine changed) before signing.
    for (const box of await doctor.getByPlaceholder(/Clinical justification/).all()) {
      await box.fill('Tolerated amoxicillin in 2025; the rash was to penicillin V. Patient counselled.')
    }
    await expect(doctor.getByText(/Justification recorded/).first()).toBeVisible()
    await expect(doctor.getByRole('button', { name: 'Sign report' })).toBeEnabled({ timeout: 20_000 })
    await expect(doctor.getByText('All changes saved')).toBeVisible({ timeout: 15_000 })
  })

  await test.step('consultation step 3: the consultant summary is written from the finished report', async () => {
    const summary = doctor.getByTestId('consultant-summary')
    await expect(summary).toHaveValue(/ear/i, { timeout: 30_000 })
    await expect(summary).toHaveValue(/otitis media/i)
    // Once the report is complete the AI narrative replaces the built-from-report version (or keeps it if not grounded).
    await expect(doctor.getByText('Updating…')).toHaveCount(0, { timeout: 40_000 })
    console.log(`E2E_SUMMARY ${(await summary.inputValue()).slice(0, 600)}`)
    await expect(doctor.getByText('All changes saved')).toBeVisible({ timeout: 15_000 })
  })

  await test.step('consultation: sign and send to the patient', async () => {
    await doctor.getByRole('button', { name: 'Sign report' }).click()
    await expect(doctor.getByText('Signed record')).toBeVisible({ timeout: 60_000 })
    await expect(doctor.getByText(`Reg. No. ${REGISTRATION}`)).toBeVisible()
    await expect(doctor.locator('section[aria-labelledby="consultant-summary-title"]')).toContainText(/otitis media/i)
    await expect(doctor.getByRole('link', { name: /Send on WhatsApp/ })).toHaveAttribute('href', /^https:\/\/wa\.me\/919000012345\?text=/)
  })

  await test.step('opening the patient shows the complete report with all photos and videos', async () => {
    const { data: p } = await db.from('patients').select('id').eq('full_name', PATIENT.name).single()
    await doctor.goto(`/patients/${p!.id}`)
    await expect(doctor.getByText('Signed record')).toBeVisible()
    await expect(doctor.getByText('Acute otitis media').first()).toBeVisible()
    // The visit, with its consultant summary, is in the patient's medical history.
    const history = doctor.locator('section[aria-labelledby="visits-title"]')
    await expect(history.getByRole('heading', { name: 'Medical history' })).toBeVisible()
    await expect(history).toContainText(/otitis media/i)
    const media = doctor.locator('section[aria-labelledby="media-title"]')
    await expect(media.getByRole('img').first()).toBeVisible({ timeout: 30_000 })
  })

  await test.step('records are consistent in the database', async () => {
    const { data: clinic } = await db.from('clinics').select('id').eq('code', CLINIC.code).single()
    const { data: patients } = await db
      .from('patients')
      .select('id, date_of_birth, chief_complaint, reported_medications, clinic_id')
      .eq('full_name', PATIENT.name)
    expect(patients).toHaveLength(1)
    expect(patients![0]).toMatchObject({ clinic_id: clinic!.id, date_of_birth: PATIENT.dob, chief_complaint: PATIENT.complaint, reported_medications: 'Paracetamol 650' })
    const { data: consents } = await db.from('consents').select('consent_type').eq('patient_id', patients![0].id).eq('status', 'active')
    expect(new Set(consents!.map((c) => c.consent_type))).toEqual(
      new Set(['PATIENT_DATA_COLLECTION', 'CLINICAL_DOCUMENTATION', 'CONSULTATION_RECORDING', 'AI_PROCESSING']),
    )
    const { data: consults } = await db
      .from('consultations')
      .select('id, status, region, report, note_text, ai_summary, summary_provider, transcript_text, clinic_id, stt_job')
      .eq('patient_id', patients![0].id)
    expect(consults).toHaveLength(1)
    expect(consults![0]).toMatchObject({ status: 'COMPLETED', region: null, transcript_text: null, clinic_id: clinic!.id, stt_job: null })
    const report = consults![0].report as { diagnoses: Array<{ name: string; code: string | null }>; chief_complaints: unknown[]; follow_up: unknown }
    expect(report.diagnoses).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Acute otitis media', code: 'H6690' })]))
    expect((report.chief_complaints as Array<{ text: string }>).some((c) => /fever/i.test(c.text))).toBe(true)
    expect(report.follow_up).toBeTruthy()
    expect(consults![0].note_text).toContain('CHIEF COMPLAINT')
    const saved = (consults![0].report as { consultant_summary: { text: string; source: string } }).consultant_summary
    expect(saved.text.length).toBeGreaterThan(40)
    expect(['ai', 'template']).toContain(saved.source)
    expect(consults![0]).toMatchObject({ ai_summary: saved.text, summary_provider: saved.source })
    expect(consults![0].note_text).toContain('CONSULTANT SUMMARY')
    expect(consults![0].note_text).toContain(`Reg. No. ${REGISTRATION}`)
    const safety = consults![0].report as { safety_overrides: Array<{ title: string; reason: string }>; safety_check: { version: string } }
    expect(safety.safety_overrides).toEqual(expect.arrayContaining([expect.objectContaining({ title: expect.stringMatching(/^Allergy: penicillin/) })]))
    expect(safety.safety_check.version).toBeTruthy()
    expect(consults![0].note_text).toContain('Safety alert acknowledged: Allergy: penicillin')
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
