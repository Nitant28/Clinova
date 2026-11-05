/**
 * Label: unit. SOP report model: parsing untrusted JSON, the sign-off gate, draft grounding against the
 * transcript, merging a re-draft without losing the doctor's entries, and the dropdown search ranking.
 */
import { emptyReport, legacyReport, mergeDraft, missingRequired, parseReport, reportColumns, reportToText } from '@/features/report/sop'
import { groundReportDraft, reportFromIntake, splitIntakeList } from '@/features/report/extraction'
import { rankOptions } from '@/features/report/components/OptionCombobox'

const TRANSCRIPT = [
  'Doctor: Kya problem hai?',
  'Patient: Doctor, mujhe paanch din se khansi hai aur gale mein dard hai.',
  'Doctor: Koi dawai le rahe ho? Patient: Haan, Crocin le raha hoon.',
  'Doctor: Crocin band kar do. Gala laal hai, tonsils bade hain. Yeh acute tonsillitis hai.',
  'Doctor: Amoxicillin 500 mg din mein teen baar, paanch din. Garam paani se gargle karo. Ek hafte baad dikhana.',
].join('\n')

describe('parseReport', () => {
  it('turns untrusted JSON into a safe report and drops junk', () => {
    const r = parseReport({
      chief_complaints: [{ text: '  Cough   5 days ', source: 'transcript', evidence: 'khansi' }, { text: '' }, 'Sore throat', { text: 'cough 5 DAYS' }],
      diagnoses: [{ name: 'Acute tonsillitis', code: 'J0390', status: 'final' }, { name: '' }],
      current_medications: [{ text: 'Crocin', status: 'bogus' }],
      follow_up: { text: 'Review after 1 week', source: 'hacker' },
      no_medication: 'yes',
      draft: { status: 'evil' },
    })
    expect(r.chief_complaints.map((c) => c.text)).toEqual(['Cough 5 days', 'Sore throat'])
    expect(r.diagnoses).toEqual([{ name: 'Acute tonsillitis', code: 'J0390', status: 'final', source: 'doctor', evidence: null }])
    expect(r.current_medications[0].status).toBe('continue')
    expect(r.follow_up).toMatchObject({ text: 'Review after 1 week', source: 'doctor' })
    expect(r.no_medication).toBe(false)
    expect(r.draft.status).toBe('none')
    expect({ ...parseReport(null), draft: null }).toEqual({ ...emptyReport(), draft: null })
  })
})

describe('missingRequired', () => {
  it('lists every required section that is not filled', () => {
    expect(missingRequired(emptyReport())).toEqual(['chief_complaints', 'diagnoses', 'prescriptions', 'follow_up'])
    expect(missingRequired(emptyReport(), 2)).toContain('safety')
  })

  it('passes once complaint, diagnosis, complete prescription (or none) and follow-up are present — never asks for the registration number', () => {
    const r = emptyReport()
    r.chief_complaints = [{ text: 'Cough', source: 'doctor' }]
    r.diagnoses = [{ name: 'Acute pharyngitis', code: 'J029', status: 'provisional', source: 'doctor' }]
    r.follow_up = { text: 'Review after 1 week', source: 'doctor' }
    r.no_medication = true
    expect(missingRequired(r)).toEqual([])
  })
})

