import { autoLeagueLineup } from '../../service/myleague/lineup-model'
import {
  leagueStandings,
  roundRobin,
  simulateLeagueGame,
} from '../../service/myleague/season-model'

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
