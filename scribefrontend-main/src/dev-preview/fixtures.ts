/** Fictional data for the design preview only. No real patients or clinics. */

const now = new Date()
export const NOW_ISO = now.toISOString()

export function minutesAgo(m: number) {
  return new Date(now.getTime() - m * 60_000).toISOString()
}

export function daysAgo(d: number) {
  return new Date(now.getTime() - d * 86_400_000).toISOString()
}

export const PATIENTS = [
  { id: 'p-1', name: 'Asha Verma', dob: '1988-02-14', gender: 'female', phone: '+91 98200 11223', complaint: 'Left ear pain for three days with discharge since last night', token: 'A-101' },
  { id: 'p-2', name: 'Rohan Mehta', dob: '1979-07-03', gender: 'male', phone: '+91 98450 22110', complaint: 'Blocked nose and frontal headache for two weeks', token: 'A-102' },
  { id: 'p-3', name: 'Fatima Sheikh', dob: '2016-11-20', gender: 'female', phone: null, complaint: 'Sore throat and pain while swallowing', token: 'A-103' },
  { id: 'p-4', name: 'Vikram Singh', dob: '1965-01-30', gender: 'male', phone: '+91 99000 33445', complaint: 'Hoarse voice for three weeks', token: 'A-104' },
  { id: 'p-5', name: 'Neha Iyer', dob: '1994-09-09', gender: 'female', phone: '+91 97300 55667', complaint: 'Ringing in both ears, reduced hearing', token: 'A-105' },
] as const

export const DIAGNOSES = [
  { name: 'Acute otitis media', code: 'H6690' },
  { name: 'Chronic sinusitis, unspecified', code: 'J329' },
  { name: 'Acute pharyngitis, unspecified', code: 'J029' },
  { name: 'Acute laryngitis', code: 'J040' },
  { name: 'Unspecified sensorineural hearing loss', code: 'H905' },
]