describe('groundReportDraft', () => {
  const ai = {
    chief_complaints: [
      { text: 'Cough for 5 days', evidence: 'paanch din se khansi hai' },
      { text: 'Fever', evidence: 'bukhar bhi hai' }, // never said
    ],
    examination: [{ text: 'Tonsils enlarged', evidence: 'tonsils bade hain' }],
    diagnoses: [{ text: 'Acute tonsillitis', evidence: 'Yeh acute tonsillitis hai' }],
    current_medications: [{ text: 'Crocin', status: 'stopped', evidence: 'Crocin band kar do' }],
    prescriptions: [
      { name: 'Amoxicillin', dose: '500 mg', frequency: 'Three times a day', route: 'oral', duration: '5 days', evidence: 'Amoxicillin 500 mg din mein teen baar' },
      { name: 'Azithromycin', dose: '500 mg', frequency: 'OD', evidence: 'Azithromycin lo' }, // invented
    ],
    advice: [{ text: 'Warm water gargles', evidence: 'Garam paani se gargle karo' }],
    follow_up: { text: 'Review after 1 week', evidence: 'Ek hafte baad dikhana' },
  }

  it('keeps only items quoted from the transcript', () => {
    const { report, dropped } = groundReportDraft(ai, TRANSCRIPT)
    expect(report.chief_complaints.map((c) => c.text)).toEqual(['Cough for 5 days'])
    expect(report.diagnoses).toEqual([{ name: 'Acute tonsillitis', code: null, status: 'provisional', source: 'transcript', evidence: 'Yeh acute tonsillitis hai' }])
    expect(report.current_medications).toEqual([{ text: 'Crocin', status: 'stopped', source: 'transcript', evidence: 'Crocin band kar do' }])
    expect(report.prescriptions.map((p) => [p.name, p.dose, p.route, p.catalogue])).toEqual([['Amoxicillin', '500 mg', 'Oral', 'free_text']])
    expect(report.follow_up?.text).toBe('Review after 1 week')
    expect(dropped).toBe(2)
  })

  it('adds check-in complaints and medicines the conversation did not cover', () => {
    const { report } = groundReportDraft(ai, TRANSCRIPT, { complaints: ['Cough', 'Ear pain'], medications: ['Crocin', 'Cetirizine'] })
    expect(report.chief_complaints.map((c) => [c.text, c.source])).toEqual([
      ['Cough for 5 days', 'transcript'],
      ['Ear pain', 'intake'],
    ])
    expect(report.current_medications.map((m) => m.text)).toEqual(['Crocin', 'Cetirizine'])
  })

  it('survives garbage model output', () => {
    expect(groundReportDraft('nonsense', TRANSCRIPT).report).toMatchObject({ chief_complaints: [], prescriptions: [], follow_up: null })
    expect(groundReportDraft({ chief_complaints: 'x', prescriptions: [null, 5] }, TRANSCRIPT).dropped).toBe(0)
  })
})

describe('mergeDraft', () => {
  it('drops check-in items the conversation already covers, but never the doctor’s own', () => {
    const current = emptyReport()
    current.chief_complaints = [
      { text: 'Ear pain', source: 'intake' },
      { text: 'Fever', source: 'intake' },
      { text: 'Snoring', source: 'intake' },
      { text: 'Fever', source: 'doctor' },
    ]
    current.current_medications = [{ text: 'Crocin', status: 'continue', source: 'intake' }]
    const draft = groundReportDraft(
      {
        chief_complaints: [
          { text: 'Left ear pain for 5 days', evidence: 'paanch din se' },
          { text: 'Mild fever', evidence: 'gale mein dard' },
        ],
        current_medications: [{ text: 'Crocin', status: 'stopped', evidence: 'Crocin band kar do' }],
      },
      TRANSCRIPT,
    ).report
    const merged = mergeDraft(current, draft)
    expect(merged.chief_complaints.map((c) => [c.text, c.source])).toEqual([
      ['Left ear pain for 5 days', 'transcript'],
      ['Mild fever', 'transcript'],
      ['Snoring', 'intake'],
      ['Fever', 'doctor'],
    ])
    expect(merged.current_medications).toEqual([expect.objectContaining({ text: 'Crocin', status: 'stopped', source: 'transcript' })])
  })

  it('replaces earlier conversation items but keeps what the doctor and patient entered', () => {
    const current = emptyReport()
    current.chief_complaints = [
      { text: 'Old AI complaint', source: 'transcript' },
      { text: 'Ear pain', source: 'intake' },
      { text: 'Snoring', source: 'doctor' },
    ]
    current.diagnoses = [{ name: 'Deviated septum', code: 'J342', status: 'final', source: 'doctor' }]
    current.follow_up = { text: 'Review after 2 weeks', source: 'doctor' }
    const draft = groundReportDraft(
      { chief_complaints: [{ text: 'Cough for 5 days', evidence: 'paanch din se khansi' }], diagnoses: [{ text: 'Acute tonsillitis', evidence: 'acute tonsillitis' }], follow_up: { text: 'Review after 1 week', evidence: 'Ek hafte baad' } },
      TRANSCRIPT,
    ).report
    const merged = mergeDraft(current, draft)
    expect(merged.chief_complaints.map((c) => c.text)).toEqual(['Cough for 5 days', 'Ear pain', 'Snoring'])
    expect(merged.diagnoses.map((d) => d.name)).toEqual(['Deviated septum', 'Acute tonsillitis'])
    expect(merged.follow_up?.text).toBe('Review after 2 weeks')
  })
})

