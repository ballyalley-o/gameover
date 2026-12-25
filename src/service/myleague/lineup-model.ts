import { z } from 'zod'

export const lineupPositions    = ['PG', 'SG', 'SF', 'PF', 'C'] as const
export const leagueLineupSchema = z.array(z.object({
  playerId: z.string().uuid(),
  position: z.enum(['PG', 'SG', 'SF', 'PF', 'C', 'BENCH']),
  minutes : z.number().int().min(0).max(48),
}).strict()).min(5).max(15)
export type LeagueLineupSlot = z.infer<typeof leagueLineupSchema>[number]
export interface LineupPlayer { id: string; positions: string[] | null; overall: number | null; status?: string | null }

export function lineupIssues(slots: LeagueLineupSlot[], roster: LineupPlayer[]): string[] {
  const issues: string[] = []
  if (slots.length !== roster.length || new Set(slots.map(s => s.playerId)).size !== slots.length || slots.some(s => !roster.some(p => p.id === s.playerId))) issues.push('Include each roster player exactly once.')
  if (lineupPositions.some((position, i) => slots[i]?.position !== position) || slots.slice(5).some(s => s.position !== 'BENCH')) issues.push('Choose one starter at each position, followed by your bench.')
  if (slots.slice(0, 5).some(s => s.minutes < 1)) issues.push('Every starter needs at least one minute.')
  if (slots.some(s => !Number.isInteger(s.minutes) || s.minutes < 0 || s.minutes > 48)) issues.push('Minutes must be whole numbers between 0 and 48.')
  if (slots.reduce((sum, s) => sum + s.minutes, 0) !== 240) issues.push('Allocate exactly 240 team minutes.')
  if (slots.some(s => roster.find(p => p.id === s.playerId)?.status === 'Inactive' && (s.position !== 'BENCH' || s.minutes !== 0))) issues.push('Inactive players must stay on the bench with zero minutes.')
  return issues
}

/** Solve all five assignments together so a versatile guard does not displace the only viable centre. */
export function autoLeagueLineup(roster: LineupPlayer[]): LeagueLineupSlot[] {
  const active = roster.filter(p => p.status !== 'Inactive').sort((a, b) => (b.overall ?? 50) - (a.overall ?? 50) || a.id.localeCompare(b.id))
  if (active.length < 5) throw new Error('At least five active roster players are needed to set a lineup.')
  type State = { score: number; ids: string[] }
  let states = new Map<number, State>([[0, { score: 0, ids: [] }]])
  for (const player of active) {
    const next = new Map(states)
    for (const [mask, state] of states) for (let i = 0; i < 5; i++) {
      if (mask & (1 << i)) continue
      const target = mask | (1 << i)
      const score = state.score + (player.overall ?? 50) + (player.positions?.includes(lineupPositions[i]) ? 12 : 0)
      if (!next.has(target) || score > next.get(target)!.score) {
        const ids = [...state.ids]; ids[i] = player.id
        next.set(target, { score, ids })
      }
    }
    states = next
  }
  const ids            = states.get(31)!.ids
  const bench          = active.filter(p => !ids.includes(p.id))
  const rotation       = bench.slice(0, 5)
  const starterMinutes = rotation.length === 0 ? 48 : rotation.length === 1 ? 40 : rotation.length === 2 ? 36 : 32
  const remaining      = 240 - starterMinutes * 5
  return [
    ...ids.map((playerId, index) => ({ playerId, position: lineupPositions[index], minutes: starterMinutes })),
    ...[...bench, ...roster.filter(p => p.status === 'Inactive').sort((a, b) => a.id.localeCompare(b.id))].map((p, index) => ({ playerId: p.id, position: 'BENCH' as const, minutes: index < rotation.length ? Math.floor(remaining / rotation.length) + (index < remaining % rotation.length ? 1 : 0) : 0 })),
  ]
}
