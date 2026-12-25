import type { BoxPlayer, LeagueGameResult } from './season-model'

export const countingStats = ['minutes', 'points', 'rebounds', 'assists', 'steals', 'blocks', 'turnovers', 'fgm', 'fga', 'tpm', 'tpa', 'ftm', 'fta'] as const
export const categories = ['points', 'rebounds', 'assists', 'steals', 'blocks', 'tpm', 'fgPct', 'tpPct', 'ftPct'] as const
export type Category = typeof categories[number]
export interface AwardProfile {
  experience: number | null
  previous: { games: number; points: number; rebounds: number; assists: number; steals: number; blocks: number; turnovers: number } | null
}
export interface StatGame { id: string; gameNumber: number; homeTeamId: string; awayTeamId: string; status: string; result: LeagueGameResult | null }
export interface StatPlayer { id: string; name: string; teamId: string | null; team: string; profile: AwardProfile | null }
export interface PlayerStats {
  playerId: string; name: string; teamId: string | null; team: string; games: number; starts: number; wins: number; teamGames: number
  totals: Record<typeof countingStats[number], number>
  averages: Record<typeof countingStats[number], number>
  fgPct: number | null; tpPct: number | null; ftPct: number | null
}
export interface RankedPlayer { playerId: string; name: string; team: string; rank: number; movement: number | null; value: number }
export const awardRules = {
  MVP: 'PTS + 1.2 REB + 1.5 AST + 2 STL + 2 BLK − 1.5 TO + 10 win rate',
  DPOY: '3 STL + 3 BLK + 0.8 REB + 2 win rate',
  'Sixth Man': 'MVP score; more appearances off the bench than starts',
  ROY: 'MVP score; confirmed zero years of prior experience',
  MIP: 'Increase in PTS + 1.2 REB + 1.5 AST + 2 STL + 2 BLK − 1.5 TO over prior-season averages; positive improvement, prior games ≥ 5, experience ≥ 1',
  'Scoring Champion': 'Points per game',
} as const
export type Award = keyof typeof awardRules
export interface StatisticsSnapshot {
  version: 1; throughGame: number; completedGames: number; final: boolean
  players: PlayerStats[]
  leaders: Record<Category, RankedPlayer[]>
  awards: Record<Award, RankedPlayer[]>
  winners: Partial<Record<Award, RankedPlayer>>
}
const performance = (s: Pick<BoxPlayer, 'points' | 'rebounds' | 'assists' | 'steals' | 'blocks' | 'turnovers'>) =>
  s.points + 1.2 * s.rebounds + 1.5 * s.assists + 2 * s.steals + 2 * s.blocks - 1.5 * s.turnovers
