import { resolveClinicMembership } from '@/lib/security/clinic-membership'

const a = { clinic_id: '11111111-1111-4111-8111-111111111111', role: 'doctor', clinics: { id: '11111111-1111-4111-8111-111111111111', status: 'active' } }
const b = { clinic_id: '22222222-2222-4222-8222-222222222222', role: 'admin', clinics: { id: '22222222-2222-4222-8222-222222222222', status: 'active' } }
const suspended = { clinic_id: '33333333-3333-4333-8333-333333333333', role: 'doctor', clinics: { id: '33333333-3333-4333-8333-333333333333', status: 'suspended' } }

describe('resolveClinicMembership', () => {
  it('uses the only active membership when no clinic is requested', () => {
    expect(resolveClinicMembership([a])).toEqual({
      clinicId: a.clinic_id,
      role: 'doctor',
      requiresExplicitSelection: false,
    })
  })

  it('does not silently pick a clinic when the doctor has multiple memberships', () => {
    expect(() => resolveClinicMembership([a, b])).toThrow(/Clinic selection required/)
  })

  it('honors an explicit membership and rejects a clinic the user does not belong to', () => {
    expect(resolveClinicMembership([a, b], b.clinic_id)).toEqual({
      clinicId: b.clinic_id,
      role: 'admin',
      requiresExplicitSelection: true,
    })
    expect(() => resolveClinicMembership([a], b.clinic_id)).toThrow(/Not a member of the requested clinic/)
  })

  it('ignores suspended clinics', () => {
    expect(() => resolveClinicMembership([suspended])).toThrow(/No clinic membership/)
    expect(resolveClinicMembership([a, suspended]).clinicId).toBe(a.clinic_id)
  })
})
