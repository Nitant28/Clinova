'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, Building2, Check, CheckCircle2, FileText, Loader2, Lock, Send, UploadCloud, X } from 'lucide-react'
import PrivacyNotice from '@/features/consent/components/PrivacyNotice'
import LanguageSwitcher from '@/features/i18n/LanguageSwitcher'
import { INTAKE_REGIONS, PATIENT_COMPLAINTS, type IntakeRegion } from '@/features/intake/simple-complaints'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n/locales'
import { PATIENT_COPY, complaintLabel } from '@/lib/i18n/patient'
import { cn } from '@/lib/utils'
import { uploadIntakeFile } from '@/lib/media/browser-upload'
import { MIN_DOB, ageFromDob, todayIsoDate, validateDateOfBirth } from '@/lib/clinical/age'

const MAX_FILES = 6

type StagedFile = {
  localId: string
  file: File
  previewUrl: string
  status: 'uploading' | 'done' | 'error'
  stagingId?: string
  error?: string
}

export default function PatientIntakeForm({
  token,
  clinicName,
}: {
  token: string
  clinicName: string
}) {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ patientNumber: number; queueToken: string } | null>(null)
  const [region, setRegion] = useState<IntakeRegion>('ear')
  const [complaintIds, setComplaintIds] = useState<string[]>([])
  const [photos, setPhotos] = useState<StagedFile[]>([])
  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: '' as '' | 'male' | 'female' | 'other',
    phone: '',
    email: '',
    address: '',
    emergencyContact: '',
    whatBringsYou: '',
    problemStart: '',
    symptomsDescription: '',
    priorTreatment: '',
    currentMedications: '',
    knownAllergies: '',
    symptomDuration: '',
    symptomSeverity: '',
    dataCollectionConsentGranted: false,
  })

  const t = PATIENT_COPY[locale]
  const complaints = PATIENT_COMPLAINTS[region]
  const previews = photos
  const today = todayIsoDate()
  const derivedAge = ageFromDob(form.dateOfBirth)

  useEffect(() => {
    const stored = window.localStorage.getItem('medikiosk_patient_locale')
    if (isLocale(stored)) setLocale(stored)
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    window.localStorage.setItem('medikiosk_patient_locale', locale)
  }, [locale])

  useEffect(() => {
    return () => {
      photos.forEach((item) => URL.revokeObjectURL(item.previewUrl))
    }
  }, [photos])

  async function uploadOne(entry: StagedFile) {
    return uploadIntakeFile({ token, file: entry.file })
  }

  function onPhotos(list: FileList | null) {
    if (!list) return
    const room = MAX_FILES - photos.length
    const selected = Array.from(list).slice(0, Math.max(0, room))
    if (!selected.length) {
      setError(`You can attach up to ${MAX_FILES} files.`)
      return
    }
    setError(null)
    const queued: StagedFile[] = selected.map((file) => ({
      localId: `${file.name}-${file.size}-${Math.random()}`,
      file,
      previewUrl: URL.createObjectURL(file),
      status: 'uploading',
    }))
    setPhotos((prev) => [...prev, ...queued])
    queued.forEach((entry) => {
      void uploadOne(entry)
        .then((stagingId) => {
          setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'done', stagingId } : p)))
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : 'Upload failed'
          setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'error', error: message } : p)))
        })
    })
  }

  async function retryPhoto(entry: StagedFile) {
    setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'uploading', error: undefined } : p)))
    try {
      const stagingId = await uploadOne(entry)
      setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'done', stagingId } : p)))
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed'
      setPhotos((prev) => prev.map((p) => (p.localId === entry.localId ? { ...p, status: 'error', error: message } : p)))
    }
  }

  async function removePhoto(entry: StagedFile) {
    if (entry.stagingId) {
      await fetch(`/api/patient/media?token=${encodeURIComponent(token)}&id=${encodeURIComponent(entry.stagingId)}`, {
        method: 'DELETE',
      })
    }
    URL.revokeObjectURL(entry.previewUrl)
    setPhotos((prev) => prev.filter((p) => p.localId !== entry.localId))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!form.fullName.trim()) {
      setError(t.nameRequired)
      return
    }
    const dob = validateDateOfBirth(form.dateOfBirth)
    if (dob.ok === false) {
      setError(dob.error)
      return
    }
    if (!form.whatBringsYou.trim() && !complaintIds.length) {
      setError('Please describe what brings you to the clinic or select symptoms.')
      return
    }
    if (!form.dataCollectionConsentGranted) {
      setError(t.consentRequired)
      return
    }

    const selectedLabels = complaintIds.map((id) => complaintLabel('en', id))
    const chief = form.whatBringsYou.trim() || selectedLabels.join('; ')
    const symptomDetails = [
      form.symptomsDescription.trim() ? `Symptoms: ${form.symptomsDescription.trim()}` : null,
      selectedLabels.length ? `Selected categories: ${selectedLabels.join('; ')}` : null,
    ]
      .filter(Boolean)
      .join('\n')

    if (saving) return
    if (photos.some((p) => p.status === 'uploading')) {
      setError('Wait for attachments to finish uploading before submitting.')
      return
    }
    if (photos.some((p) => p.status === 'error')) {
      setError('Remove or retry failed attachments before submitting.')
      return
    }

    setSaving(true)
    try {
      const res = await fetch('/api/patient/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token,
          fullName: form.fullName.trim(),
          dateOfBirth: form.dateOfBirth,
          gender: form.gender || undefined,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          address: form.address.trim() || undefined,
          emergencyContact: form.emergencyContact.trim() || undefined,
          chiefComplaint: chief,
          symptomsDescription: symptomDetails || chief,
          symptomDuration: form.problemStart.trim() || form.symptomDuration || undefined,
          symptomSeverity: form.symptomSeverity || undefined,
          priorTreatment: form.priorTreatment.trim() || undefined,
          currentMedications: form.currentMedications.trim() || undefined,
          knownAllergies: form.knownAllergies.trim() || undefined,
          preferredLanguage: locale,
          dataCollectionConsentGranted: true,
          stagingIds: photos.map((p) => p.stagingId).filter(Boolean),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Intake submission failed')

      setDone({
        patientNumber: json.patientNumber,
        queueToken: json.queueToken,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Intake submission failed')
    } finally {
      setSaving(false)
    }
  }

  if (done) {
    return (
      <div className="card animate-fade-in-up overflow-hidden text-center">
        <div className="h-1.5 bg-brand-gradient" aria-hidden />
        <div className="space-y-6 p-8">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
            <CheckCircle2 className="h-8 w-8" aria-hidden />
          </span>
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink">You’re checked in</h2>
            <p className="mt-2 text-sm text-muted">
              Thank you, {form.fullName}. Your details have been shared securely with your doctor.
            </p>
          </div>
          <div className="rounded-2xl bg-brand-gradient p-6 text-white shadow-brand-glow">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-100">Your token number</p>
            <p className="mt-2 font-mono text-5xl font-bold tracking-wider">{done.queueToken}</p>
            <p className="mt-2 text-xs text-brand-100">Show this at the reception desk when your number is called.</p>
          </div>
          <p className="flex items-center justify-center gap-1.5 text-xs text-muted">
            <Building2 className="h-3.5 w-3.5" aria-hidden />
            {clinicName}
          </p>
        </div>
      </div>
    )
  }

  const sectionTitle = (n: number, title: string, hint?: string) => (
    <div className="mb-5 flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 ring-1 ring-inset ring-brand-100">
        {n}
      </span>
      <div>
        <h2 className="font-display text-[15px] font-semibold tracking-tight text-ink">{title}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  )

  return (
    <form onSubmit={submit} className="animate-fade-in-up space-y-5">
      <div className="card p-6 sm:p-7">
        <p className="eyebrow">Self check-in</p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-ink">Tell us about your visit</h1>
        <p className="mt-1.5 text-sm text-muted">It takes about two minutes. Your doctor reads this before you go in.</p>
        <div className="mt-5 border-t border-line pt-5">
          <LanguageSwitcher value={locale} onChange={setLocale} label={t.language} />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
          <span>{error}</span>
        </div>
      )}

      <section className="card p-6 sm:p-7">
        {sectionTitle(1, 'About you')}
        <div className="space-y-4">
          <div>
            <label htmlFor="intake-full-name" className="label">
              Full name *
            </label>
            <input
              id="intake-full-name"
              autoComplete="name"
              className="input"
              required
              value={form.fullName}
              placeholder="e.g. Rahul Sharma"
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="intake-dob" className="label">
                {t.dob} *
              </label>
              <input
                id="intake-dob"
                className="input"
                type="date"
                required
                min={MIN_DOB}
                max={today}
                autoComplete="bday"
                value={form.dateOfBirth}
                aria-describedby="intake-dob-hint"
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              />
              <p id="intake-dob-hint" className="hint">
                {derivedAge
                  ? `Age ${derivedAge.years >= 2 ? `${derivedAge.years} years` : `${derivedAge.years * 12 + derivedAge.months} months`} — calculated from date of birth`
                  : 'Your age is calculated from your date of birth.'}
              </p>
            </div>
            <div>
              <label htmlFor="intake-gender" className="label">
                Gender
              </label>
              <select
                id="intake-gender"
                className="input"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as typeof form.gender })}
              >
                <option value="">Select gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="intake-phone" className="label">
                Phone number
              </label>
              <input
                id="intake-phone"
                className="input"
                inputMode="tel"
                autoComplete="tel"
                value={form.phone}
                placeholder="+91 98765 43210"
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="intake-email" className="label">
                Email address
              </label>
              <input
                id="intake-email"
                className="input"
                type="email"
                autoComplete="email"
                value={form.email}
                placeholder="name@example.com"
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="intake-address" className="label">
                Address / city
              </label>
              <input
                id="intake-address"
                className="input"
                value={form.address}
                placeholder="e.g. Andheri West, Mumbai"
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="intake-emergency" className="label">
                Emergency contact
              </label>
              <input
                id="intake-emergency"
                className="input"
                value={form.emergencyContact}
                placeholder="e.g. Spouse / Parent (+91…)"
                onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="card p-6 sm:p-7">
        {sectionTitle(2, 'Your problem', 'In your own words — there are no wrong answers.')}
        <div className="space-y-4">
          <div>
            <label htmlFor="intake-what" className="label">
              What brings you to the clinic? *
            </label>
            <textarea
              id="intake-what"
              className="input min-h-[96px]"
              required
              rows={3}
              value={form.whatBringsYou}
              placeholder="Describe your main problem in your own words…"
              onChange={(e) => setForm({ ...form, whatBringsYou: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="intake-start" className="label">
                When did it start?
              </label>
              <input
                id="intake-start"
                className="input"
                value={form.problemStart}
                placeholder="e.g. 3 days ago"
                onChange={(e) => setForm({ ...form, problemStart: e.target.value })}
              />
            </div>
            <div>
              <p className="label" id="intake-severity-label">
                How bad is it?
              </p>
              <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-line-strong bg-surface-raised p-1" role="radiogroup" aria-labelledby="intake-severity-label">
                {(['Mild', 'Moderate', 'Severe'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    role="radio"
                    aria-checked={form.symptomSeverity === level}
                    onClick={() => setForm({ ...form, symptomSeverity: form.symptomSeverity === level ? '' : level })}
                    className={cn(
                      'rounded-lg py-1.5 text-xs font-semibold transition',
                      form.symptomSeverity === level ? 'bg-white text-brand-700 shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink',
                    )}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="intake-symptoms" className="label">
              What symptoms are you experiencing?
            </label>
            <textarea
              id="intake-symptoms"
              className="input"
              rows={2}
              value={form.symptomsDescription}
              placeholder="e.g. Sharp pain in left ear, feels blocked, worse when lying down…"
              onChange={(e) => setForm({ ...form, symptomsDescription: e.target.value })}
            />
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-ink-soft">Tap any that apply</span>
              <div className="inline-flex rounded-lg border border-line-strong bg-surface-raised p-0.5">
                {INTAKE_REGIONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={region === r}
                    onClick={() => {
                      setRegion(r)
                      setComplaintIds([])
                    }}
                    className={cn(
                      'rounded-md px-3 py-1 text-xs font-semibold transition',
                      region === r ? 'bg-white text-brand-700 shadow-sm ring-1 ring-line' : 'text-muted hover:text-ink',
                    )}
                  >
                    {t[r]}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {complaints.map((item) => {
                const selected = complaintIds.includes(item.id)
                return (
                  <label
                    key={item.id}
                    className={cn(
                      'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                      selected ? 'border-brand-600 bg-brand-600 text-white shadow-sm' : 'border-line-strong bg-white text-ink-soft hover:border-brand-200 hover:text-brand-700',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={selected}
                      onChange={() => {
                        setComplaintIds((prev) => (selected ? prev.filter((id) => id !== item.id) : [...prev, item.id]))
                      }}
                    />
                    {selected && <Check className="h-3 w-3" strokeWidth={3} aria-hidden />}
                    {complaintLabel(locale, item.id)}
                  </label>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-3">
            <div>
              <label htmlFor="intake-prior" className="label">
                Treatment so far
              </label>
              <input
                id="intake-prior"
                className="input"
                value={form.priorTreatment}
                placeholder="e.g. Ear drops yesterday"
                onChange={(e) => setForm({ ...form, priorTreatment: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="intake-meds" className="label">
                Current medicines
              </label>
              <input
                id="intake-meds"
                className="input"
                value={form.currentMedications}
                placeholder="e.g. Paracetamol 650"
                onChange={(e) => setForm({ ...form, currentMedications: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="intake-allergies" className="label">
                Allergies
              </label>
              <input
                id="intake-allergies"
                className="input"
                value={form.knownAllergies}
                placeholder="e.g. Penicillin"
                onChange={(e) => setForm({ ...form, knownAllergies: e.target.value })}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="card p-6 sm:p-7">
        {sectionTitle(3, 'Photos & documents', 'Optional. Old prescriptions, reports or a photo of the problem area.')}
        <label className="group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-surface-raised px-4 py-7 text-center transition hover:border-brand-300 hover:bg-brand-50/40">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-600 shadow-card transition group-hover:scale-105">
            <UploadCloud className="h-5 w-5" aria-hidden />
          </span>
          <span className="text-sm font-semibold text-ink">Tap to add files</span>
          <span className="text-xs text-muted">Images up to 10 MB · PDFs 15 MB · video 50 MB · up to {MAX_FILES} files</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4,video/quicktime,video/webm"
            multiple
            className="sr-only"
            onChange={(e) => {
              onPhotos(e.target.files)
              e.target.value = ''
            }}
          />
        </label>

        {previews.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {previews.map((item) => (
              <div key={item.localId} className="relative overflow-hidden rounded-xl border border-line bg-white p-2 shadow-sm">
                {item.file.type === 'application/pdf' ? (
                  <div className="flex h-20 flex-col items-center justify-center gap-1 rounded-lg bg-rose-50 text-rose-600">
                    <FileText className="h-6 w-6" aria-hidden />
                    <span className="max-w-full truncate px-1 text-[10px] text-muted">{item.file.name}</span>
                  </div>
                ) : item.file.type.startsWith('video/') ? (
                  <video src={item.previewUrl} className="h-20 w-full rounded-lg object-cover" muted />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.previewUrl} alt="" className="h-20 w-full rounded-lg object-cover" />
                )}
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <span className="min-w-0 truncate text-[10px]">
                    {item.status === 'uploading' && <span className="font-medium text-brand-700">Uploading…</span>}
                    {item.status === 'done' && <span className="font-medium text-emerald-700">Uploaded</span>}
                    {item.status === 'error' && <span className="font-medium text-rose-700">{item.error}</span>}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    {item.status === 'error' && (
                      <button type="button" className="text-[10px] font-semibold text-brand-600" onClick={() => retryPhoto(item)}>
                        Retry
                      </button>
                    )}
                    <button
                      type="button"
                      className="flex h-6 w-6 items-center justify-center rounded-full text-muted transition hover:bg-rose-50 hover:text-rose-600"
                      onClick={() => void removePhoto(item)}
                      aria-label={`Remove ${item.file.name}`}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card p-6 sm:p-7">
        {sectionTitle(4, 'Consent & privacy')}
        <div className="max-h-64 overflow-y-auto rounded-xl border border-line bg-surface-raised p-4">
          <PrivacyNotice compact />
        </div>
        <label
          className={cn(
            'mt-4 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition',
            form.dataCollectionConsentGranted ? 'border-brand-300 bg-brand-50/60 text-ink' : 'border-line-strong bg-white text-ink-soft hover:border-brand-200',
          )}
        >
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded accent-brand-600"
            checked={form.dataCollectionConsentGranted}
            onChange={(e) => setForm({ ...form, dataCollectionConsentGranted: e.target.checked })}
          />
          <span>
            I explicitly consent to the collection and processing of my health information and clinical attachments by {clinicName} for
            healthcare consultation and medical record keeping.
          </span>
        </label>
      </section>

      <div className="sticky bottom-0 -mx-4 border-t border-line bg-white/90 px-4 py-3 backdrop-blur-xl sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <button type="submit" className="btn-primary btn-lg w-full" disabled={saving}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
          {saving ? 'Submitting…' : 'Submit check-in'}
        </button>
        <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-subtle">
          <Lock className="h-3 w-3" aria-hidden />
          Sent securely to {clinicName} only
        </p>
      </div>
    </form>
  )
}
