'use client'

import { useMemo, useState } from 'react'
import SopReportEditor from '@/features/report/components/SopReportEditor'
import { emptyReport, missingRequired, type SopReport } from '@/features/report/sop'
import { REFERENCE_VERSION, checkMedicationSafety, drugsForCheck, patientFacts, unresolvedHighAlerts } from '@/features/medications/safety/engine'
import type { SafetyResult } from '@/features/medications/safety/server'
import type { PrescriptionItem } from '@/features/medications/prescription'

const item = (id: string, name: string, composition: string, route: string, dose = '1 tablet', frequency = 'Twice daily'): PrescriptionItem => ({
  id, name, composition, manufacturer: null, catalogue: 'indian_medicines_csv', dose, route, frequency, duration: '5 days', instructions: '', dose_source: 'clinician',
})

function initial(): SopReport {
  const r = emptyReport()
  r.chief_complaints = [{ text: 'Left ear discharge for 2 weeks', source: 'transcript', evidence: null }]
  r.past_history = [{ text: 'Hypertension', source: 'intake', evidence: null }]
  r.examination = [{ text: 'Ear: central perforation', source: 'doctor', evidence: null }]
  r.diagnoses = [{ name: 'Chronic suppurative otitis media, left', code: 'H6632', status: 'final', source: 'doctor', evidence: null }]
  r.current_medications = [{ text: 'Warfarin 5 mg', status: 'continue', source: 'intake', evidence: null }]
  r.prescriptions = [
    item('rx-aug', 'Augmentin 625 Duo Tablet', 'Amoxycillin (500mg) + Clavulanic Acid (125mg)', 'Oral'),
    item('rx-zer', 'Zerodol P Tablet', 'Aceclofenac (100mg) + Paracetamol (325mg)', 'Oral'),
    item('rx-dolo', 'Dolo 650 Tablet', 'Paracetamol (650mg)', 'Oral'),
    item('rx-gent', 'Genticyn Eye/Ear Drops', 'Gentamicin (0.3% w/v)', 'Ear drops', '3 drops', 'Three times daily'),
  ]
  r.follow_up = { text: 'Review after 1 week', source: 'doctor', evidence: null }
  return r
}

/** Dev preview: the real engine on a deliberately risky pad, as the doctor would see it. */
export function MedicationSafetyPreview() {
  const [report, setReport] = useState(initial)
  const result = useMemo<SafetyResult>(() => {
    const drugs = drugsForCheck(report.prescriptions, report.current_medications)
    const alerts = checkMedicationSafety(drugs, patientFacts({ age: 58, known_allergies: 'Penicillin (rash)' }, report))
    return { version: REFERENCE_VERSION, alerts, drugs, labels: 'disabled' }
  }, [report])
  const unresolved = unresolvedHighAlerts(result.alerts, report.safety_overrides).length
  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <SopReportEditor
        report={report}
        onChange={setReport}
        patientId="p-1"
        missing={missingRequired(report, 'MMC 2014/05/1234', unresolved)}
        admin={{
          patientName: 'Asha Verma',
          ageLabel: '58 y',
          gender: 'female',
          patientId: '#101',
          phone: '+91 98200 11223',
          allergies: 'Penicillin (rash)',
          encounterLabel: '5 Nov 2026, 11:20 am',
          department: 'Sunrise ENT Clinic · OPD',
          consultant: 'Dr. Meera Kapoor',
        }}
        safety={{ result, checking: false, error: null, unresolved }}
      />
    </div>
  )
}
