/**
 * Label: mocked integration (authorization boundary)
 * These tests call media route handlers with mocked clinic context.
 * They are NOT live Supabase Storage/RLS proofs. Live RLS: BLOCKED (no isolated test project used).
 */
import { GET as getMedia } from '@/app/api/media/[id]/route'
import { POST as postDoctorMedia } from '@/app/api/patients/[id]/media/route'
import { POST as postPatientMedia } from '@/app/api/patient/media/route'

const clinicA = { userId: 'doc-a', clinicId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', role: 'doctor' }
const clinicB = { userId: 'doc-b', clinicId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', role: 'doctor' }

jest.mock('@/lib/security/auth', () => ({
  getAuthorizedClinicContext: jest.fn(),
  verifyPatientAccess: jest.fn(async (clinicId: string, patientId: string) => {
    if (patientId === 'patient-b' && clinicId !== clinicB.clinicId) {
      throw new Error('Forbidden: Patient not found in this clinic')
    }
    if (patientId === 'patient-a' && clinicId !== clinicA.clinicId) {
      throw new Error('Forbidden: Patient not found in this clinic')
    }
    return { id: patientId, clinic_id: clinicId }
  }),
}))

jest.mock('@/lib/media/pipeline', () => ({
  loadAuthorizedMediaRow: jest.fn(async (clinicId: string, mediaId: string) => {
    if (mediaId === 'media-a' && clinicId === clinicA.clinicId) {
      return { id: 'media-a', clinic_id: clinicA.clinicId, storage_path: `${clinicA.clinicId}/p/file.jpg` }
    }
    return null
  }),
  ingestDoctorMedia: jest.fn(async () => [{ id: 'new', fileName: 'x.jpg', mimeType: 'image/jpeg', source: 'doctor' }]),
  stagePatientMedia: jest.fn(async (token: string) => {
    if (token !== 'valid-token') {
      const err: any = new Error('Invalid, expired, or revoked intake link')
      err.status = 403
      throw err
    }
    return [{ id: 'stg', fileName: 'x.jpg', mimeType: 'image/jpeg' }]
  }),
  defaultMediaPipeline: jest.fn(() => ({
    store: { signedUrl: async () => 'https://signed.example/a' },
  })),
  MediaValidationError: class extends Error {
    status = 400
  },
}))

const { getAuthorizedClinicContext } = jest.requireMock('@/lib/security/auth')

describe('clinical media authorization (mocked route boundary)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('11. doctor from another clinic is denied media GET', async () => {
    getAuthorizedClinicContext.mockResolvedValue(clinicB)
    const res = await getMedia(new Request('http://localhost/api/media/media-a'), { params: { id: 'media-a' } })
    expect(res.status).toBe(404)
  })

  it('12. Super Admin is denied clinical media', async () => {
    getAuthorizedClinicContext.mockRejectedValue(
      new Error('Forbidden: Platform administrators are not permitted to access patient clinical data'),
    )
    const res = await getMedia(new Request('http://localhost/api/media/media-a'), { params: { id: 'media-a' } })
    expect(res.status).toBe(403)
  })

  it('13. unauthenticated requests cannot retrieve private media', async () => {
    getAuthorizedClinicContext.mockRejectedValue(new Error('Unauthorized: Authentication required'))
    const res = await getMedia(new Request('http://localhost/api/media/media-a'), { params: { id: 'media-a' } })
    expect(res.status).toBe(403)
  })

  it('authorized clinic doctor can obtain a short-lived URL', async () => {
    getAuthorizedClinicContext.mockResolvedValue(clinicA)
    const res = await getMedia(new Request('http://localhost/api/media/media-a'), { params: { id: 'media-a' } })
    expect(res.status).toBe(302)
  })

  it('cross-clinic doctor upload is denied', async () => {
    getAuthorizedClinicContext.mockResolvedValue(clinicA)
    const form = new FormData()
    form.append('files', new File([Buffer.from('x')], 'x.jpg', { type: 'image/jpeg' }))
    const res = await postDoctorMedia(
      new Request('http://localhost/api/patients/patient-b/media', { method: 'POST', body: form }),
      { params: { id: 'patient-b' } },
    )
    expect(res.status).toBe(403)
  })

  it('7. invalid intake token is rejected on patient upload', async () => {
    const form = new FormData()
    form.set('token', 'nope')
    form.append('files', new File([Buffer.from('x')], 'x.jpg', { type: 'image/jpeg' }))
    const res = await postPatientMedia(new Request('http://localhost/api/patient/media', { method: 'POST', body: form }))
    expect(res.status).toBe(403)
  })

  it('client-supplied clinic/patient ids are rejected on patient upload', async () => {
    const form = new FormData()
    form.set('token', 'valid-token')
    form.set('patientId', 'forged')
    form.append('files', new File([Buffer.from('x')], 'x.jpg', { type: 'image/jpeg' }))
    const res = await postPatientMedia(new Request('http://localhost/api/patient/media', { method: 'POST', body: form }))
    expect(res.status).toBe(400)
  })
})
