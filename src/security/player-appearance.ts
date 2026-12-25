import { z } from 'zod'

/** Only bounded illustration settings are accepted; never executable markup or arbitrary assets. */
export const playerAppearanceSchema = z.object({
  skin      : z.number().int().min(0).max(5),
  hairColor : z.number().int().min(0).max(4),
  hair      : z.enum(['bald', 'buzz', 'crop', 'curls', 'high-top', 'twists', 'sweep', 'locs']),
  beard     : z.enum(['none', 'stubble', 'goatee', 'full', 'chinstrap']),
  face      : z.number().int().min(0).max(3),
  brows     : z.number().int().min(0).max(2),
  eyes      : z.number().int().min(0).max(2),
  mouth     : z.number().int().min(0).max(2),
  headband  : z.boolean(),
  background: z.number().int().min(0).max(3),
}).strict().partial()
export type PlayerAppearance = z.infer<typeof playerAppearanceSchema>
