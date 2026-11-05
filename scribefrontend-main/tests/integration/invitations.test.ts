/**
 * Label: mocked integration. Invitation acceptance, resend, revoke and the removed admin
 * password backdoor. Supabase Auth admin calls are mocked; DB is in-memory.
 */
import crypto from 'crypto'
import { FakeDb } from '../helpers/fake-supabase'

const db = new FakeDb()
const createUser = jest.fn()
const updateUserById = jest.fn()
const deleteUser = jest.fn(async () => ({}))
const signInWithPassword = jest.fn()
const resetPasswordForEmail = jest.fn(async () => ({ error: null }))

jest.mock('@/lib/db/supabase/service', () => ({
  createServiceClient: () => ({
    from: (name: string) => db.from(name),
    auth: { admin: { createUser, updateUserById, deleteUser } },
  }),
}))
jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: { signInWithPassword, signOut: async () => ({}), resetPasswordForEmail } }),
}))
jest.mock('@/lib/security/auth', () => ({
  requireSuperAdmin: jest.fn(async () => ({ userId: 'admin-1', email: 'admin@x', platformRole: 'super_admin' })),
}))

import { POST as accept } from '@/app/api/invite/accept/route'
import { POST as resend } from '@/app/api/admin/invitations/resend/route'
import { POST as revoke } from '@/app/api/admin/invitations/revoke/route'
import { POST as resetPassword } from '@/app/api/admin/doctors/reset-password/route'
import { PATCH as setRegistration } from '@/app/api/admin/doctors/registration/route'

const TOKEN = 'a'.repeat(64)
const HASH = crypto.createHash('sha256').update(TOKEN).digest('hex')

function post(fn: (r: Request) => Promise<Response>, body: unknown) {
  return fn(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }))
}

beforeEach(() => {
  jest.clearAllMocks()
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon'
  db.tables = {
    invitations: [
      {
        id: 'inv-1',
        token_hash: HASH,
        email: 'doc@clinic.test',
        role: 'doctor',
        status: 'pending',
        clinic_id: 'clinic-a',
        expires_at: new Date(Date.now() + 86400000).toISOString(),
        clinics: { status: 'active', name: 'A' },
      },
    ],
    profiles: [],
    clinic_members: [],
    audit_logs: [],
  }
})

describe('invitation acceptance', () => {
  it('creates a new account, membership and consumes the token', async () => {
    createUser.mockResolvedValueOnce({ data: { user: { id: 'u-new' } }, error: null })
    const res = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New', registrationNumber: 'MMC 2014/05/1234' })
    expect(res.status).toBe(200)
    expect(db.table('clinic_members')).toEqual([expect.objectContaining({ clinic_id: 'clinic-a', user_id: 'u-new', role: 'doctor' })])
    expect(db.table('invitations')[0]).toMatchObject({ status: 'accepted', accepted_by: 'u-new' })
    // The registration number is captured once, at sign-up, for every report the doctor signs.
    expect(db.table('profiles')[0]).toMatchObject({ id: 'u-new', registration_number: 'MMC 2014/05/1234' })
  })

  it('requires a valid registration number for a new doctor account', async () => {
    const missing = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New' })
    expect(missing.status).toBe(400)
    expect((await missing.json()).code).toBe('registration_required')
    const invalid = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New', registrationNumber: '<script>' })
    expect((await invalid.json()).code).toBe('invalid_registration')
    expect(createUser).not.toHaveBeenCalled()
    expect(db.table('invitations')[0].status).toBe('pending')
  })

  it('does not ask staff who are not doctors for a registration number', async () => {
    db.table('invitations')[0].role = 'reception'
    createUser.mockResolvedValueOnce({ data: { user: { id: 'u-rec' } }, error: null })
    expect((await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Front Desk' })).status).toBe(200)
  })

  it('still creates the account if the database predates the registration-number column', async () => {
    db.onInsert = (table, row) => (table === 'profiles' && 'registration_number' in row ? { code: 'PGRST204', message: 'column missing' } : null)
    try {
      createUser.mockResolvedValueOnce({ data: { user: { id: 'u-new' } }, error: null })
      const res = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New', registrationNumber: 'MMC 1' })
      expect(res.status).toBe(200)
      expect(db.table('profiles')[0]).toMatchObject({ id: 'u-new', full_name: 'Dr New' })
    } finally {
      db.onInsert = undefined
    }
  })

  it('never changes the password of an existing account (takeover regression)', async () => {
    db.tables.profiles = [{ id: 'u-existing', email: 'doc@clinic.test', platform_role: 'none', account_status: 'active' }]
    signInWithPassword.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Invalid login' } })
    const res = await post(accept, { token: TOKEN, password: 'attacker-chosen', fullName: 'x' })
    expect(res.status).toBe(401)
    expect((await res.json()).code).toBe('existing_account_password')
    expect(updateUserById).not.toHaveBeenCalled()
    expect(createUser).not.toHaveBeenCalled()
    expect(db.table('invitations')[0].status).toBe('pending')
    expect(db.table('clinic_members')).toHaveLength(0)
  })

  it('adds an existing account to the clinic only after verifying its current password', async () => {
    db.tables.profiles = [{ id: 'u-existing', email: 'doc@clinic.test', platform_role: 'none', account_status: 'active', role: 'doctor' }]
    signInWithPassword.mockResolvedValueOnce({ data: { user: { id: 'u-existing' } }, error: null })
    const res = await post(accept, { token: TOKEN, password: 'their-real-password' })
    expect(res.status).toBe(200)
    expect(updateUserById).not.toHaveBeenCalled()
    expect(db.table('clinic_members')[0]).toMatchObject({ user_id: 'u-existing' })
    expect(db.table('profiles')[0]).toMatchObject({ platform_role: 'none', role: 'doctor' })
  })

  it('refuses to put a platform administrator into a clinic', async () => {
    db.tables.profiles = [{ id: 'u-admin', email: 'doc@clinic.test', platform_role: 'super_admin', account_status: 'active' }]
    const res = await post(accept, { token: TOKEN, password: 'whatever-123' })
    expect(res.status).toBe(409)
    expect(signInWithPassword).not.toHaveBeenCalled()
  })

  it.each([
    ['accepted', 409],
    ['cancelled', 410],
  ])('rejects a %s invitation', async (status, code) => {
    db.table('invitations')[0].status = status
    const res = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'x' })
    expect(res.status).toBe(code)
  })

  it('rejects and marks an expired invitation', async () => {
    db.table('invitations')[0].expires_at = new Date(Date.now() - 1000).toISOString()
    const res = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'x' })
    expect(res.status).toBe(410)
    expect(db.table('invitations')[0].status).toBe('expired')
  })

  it('cannot be used twice', async () => {
    createUser.mockResolvedValueOnce({ data: { user: { id: 'u-new' } }, error: null })
    expect((await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New', registrationNumber: 'MMC 2014/05/1234' })).status).toBe(200)
    const second = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New', registrationNumber: 'MMC 2014/05/1234' })
    expect(second.status).toBe(409)
  })

  it('rolls back the claim and the new account if membership fails', async () => {
    createUser.mockResolvedValueOnce({ data: { user: { id: 'u-new' } }, error: null })
    db.onInsert = (table) => (table === 'clinic_members' ? { code: '42501', message: 'denied' } : null)
    const res = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'Dr New', registrationNumber: 'MMC 2014/05/1234' })
    db.onInsert = undefined
    expect(res.status).toBe(500)
    expect(db.table('invitations')[0].status).toBe('pending')
    expect(deleteUser).toHaveBeenCalledWith('u-new')
  })

  it('rejects an unknown token', async () => {
    const res = await post(accept, { token: 'b'.repeat(64), password: 'correct-horse-1', fullName: 'x' })
    expect(res.status).toBe(404)
  })
})

