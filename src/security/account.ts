import { z } from 'zod'

const profile = z.object({
  firstname: z.string().trim().min(1).max(255),
  lastname : z.string().trim().max(255).nullable().optional(),
  username : z.string().trim().min(1).max(255).nullable().optional(),
  email    : z.string().trim().email().max(255),
})
const  password                 = z.string().min(8).max(72).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)
export const registrationInput  = profile.extend({ password }).strict()
export const accountUpdateInput = profile.partial().strict().refine(value => Object.keys(value).length > 0, 'No editable fields supplied')
export const adminUpdateInput   = profile.partial().extend({ role: z.enum(['user', 'admin']).optional() }).strict().refine(value => Object.keys(value).length > 0, 'No editable fields supplied')

export const publicUser = <T extends { password?: unknown }>(user: T) => {
  const { password: _password, ...safe } = user
  return safe
}
