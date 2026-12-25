import { autoLeagueLineup } from '../../service/myleague/lineup-model'
import {
  leagueStandings,
  roundRobin,
} from '../../service/myleague/season-model'

import {
  tipOff,
  finishPossession,
  simulateRemaining,
} from '../../service/myleague/live-game'

function simulateLeagueGame(
  home: ReturnType<typeof team>,
  away: ReturnType<typeof team>,
  seed: number
) {
  const live = tipOff(home, away, seed)
  for (let i = 0; i < 1000; i++) {
    const final = finishPossession(live, seed)
    if (final) return final
  }
  throw new Error('Game did not finish')
}

describe('round robin schedule', () => {
  it.each([2, 3, 4, 5, 8, 15, 30])(
    'covers every pair with home and away for %i teams and no double-booked rounds',
    (count) => {
      const ids = Array.from({ length: count }, (_, i) => String(i))
      const games = roundRobin(ids, 2)
      expect(games).toHaveLength(count * (count - 1))
      expect(games.map((g) => g.gameNumber)).toEqual(games.map((_, i) => i + 1))
      const pairs = new Set(games.map((g) => `${g.homeTeamId}:${g.awayTeamId}`))
      expect(pairs.size).toBe(games.length)
      for (const round of new Set(games.map((g) => g.round))) {
        const players = games
          .filter((g) => g.round === round)
          .flatMap((g) => [g.homeTeamId, g.awayTeamId])
        expect(new Set(players).size).toBe(players.length)
        expect(players.length).toBe(count - (count % 2))
      }
      expect(roundRobin(ids, 1)).toHaveLength((count * (count - 1)) / 2)
      for (const id of ids) {
        expect(games.filter((g) => g.homeTeamId === id)).toHaveLength(count - 1)
        expect(games.filter((g) => g.awayTeamId === id)).toHaveLength(count - 1)
      }
    }
  )
  it('rejects missing or duplicate teams', () => {
    expect(() => roundRobin(['one'], 2)).toThrow()
    expect(() => roundRobin(['one', 'one'], 2)).toThrow()
  })
})
const team = (prefix: string) => {
  const players = Array.from({ length: 12 }, (_, i) => ({
    id: `${prefix}-${i}`,
    name: `${prefix} player ${i}`,
    positions: [['PG', 'SG', 'SF', 'PF', 'C'][i % 5]],
    overall: 85 - i,
    offense: 82,
    defense: 77,
    passing: 75,
    rebounding: 70,
    pace: 65,
    iq: 80,
    status: 'Active',
  }))
  return {
    id: prefix,
    name: prefix,
    players,
    lineup: autoLeagueLineup(players),
  }
}
describe('saved-rotation game simulation', () => {
  it('is deterministic and conserves scoring, minutes and box-score identities across seeds', () => {
    const home = team('home'),
      away = team('away')
    const original = structuredClone(home)
    let overtimeSeen = false
    for (let seed = 0; seed < 200; seed++) {
      const result = simulateLeagueGame(home, away, seed)
      if (seed === 1)
        expect(result).toEqual(simulateLeagueGame(home, away, seed))
      overtimeSeen ||= result.overtime > 0
      expect(result.home.score).not.toBe(result.away.score)
      for (const [side, opponent] of [
        [result.home, result.away],
        [result.away, result.home],
      ]) {
        expect(side.players.reduce((n, p) => n + p.points, 0)).toBe(side.score)
        expect(side.players.reduce((n, p) => n + p.minutes, 0)).toBe(
          240 + result.overtime * 25
        )
        expect(
          side.players.reduce((n, p) => n + p.assists, 0)
        ).toBeLessThanOrEqual(side.players.reduce((n, p) => n + p.fgm, 0))
        expect(
          side.players.reduce((n, p) => n + p.steals, 0)
        ).toBeLessThanOrEqual(
          opponent.players.reduce((n, p) => n + p.turnovers, 0)
        )
        for (const p of side.players) {
          expect(p.points).toBe(p.fgm * 2 + p.tpm + p.ftm)
          expect(p.fgm).toBeLessThanOrEqual(p.fga)
          expect(p.tpm).toBeLessThanOrEqual(p.tpa)
          expect(p.tpa).toBeLessThanOrEqual(p.fga)
          expect(p.ftm).toBeLessThanOrEqual(p.fta)
          if (!p.minutes)
            expect(
              p.points +
                p.rebounds +
                p.assists +
                p.turnovers +
                p.fga +
                p.fta +
                p.blocks +
                p.steals
            ).toBe(0)
        }
      }
    }
    expect(overtimeSeen).toBe(true)
    expect(home).toEqual(original)
  })
  it('calculates standings from completed games only and uses point differential for tied records', () => {
    const teams = [
      { id: 'a', name: 'A' },
      { id: 'b', name: 'B' },
      { id: 'c', name: 'C' },
    ]
    const result = leagueStandings(teams, [
      {
        homeTeamId: 'a',
        awayTeamId: 'b',
        status: 'completed',
        homeScore: 110,
        awayScore: 90,
      },
      {
        homeTeamId: 'b',
        awayTeamId: 'a',
        status: 'completed',
        homeScore: 100,
        awayScore: 99,
      },
      {
        homeTeamId: 'c',
        awayTeamId: 'a',
        status: 'scheduled',
        homeScore: null,
        awayScore: null,
      },
    ])
    expect(result[0]).toMatchObject({
      teamId: 'a',
      wins: 1,
      losses: 1,
      pointsFor: 209,
      pointsAgainst: 190,
      differential: 19,
      winPct: 0.5,
    })
    expect(result.find((t) => t.teamId === 'c')).toMatchObject({
      played: 0,
      wins: 0,
      losses: 0,
    })
  })
})