describe('invitation administration', () => {
  it('resend rotates the token so the previous link stops working', async () => {
    const res = await post(resend, { invitationId: 'inv-1' })
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.token).not.toBe(TOKEN)
    expect(db.table('invitations')[0].token_hash).not.toBe(HASH)
    expect(JSON.stringify(body)).not.toContain('token_hash')
  })

  it('resend refuses accepted or revoked invitations', async () => {
    db.table('invitations')[0].status = 'accepted'
    expect((await post(resend, { invitationId: 'inv-1' })).status).toBe(409)
    db.table('invitations')[0].status = 'cancelled'
    expect((await post(resend, { invitationId: 'inv-1' })).status).toBe(409)
  })

  it('revoke makes the link unusable', async () => {
    expect((await post(revoke, { invitationId: 'inv-1' })).status).toBe(200)
    expect(db.table('invitations')[0].status).toBe('cancelled')
    const res = await post(accept, { token: TOKEN, password: 'correct-horse-1', fullName: 'x' })
    expect(res.status).toBe(410)
  })
})

describe('admin password reset', () => {
  it('refuses to let a platform admin set a doctor password', async () => {
    const res = await post(resetPassword, { email: 'doc@clinic.test', password: 'admin-knows-this' })
    expect(res.status).toBe(410)
    expect(updateUserById).not.toHaveBeenCalled()
  })

  it('sends a self-service reset email instead', async () => {
    db.tables.profiles = [{ id: 'u-doc', email: 'doc@clinic.test', platform_role: 'none' }]
    const res = await post(resetPassword, { email: 'doc@clinic.test' })
    expect(res.status).toBe(200)
    expect(resetPasswordForEmail).toHaveBeenCalledWith('doc@clinic.test', expect.objectContaining({ redirectTo: expect.stringContaining('/reset-password') }))
  })
})

describe('registration number afterwards (administrator only)', () => {
  const id = '11111111-1111-4111-8111-111111111111'
  const patch = (body: unknown) => setRegistration(new Request('http://localhost/api', { method: 'PATCH', body: JSON.stringify(body) }))

  it('lets the administrator correct it, or add it for a doctor onboarded before it was collected', async () => {
    db.tables.profiles = [{ id, email: 'doc@clinic.test', platform_role: 'none', registration_number: null }]
    expect((await patch({ userId: id, registrationNumber: 'x' })).status).toBe(400)
    const res = await patch({ userId: id, registrationNumber: 'MMC 2014/05/1234' })
    expect(res.status).toBe(200)
    expect(db.table('profiles')[0].registration_number).toBe('MMC 2014/05/1234')
    expect((await patch({ userId: '22222222-2222-4222-8222-222222222222', registrationNumber: 'MMC 1' })).status).toBe(404)
  })

  it('explains an outdated database instead of failing silently', async () => {
    db.tables.profiles = [{ id, email: 'doc@clinic.test', platform_role: 'none' }]
    db.onUpdate = () => ({ code: 'PGRST204', message: 'column missing' })
    try {
      const res = await patch({ userId: id, registrationNumber: 'MMC 1' })
      expect(res.status).toBe(503)
      expect((await res.json()).code).toBe('schema_outdated')
    } finally {
      db.onUpdate = undefined
    }
  })
})
