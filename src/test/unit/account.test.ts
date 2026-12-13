/// <reference types="jest" />
import { registrationInput, accountUpdateInput, adminUpdateInput, publicUser } from '../../security/account'
import { simulationSeed } from '../../security/simulation'

const valid = { firstname: 'Bally', email: 'test@example.com', password: 'StrongPass1!' }
it('accepts a valid registration and rejects privilege/identity injection', () => {
  expect(registrationInput.parse(valid)).toEqual(valid)
  for (const field of ['role', 'id', 'emailVerified', 'createdAt']) {
    expect(() => registrationInput.parse({ ...valid, [field]: 'admin' })).toThrow()
  }
})
it('rejects weak passwords and invalid profiles', () => {
  expect(() => registrationInput.parse({ ...valid, password: '123456' })).toThrow()
  expect(() => registrationInput.parse({ ...valid, email: 'invalid' })).toThrow()
  expect(() => registrationInput.parse({ ...valid, firstname: ' ' })).toThrow()
})
it('keeps account updates separate from administrative roles and password changes', () => {
  expect(accountUpdateInput.parse({ firstname: 'Updated' })).toEqual({ firstname: 'Updated' })
  for (const input of [{ role: 'admin' }, { id: 'other' }, { password: 'Plaintext1!' }, {}]) {
    expect(() => accountUpdateInput.parse(input)).toThrow()
  }
  expect(adminUpdateInput.parse({ role: 'admin' })).toEqual({ role: 'admin' })
})
it('removes hashes without mutating the stored user', () => {
  const user = { id: '1', email: 'test@example.com', password: 'hash' }
  expect(publicUser(user)).toEqual({ id: '1', email: 'test@example.com' })
  expect(user.password).toBe('hash')
})
it('stores replayable seeds in PostgreSQL integer range including zero', () => {
  expect(simulationSeed(0)).toBe(0)
  expect(simulationSeed(-2147483648)).toBe(-2147483648)
  expect(simulationSeed(2147483647)).toBe(2147483647)
  expect(Number.isInteger(simulationSeed())).toBe(true)
  expect(Math.abs(simulationSeed())).toBeLessThanOrEqual(2147483648)
  for (const seed of [Date.now(), NaN, Infinity, 1.5, -2147483649]) expect(() => simulationSeed(seed)).toThrow()
})