it('advances only one play, with five eligible actors, correct clocks and retained offensive rebounds', () => {
  const live = tipOff(team('home'), team('away'), 99)
  expect(live.box.home.score + live.box.away.score).toBe(0)
  expect(live.play).toMatchObject({
    sequence: 1,
    period: 1,
    clock: 720,
    shotClock: 24,
    home: [0, 1, 2, 3, 4],
  })
  const kinds = new Set<string>()
  for (const side of ['home', 'away'] as const) {
    live.box[side].players.forEach((p, i) =>
      expect(
        live.rotations[side].filter((unit) => unit.includes(i))
      ).toHaveLength(p.minutes)
    )
  }
  let time = 0
  for (let i = 1; i < 1000; i++) {
    const p = live.play
    kinds.add(p.kind)
    expect(p.sequence).toBe(i)
    for (const five of [p.home, p.away]) expect(new Set(five).size).toBe(5)
    for (const actor of [p.shooter, p.passer, p.handler])
      expect(p[p.side]).toContain(actor)
    expect(p[p.side === 'home' ? 'away' : 'home']).toContain(p.defender)
    expect(p.seconds).toBeGreaterThanOrEqual(6)
    expect(p.seconds).toBeLessThanOrEqual(Math.min(p.shotClock, p.clock))
    time += p.seconds
    const points = live.box[p.side].score
    const final = finishPossession(live, 99)
    expect(live.box[p.side].score).toBe(points + p.points)
    if (final) {
      expect(time).toBe(2880 + final.overtime * 300)
      expect(kinds).toEqual(new Set(['turnover', 'shot', 'foul']))
      return
    }
    if (p.clock === p.seconds) {
      expect(live.play.period).toBe(p.period + 1)
      expect(live.play.clock).toBe(p.period >= 4 ? 300 : 720)
    } else {
      expect(live.play.clock).toBe(p.clock - p.seconds)
      expect(live.play.shotClock).toBe(p.rebound?.side === p.side ? 14 : 24)
      if (p.rebound) expect(live.play.side).toBe(p.rebound.side)
    }
  }
  throw new Error('Clock did not expire')
})

it('finishes from the saved pending play with identical stats to watching every possession, including overtime', () => {
  const home = team('home'),
    away = team('away')
  let ot = false
  for (let seed = 0; seed < 200; seed++) {
    const live = tipOff(home, away, seed)
    for (let i = 0; i < 62; i++) finishPossession(live, seed)
    const resumed = JSON.parse(JSON.stringify(live))
    const expected = simulateLeagueGame(home, away, seed)
    expect(simulateRemaining(resumed, seed)).toEqual(expected)
    if (expected.overtime) {
      ot = true
      while (live.play.period <= 4) finishPossession(live, seed)
      expect(simulateRemaining(live, seed)).toEqual(expected)
      break
    }
  }
  expect(ot).toBe(true)
})