describe('report text and columns', () => {
  it('prints only filled optional sections and highlights changed or stopped medicines', () => {
    const r = emptyReport()
    r.chief_complaints = [{ text: 'Cough', source: 'doctor' }]
    r.diagnoses = [{ name: 'Acute pharyngitis', code: 'J029', status: 'provisional', source: 'doctor' }]
    r.current_medications = [{ text: 'Crocin', status: 'stopped', source: 'intake' }, { text: 'Metformin', status: 'continue', source: 'intake' }]
    r.no_medication = true
    r.follow_up = { text: 'Only if symptoms persist (SOS)', source: 'doctor' }
    const text = reportToText(r, { patientName: 'Tanmay', clinicName: 'Kapoor ENT', doctorName: 'Dr. Meera Kapoor', registrationNumber: 'MMC 1', date: '27 Oct 2026' })
    expect(text).not.toContain('PAST HISTORY')
    expect(text).not.toContain('INVESTIGATIONS')
    expect(text).toContain('- Crocin — STOPPED')
    expect(text).toContain('- Acute pharyngitis (ICD-10 J02.9) — provisional')
    expect(text).toContain('Consultant: Dr. Meera Kapoor')
    expect(reportColumns(r)).toMatchObject({ chief_complaint: 'Cough', diagnosis_status: 'working', diagnosis_source: 'icd10cm_2022', current_medications: '[]' })
  })

  it('builds a report for consultations signed before the SOP format', () => {
    const r = legacyReport({ chief_complaint: 'Ear pain', diagnosis_name: 'Otitis externa', diagnosis_code: 'H6090', diagnosis_status: 'confirmed', current_medications: null })
    expect(r.diagnoses[0]).toMatchObject({ name: 'Otitis externa', status: 'final' })
    expect(r.no_medication).toBe(true)
  })
})

describe('check-in seeding', () => {
  it('splits the "I am suffering from" answer into complaints', () => {
    expect(splitIntakeList('Cough; Fever, cough\nEar pain')).toEqual(['Cough', 'Fever', 'cough', 'Ear pain'])
    const r = reportFromIntake({ complaint: 'Cough; Sore throat', medications: 'Crocin' })
    expect(r.chief_complaints.map((c) => [c.text, c.source])).toEqual([
      ['Cough', 'intake'],
      ['Sore throat', 'intake'],
    ])
    expect(r.current_medications[0]).toMatchObject({ text: 'Crocin', status: 'continue', source: 'intake' })
  })
})

describe('rankOptions', () => {
  it('ranks prefix matches first, then word starts, then substrings', () => {
    const opts = ['Review after 1 week', 'Pure tone audiometry', 'CT scan PNS', 'Impedance audiometry (tympanometry)']
    expect(rankOptions(opts, 'aud')).toEqual(['Pure tone audiometry', 'Impedance audiometry (tympanometry)'])
    expect(rankOptions(opts, 'ct')).toEqual(['CT scan PNS'])
    expect(rankOptions(opts, '', ['CT scan PNS'])).not.toContain('CT scan PNS')
  })
})
