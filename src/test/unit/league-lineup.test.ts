import { autoLeagueLineup, leagueLineupSchema, lineupIssues } from '../../service/myleague/lineup-model'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const roster = (count: number) => Array.from({ length: count }, (_, i) => ({ id: id(i + 1), positions: [['PG','SG','SF','PF','C'][i % 5]], overall: 90 - i, status: 'Active' }))
describe('league starting five and rotation', () => {
  it.each([5,6,7,8,10,12,15])('allocates exactly 240 minutes with no duplicates for %i players', count => {
    const players = roster(count)
    const slots = autoLeagueLineup(players)
    expect(leagueLineupSchema.parse(slots)).toEqual(slots)
    expect(lineupIssues(slots, players)).toEqual([])
    expect(slots.reduce((sum, p) => sum + p.minutes, 0)).toBe(240)
    expect(new Set(slots.map(p => p.playerId)).size).toBe(count)
    expect(autoLeagueLineup([...players].reverse())).toEqual(slots)
  })
  it('solves assignments globally instead of spending the versatile player on the first slot', () => {
    const players = roster(5)
    players[0].positions = ['PG', 'C']
    players[4].positions = ['PG']
    const slots = autoLeagueLineup(players)
    expect(slots[0].playerId).toBe(players[4].id)
    expect(slots[4].playerId).toBe(players[0].id)
  })
  it('uses rating as well as position fit and never plays inactive players', () => {
    const players = roster(8)
    players[0].status = 'Inactive'
    const slots = autoLeagueLineup(players)
    expect(slots.find(p => p.playerId === players[0].id)).toMatchObject({ position: 'BENCH', minutes: 0 })
    expect(lineupIssues(slots, players)).toEqual([])
    expect(() => autoLeagueLineup(players.slice(0,5))).toThrow('five active')
  })
  it('rejects duplicates, foreign players, invalid positions, inactive starts and minute totals', () => {
    const players = roster(8)
    const slots = autoLeagueLineup(players)
    for (const mutate of [
      (s: typeof slots) => { s[1].playerId = s[0].playerId },
      (s: typeof slots) => { s[0].playerId = id(99) },
      (s: typeof slots) => { s[0].minutes++ },
      (s: typeof slots) => { s[0].minutes = 49 },
      (s: typeof slots) => { s[0].position = 'C' },
    ]) { const changed = structuredClone(slots); mutate(changed); expect(lineupIssues(changed, players).length).toBeGreaterThan(0) }
    players.find(p => p.id === slots[0].playerId)!.status = 'Inactive'
    expect(lineupIssues(slots, players).join(' ')).toContain('Inactive')
    expect(leagueLineupSchema.safeParse([{ ...slots[0], minutes: 1.5 }, ...slots.slice(1)]).success).toBe(false)
    expect(leagueLineupSchema.safeParse([{ ...slots[0], injected: true }, ...slots.slice(1)]).success).toBe(false)
  })
})
