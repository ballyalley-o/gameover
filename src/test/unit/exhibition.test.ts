import {
  exhibitionSchema,
  exhibitionTeams,
  startExhibition,
} from '../../service/exhibition-model'
import {
  finishPossession,
  simulateRemaining,
} from '../../service/myleague/live-game'

const choices = {
  home: { id: 'CHI-1996', starters: [0, 1, 2, 3, 4] },
  away: { id: 'LAL-1987', starters: [0, 1, 2, 3, 4] },
  minutes: 3,
  shotClock: 18,
  neutral: true,
  playoffs: false,
  heal: false,
  era: '1990s',
} as const
const config = exhibitionSchema.parse(choices)
it('offers two distinct finalists per year, with eight playable identities per team', () => {
  expect(new Set(exhibitionTeams.map((t) => t.id)).size).toBe(40)
  for (const team of exhibitionTeams) {
    expect(new Set(team.roster.map((p) => p.name)).size).toBe(8)
    expect(exhibitionTeams.filter((t) => t.year === team.year)).toHaveLength(2)
  }
})
it('checks team, rotation, injury and clock choices before tip-off', () => {
  for (const invalid of [
    { home: choices.away },
    { minutes: 0 },
    { shotClock: 12 },
    { era: 'bad' },
    { seed: 1 },
    ...[
      [0, 0, 1, 3, 4],
      [0, 1, 2, 3, 6],
      [0, 1, 2, 8, 3],
    ].map((starters) => ({ home: { ...choices.home, starters } })),
  ])
    expect(exhibitionSchema.safeParse({ ...choices, ...invalid }).success).toBe(
      false
    )
})
it.each([3, 6, 9, 12] as const)(
  'plays four %i-minute quarters and respects edited starters and the shot clock',
  (minutes) => {
    const live = startExhibition(
      {
        ...config,
        minutes,
        home: { ...config.home, starters: [6, 1, 2, 3, 4] },
        heal: true,
      },
      753
    )
    expect(live.play.clock).toBe(60 * minutes)
    expect(live.box.home.players[0].playerId).toBe('CHI-1996-6')
    const full = simulateRemaining(structuredClone(live), 753)
    let elapsed = 0
    for (let i = 0; i < 1000; i++) {
      expect(live.play.seconds).toBeLessThanOrEqual(18)
      elapsed += live.play.seconds
      const result = finishPossession(live, 753)
      if (result) {
        expect(result).toEqual(full)
        expect(elapsed).toBe(240 * minutes + 300 * result.overtime)
        expect(result.home.players.reduce((n, p) => n + p.minutes, 0)).toBe(
          20 * minutes + 25 * result.overtime
        )
        return
      }
    }
    throw new Error('Clock did not expire')
  }
)
it('heals the reserve only on request and tightens playoff rotations', () => {
  const live = startExhibition(config, 11)
  const healed = startExhibition({ ...config, heal: true, playoffs: true }, 11)
  expect(live.box.home.players[6].minutes).toBe(0)
  expect(healed.box.home.players[6].minutes).toBeGreaterThan(0)
  expect(healed.box.home.players[0].minutes).toBeGreaterThan(
    live.box.home.players[0].minutes
  )
})
