import type { LeagueLineupSlot } from './lineup-model'
import type { PlayerAppearance } from '../../security/player-appearance'

export interface ScheduledMatch {
  round: number
  gameNumber: number
  homeTeamId: string
  awayTeamId: string
}
export function roundRobin(teamIds: string[], legs: 1 | 2): ScheduledMatch[] {
  if (
    teamIds.length < 2 ||
    teamIds.length > 30 ||
    new Set(teamIds).size !== teamIds.length
  )
    throw new Error('A season needs 2–30 different teams.')
  const ring: (string | null)[] = [...teamIds]
  if (ring.length % 2) ring.push(null)
  const first: ScheduledMatch[] = []
  for (let round = 0; round < ring.length - 1; round++) {
    for (let i = 0; i < ring.length / 2; i++) {
      const a = ring[i],
        b = ring[ring.length - 1 - i]
      if (!a || !b) continue
      const swap = (round + i) % 2 === 1
      first.push({
        round: round + 1,
        gameNumber: first.length + 1,
        homeTeamId: swap ? b : a,
        awayTeamId: swap ? a : b,
      })
    }
    ring.splice(1, 0, ring.pop()!)
  }
  return legs === 1
    ? first
    : [
        ...first,
        ...first.map((m, i) => ({
          round: m.round + ring.length - 1,
          gameNumber: first.length + i + 1,
          homeTeamId: m.awayTeamId,
          awayTeamId: m.homeTeamId,
        })),
      ]
}

export interface SeasonPlayer {
  playerId?: string
  appearance?: PlayerAppearance | null
  id: string
  name: string
  overall: number | null
  offense?: number | null
  defense?: number | null
  passing?: number | null
  rebounding?: number | null
  pace?: number | null
  iq?: number | null
}
export interface BoxPlayer {
  avatar?: Pick<SeasonPlayer, 'playerId' | 'appearance'>
  playerId: string
  name: string
  position: string
  minutes: number
  points: number
  rebounds: number
  assists: number
  steals: number
  blocks: number
  turnovers: number
  fgm: number
  fga: number
  tpm: number
  tpa: number
  ftm: number
  fta: number
}
export interface TeamBox {
  teamId: string
  name: string
  score: number
  players: BoxPlayer[]
  lineup: LeagueLineupSlot[]
}
export interface LeagueGameResult {
  version: 1 | 2
  overtime: number
  home: TeamBox
  away: TeamBox
}
export interface SimTeam {
  id: string
  name: string
  lineup: LeagueLineupSlot[]
  players: SeasonPlayer[]
}
export const seededRandom = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface StandingGame {
  homeTeamId: string
  awayTeamId: string
  status: string
  homeScore: number | null
  awayScore: number | null
}
export function leagueStandings(
  teams: { id: string; name: string }[],
  games: StandingGame[]
) {
  const rows = teams.map((t) => ({
    teamId: t.id,
    name: t.name,
    played: 0,
    wins: 0,
    losses: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    differential: 0,
    winPct: 0,
  }))
  const map = new Map(rows.map((r) => [r.teamId, r]))
  for (const game of games) {
    if (
      game.status !== 'completed' ||
      game.homeScore == null ||
      game.awayScore == null
    )
      continue
    const home = map.get(game.homeTeamId),
      away = map.get(game.awayTeamId)
    if (!home || !away) continue
    for (const [row, scored, allowed] of [
      [home, game.homeScore, game.awayScore],
      [away, game.awayScore, game.homeScore],
    ] as const) {
      row.played++
      row.pointsFor += scored
      row.pointsAgainst += allowed
      if (scored > allowed) row.wins++
      else row.losses++
      row.differential = row.pointsFor - row.pointsAgainst
      row.winPct = row.wins / row.played
    }
  }
  return rows.sort(
    (a, b) =>
      b.winPct - a.winPct ||
      b.differential - a.differential ||
      b.pointsFor - a.pointsFor ||
      a.name.localeCompare(b.name)
  )
}