const zero = () => Object.fromEntries(countingStats.map(k => [k, 0])) as PlayerStats['totals']
export const categoryValue = (p: PlayerStats, key: Category) => key.endsWith('Pct') ? p[key as 'fgPct' | 'tpPct' | 'ftPct'] : p.averages[key as keyof PlayerStats['averages']]
export function buildStatistics(games: StatGame[], players: StatPlayer[], previous?: StatisticsSnapshot): StatisticsSnapshot {
  const completed = games.filter(g => g.status === 'completed' && g.result).sort((a, b) => a.gameNumber - b.gameNumber)
  const rows = new Map<string, PlayerStats>(players.map(p => [p.id, { playerId: p.id, name: p.name, teamId: p.teamId, team: p.team, games: 0, starts: 0, wins: 0, teamGames: 0, totals: zero(), averages: zero(), fgPct: null, tpPct: null, ftPct: null }]))
  const teamGames = new Map<string, number>()
  for (const game of completed) {
    const result = game.result!
    for (const [side, opponent] of [[result.home, result.away], [result.away, result.home]]) {
      teamGames.set(side.teamId, (teamGames.get(side.teamId) ?? 0) + 1)
      for (const box of side.players) {
        if (box.minutes <= 0) continue
        let row = rows.get(box.playerId)
        if (!row) {
          row = { playerId: box.playerId, name: box.name, teamId: side.teamId, team: side.name, games: 0, starts: 0, wins: 0, teamGames: 0, totals: zero(), averages: zero(), fgPct: null, tpPct: null, ftPct: null }
          rows.set(box.playerId, row)
        }
        row.games++
        row.starts += Number(side.lineup.slice(0, 5).some(s => s.playerId === box.playerId))
        row.wins += Number(side.score > opponent.score)
        for (const key of countingStats) row.totals[key] += box[key]
      }
    }
  }
  for (const row of rows.values()) {
    row.teamGames = Math.max(row.games, teamGames.get(row.teamId ?? '') ?? 0)
    for (const key of countingStats) row.averages[key] = row.games ? row.totals[key] / row.games : 0
    for (const [key, made, attempts] of [['fgPct', 'fgm', 'fga'], ['tpPct', 'tpm', 'tpa'], ['ftPct', 'ftm', 'fta']] as const)
      row[key] = row.totals[attempts] ? row.totals[made] / row.totals[attempts] : null
  }
  const all = [...rows.values()].sort((a, b) => a.playerId.localeCompare(b.playerId))
  // Attendance scales to the team's actual schedule, including very short seasons.
  const eligible = (p: PlayerStats) => p.games > 0 && p.games >= Math.ceil(p.teamGames * 0.7) && p.averages.minutes >= 10
  const rank = (candidates: PlayerStats[], score: (p: PlayerStats) => number, old: RankedPlayer[] | undefined, limit: number) =>
    candidates.map(p => ({ playerId: p.playerId, name: p.name, team: p.team, value: score(p) }))
      .sort((a, b) => b.value - a.value || a.playerId.localeCompare(b.playerId))
      .slice(0, limit).map((p, i) => {
        const before = old?.find(r => r.playerId === p.playerId)
        return { ...p, rank: i + 1, movement: before ? before.rank - i - 1 : null }
      })
  const leaders = Object.fromEntries(categories.map(key => {
    const attempts = key === 'fgPct' ? 'fga' : key === 'tpPct' ? 'tpa' : key === 'ftPct' ? 'fta' : null
    const minimum = key === 'fgPct' ? 5 : key === 'tpPct' ? 2 : 2
    return [key, rank(all.filter(p => eligible(p) && (!attempts || p.totals[attempts] >= minimum * p.teamGames)), p => categoryValue(p, key) ?? 0, previous?.leaders[key], 5)]
  })) as StatisticsSnapshot['leaders']
  const profile = new Map(players.map(p => [p.id, p.profile]))
  const mvp = (p: PlayerStats) => performance(p.averages) + 10 * p.wins / p.games
  const improvement = (p: PlayerStats) => performance(p.averages) - performance(profile.get(p.playerId)!.previous!)
  const awards = Object.fromEntries((Object.keys(awardRules) as Award[]).map(award => {
    const candidates = all.filter(p => {
      if (!eligible(p)) return false
      const info = profile.get(p.playerId)
      if (award === 'Sixth Man') return p.games - p.starts > p.starts
      if (award === 'ROY') return info?.experience === 0
      if (award === 'MIP') return info?.experience != null && info.experience >= 1 && !!info.previous && info.previous.games >= 5 && improvement(p) > 0
      return true
    })
    const score = award === 'DPOY' ? (p: PlayerStats) => 3 * p.averages.steals + 3 * p.averages.blocks + 0.8 * p.averages.rebounds + 2 * p.wins / p.games
      : award === 'MIP' ? improvement : award === 'Scoring Champion' ? (p: PlayerStats) => p.averages.points : mvp
    return [award, rank(candidates, score, previous?.awards[award], 10)]
  })) as StatisticsSnapshot['awards']
  const final = games.length > 0 && completed.length === games.length
  return { version: 1, throughGame: completed.at(-1)?.gameNumber ?? 0, completedGames: completed.length, final, players: all, leaders, awards,
    winners: final ? Object.fromEntries(Object.entries(awards).filter(([, ranking]) => ranking.length).map(([award, ranking]) => [award, ranking[0]])) : {} }
}
