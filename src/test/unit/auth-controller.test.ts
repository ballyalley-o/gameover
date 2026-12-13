/// <reference types="jest" />
import jwt from 'jsonwebtoken'

jest.mock('gameover', () => ({ GLOBAL: {
  JWT_SECRET: 'unit-secret', JWT_EXP: 86400, HASH: { SALT_ROUNDS: 4 }, COOKIE: { NAME: 'session' }, STAGE: 'test'
}, db: { select: jest.fn(), insert: jest.fn(), update: jest.fn() } }))
jest.mock('controller', () => ({ Service: jest.requireActual('../../controller/service.controller').Service }))
import { db } from 'gameover'
import { AuthController } from '../../controller/auth/auth.controller'
import bcrypt from 'bcryptjs'
const response = () => {
  const res: any = {}
  for (const method of ['status', 'cookie', 'clearCookie', 'send']) res[method] = jest.fn().mockReturnValue(res)
  return res
}
beforeEach(() => { jest.resetAllMocks() })
it('signup persists a regular user, hashes the password and signs an identified one-day token', async () => {
  (db.select as jest.Mock).mockReturnValue({ from: () => ({ where: async () => [] }) })
  const values = jest.fn().mockImplementation((input: any) => ({ returning: async () => [{ ...input, id: 'new-user' }] }))
  ;(db.insert as jest.Mock).mockReturnValue({ values })
  const res = response()
  await AuthController.signUp({ body: { firstname: 'Bally', email: 'test@example.com', password: 'StrongPass1!' } } as any, res, jest.fn())
  expect(res.status).toHaveBeenCalledWith(201)
  const stored = values.mock.calls[0][0]
  expect(stored.role).toBe('user')
  expect(await bcrypt.compare('StrongPass1!', stored.password)).toBe(true)
  const body = res.send.mock.calls[0][0]
  const decoded = jwt.verify(body.key, 'unit-secret') as jwt.JwtPayload
  expect(decoded.id).toBe('new-user')
  expect(decoded.exp! - decoded.iat!).toBe(86400)
  expect(body.data.password).toBeUndefined()
  expect(res.cookie.mock.calls[0][0]).toBe('session')
  expect(res.cookie.mock.calls[0][2]).toMatchObject({ maxAge: 86400000, httpOnly: true, sameSite: 'lax', path: '/' })
})
it('rejects role injection before accessing persistence', async () => {
  const res = response()
  await AuthController.signUp({ body: { firstname: 'Bally', email: 'test@example.com', password: 'StrongPass1!', role: 'admin' } } as any, res, jest.fn())
  expect(res.status).toHaveBeenCalledWith(400)
  expect(db.select).not.toHaveBeenCalled()
  expect(db.insert).not.toHaveBeenCalled()
})
it('does not expose a stored password hash in account responses', async () => {
  (db.select as jest.Mock).mockReturnValue({ from: () => ({ where: async () => [{ id: 'actor', password: 'hash', email: 'test@example.com' }] }) })
  const res = response()
  await AuthController.myAccount({ user: { id: 'actor' } } as any, res, jest.fn())
  expect(res.send.mock.calls[0][0].data).toEqual({ id: 'actor', email: 'test@example.com' })
})
it('rejects account privilege updates before any database update', async () => {
  const res = response()
  await AuthController.updateAccount({ user: { id: 'actor' }, body: { role: 'admin' } } as any, res, jest.fn())
  expect(res.status).toHaveBeenCalledWith(400)
  expect(db.update).not.toHaveBeenCalled()
})
it('clears the configured cookie with matching security/path options', async () => {
  const res = response()
  await AuthController.signOut({} as any, res, jest.fn())
  expect(res.clearCookie).toHaveBeenCalledWith('session', { httpOnly: true, secure: false, sameSite: 'lax', path: '/' })
})
