import type { LeagueLineupSlot } from './lineup-model'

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
  version: 1
  overtime: number
  home: TeamBox
  away: TeamBox
}
interface SimTeam {
  id: string
  name: string
  lineup: LeagueLineupSlot[]
  players: SeasonPlayer[]
}
const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v))
const seededRandom = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A versioned possession model, using saved rotation minutes and league-player ratings. */
export function simulateLeagueGame(
  home: SimTeam,
  away: SimTeam,
  seed: number
): LeagueGameResult {
  const rng = seededRandom(seed)
  const box = (team: SimTeam): TeamBox => ({
    teamId: team.id,
    name: team.name,
    score: 0,
    lineup: structuredClone(team.lineup),
    players: team.lineup.map((s) => ({
      playerId: s.playerId,
      name: team.players.find((p) => p.id === s.playerId)!.name,
      position: s.position,
      minutes: s.minutes,
      points: 0,
      rebounds: 0,
      assists: 0,
      steals: 0,
      blocks: 0,
      turnovers: 0,
      fgm: 0,
      fga: 0,
      tpm: 0,
      tpa: 0,
      ftm: 0,
      fta: 0,
    })),
  })
  const result: LeagueGameResult = {
    version: 1,
    overtime: 0,
    home: box(home),
    away: box(away),
  }
  const rating = (
    team: SimTeam,
    id: string,
    key: keyof Pick<
      SeasonPlayer,
      'offense' | 'defense' | 'passing' | 'rebounding' | 'pace' | 'iq'
    >
  ) => {
    const p = team.players.find((p) => p.id === id)!
    return p[key] ?? p.overall ?? 50
  }
  const average = (team: SimTeam, key: 'defense' | 'pace') =>
    team.lineup.reduce(
      (sum, s) => sum + (rating(team, s.playerId, key) * s.minutes) / 240,
      0
    )
  const choose = (
    team: SimTeam,
    stats: TeamBox,
    key: 'offense' | 'defense' | 'passing' | 'rebounding',
    overtime: boolean,
    exclude?: string
  ) => {
    const pool = stats.players.filter(
      (p) =>
        p.playerId !== exclude &&
        (overtime ? p.position !== 'BENCH' : p.minutes > 0)
    )
    const weight = (p: BoxPlayer) =>
      (overtime ? 5 : p.minutes) * Math.max(5, rating(team, p.playerId, key))
    let target = rng() * pool.reduce((sum, p) => sum + weight(p), 0)
    for (const p of pool) {
      target -= weight(p)
      if (target <= 0) return p
    }
    return pool[pool.length - 1]
  }
  const possession = (
    off: SimTeam,
    def: SimTeam,
    offense: TeamBox,
    defense: TeamBox,
    isHome: boolean,
    overtime: boolean
  ) => {
    const shooter = choose(off, offense, 'offense', overtime)
    const skill = rating(off, shooter.playerId, 'offense')
    const defenseRating = average(def, 'defense')
    const rebound = () => {
      if (rng() < 0.23) choose(off, offense, 'rebounding', overtime).rebounds++
      else choose(def, defense, 'rebounding', overtime).rebounds++
    }
    if (
      rng() <
      clamp(
        0.14 - (rating(off, shooter.playerId, 'iq') - defenseRating) * 0.0007,
        0.06,
        0.22
      )
    ) {
      shooter.turnovers++
      if (rng() < 0.65) choose(def, defense, 'defense', overtime).steals++
      return
    }
    if (rng() < 0.13) {
      for (let shot = 0; shot < 2; shot++) {
        shooter.fta++
        if (rng() < clamp(0.65 + (skill - 50) * 0.003, 0.5, 0.95)) {
          shooter.ftm++
          shooter.points++
          offense.score++
        } else if (shot === 1) rebound()
      }
      return
    }
    const three =
      rng() < (['PG', 'SG', 'SF'].includes(shooter.position) ? 0.42 : 0.23)
    shooter.fga++
    if (three) shooter.tpa++
    const probability = clamp(
      (three ? 0.32 : 0.48) +
        (skill - 50) * 0.002 -
        (defenseRating - 50) * 0.0015 +
        (isHome ? 0.012 : 0),
      0.2,
      0.75
    )
    if (rng() < probability) {
      shooter.fgm++
      if (three) shooter.tpm++
      const points = three ? 3 : 2
      shooter.points += points
      offense.score += points
      if (rng() < 0.6)
        choose(off, offense, 'passing', overtime, shooter.playerId).assists++
    } else {
      if (!three && rng() < 0.08)
        choose(def, defense, 'defense', overtime).blocks++
      rebound()
    }
  }
  const run = (count: number, ot: boolean) => {
    for (let i = 0; i < count; i++) {
      possession(home, away, result.home, result.away, true, ot)
      possession(away, home, result.away, result.home, false, ot)
    }
  }
  const pace = (average(home, 'pace') + average(away, 'pace')) / 2
  run(Math.round(94 + (pace - 50) * 0.12 + rng() * 8), false)
  while (result.home.score === result.away.score) {
    result.overtime++
    for (const side of [result.home, result.away])
      for (const player of side.players)
        if (player.position !== 'BENCH') player.minutes += 5
    run(11, true)
  }
  return result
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
