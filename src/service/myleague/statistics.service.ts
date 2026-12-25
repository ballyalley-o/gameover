import { and, asc, eq } from 'drizzle-orm'
import { db } from 'gameover'
import { myLeagueGames, myLeaguePlayers, myLeagueRankings, myLeagueRosters, myLeagues, myLeagueTeams } from 'db/schema'
import { CODE } from 'constant'
import { ErrorResponse } from 'middleware'
import { awardRules, buildStatistics, type AwardProfile, type StatPlayer, type StatisticsSnapshot } from './statistics-model'

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
// Caller holds the league row lock. Completion, standings and ranking snapshots commit together.
export async function refreshStatistics(tx: Tx, leagueId: string) {
  const games = await tx.select().from(myLeagueGames).where(eq(myLeagueGames.leagueId, leagueId)).orderBy(asc(myLeagueGames.gameNumber))
  const roster = await tx.select({ player: myLeaguePlayers, team: myLeagueTeams }).from(myLeaguePlayers)
    .leftJoin(myLeagueRosters, and(eq(myLeagueRosters.leaguePlayerId, myLeaguePlayers.id), eq(myLeagueRosters.leagueId, leagueId)))
    .leftJoin(myLeagueTeams, and(eq(myLeagueTeams.id, myLeagueRosters.leagueTeamId), eq(myLeagueTeams.leagueId, leagueId)))
    .where(eq(myLeaguePlayers.leagueId, leagueId))
  const players: StatPlayer[] = roster.map(({ player, team }) => ({ id: player.id, name: `${player.firstname} ${player.lastname}`, teamId: team?.id ?? null, team: team ? `${team.city} ${team.name}` : 'Free agent', profile: player.awardProfile }))
  const saved = await tx.select({ gameNumber: myLeagueRankings.gameNumber }).from(myLeagueRankings).where(eq(myLeagueRankings.leagueId, leagueId)).orderBy(asc(myLeagueRankings.gameNumber))
  const history = new Set(saved.map(s => s.gameNumber))
  let previous: StatisticsSnapshot | undefined
  let priorNumber: number | undefined
  // Backfill old seasons once. Normal completion reads only the preceding snapshot,
  // never every historical JSON document.
  for (const game of games.filter(g => g.status === 'completed')) {
    if (!history.has(game.gameNumber)) {
      if (!previous && priorNumber !== undefined) {
        const [prior] = await tx.select({ snapshot: myLeagueRankings.snapshot }).from(myLeagueRankings).where(and(eq(myLeagueRankings.leagueId, leagueId), eq(myLeagueRankings.gameNumber, priorNumber)))
        previous = prior?.snapshot
      }
      previous = buildStatistics(games.map(g => g.gameNumber <= game.gameNumber ? g : { ...g, status: 'scheduled', result: null }), players, previous)
      await tx.insert(myLeagueRankings).values({ leagueId, gameNumber: game.gameNumber, snapshot: previous })
      history.add(game.gameNumber)
    } else previous = undefined
    priorNumber = game.gameNumber
  }
  if (!previous && priorNumber !== undefined) {
    const [latest] = await tx.select({ snapshot: myLeagueRankings.snapshot }).from(myLeagueRankings).where(and(eq(myLeagueRankings.leagueId, leagueId), eq(myLeagueRankings.gameNumber, priorNumber)))
    previous = latest?.snapshot
  }
  return { snapshot: previous ?? buildStatistics(games, players), history: [...history].sort((a, b) => a - b) }
}
export const seasonStatisticsService = {
  async get(leagueId: string, throughGame?: number) {
    return db.transaction(async tx => {
      const [league] = await tx.select({ id: myLeagues.id }).from(myLeagues).where(eq(myLeagues.id, leagueId)).for('update')
      if (!league) throw new ErrorResponse('League not found', CODE.NOT_FOUND)
      const data = await refreshStatistics(tx, leagueId)
      const [historical] = throughGame === undefined ? [] : await tx.select({ snapshot: myLeagueRankings.snapshot }).from(myLeagueRankings).where(and(eq(myLeagueRankings.leagueId, leagueId), eq(myLeagueRankings.gameNumber, throughGame)))
      const snapshot = throughGame === undefined ? data.snapshot : historical?.snapshot
      if (!snapshot) throw new ErrorResponse('Ranking snapshot not found', CODE.NOT_FOUND)
      return { ...snapshot, history: data.history, rules: awardRules,
        eligibility: 'At least 70% of team games and 10 minutes per appearance. Percentage leaders also need 5 FGA, 2 three-point attempts or 2 FTA per team game. Ties use stable player ID. Movement compares the previous completed game; new entries have no movement.' }
    })
  },
  async profile(leagueId: string, playerId: string, profile: AwardProfile) {
    return db.transaction(async tx => {
      const [league] = await tx.select().from(myLeagues).where(eq(myLeagues.id, leagueId)).for('update')
      if (!league) throw new ErrorResponse('League not found', CODE.NOT_FOUND)
      const [started] = await tx.select({ id: myLeagueGames.id }).from(myLeagueGames).where(and(eq(myLeagueGames.leagueId, leagueId), eq(myLeagueGames.status, 'completed'))).limit(1)
      // Live tip-off also freezes eligibility before the first result.
      const games = await tx.select({ live: myLeagueGames.live }).from(myLeagueGames).where(eq(myLeagueGames.leagueId, leagueId))
      if (started || games.some(g => g.live) || league.status === 'finished') throw new ErrorResponse('Award profiles are locked after tip-off', CODE.CONFLICT)
      const [player] = await tx.update(myLeaguePlayers).set({ awardProfile: profile }).where(and(eq(myLeaguePlayers.leagueId, leagueId), eq(myLeaguePlayers.id, playerId))).returning({ id: myLeaguePlayers.id })
      if (!player) throw new ErrorResponse('Player not found in this league', CODE.NOT_FOUND)
      return { playerId, profile }
    })
  },
  async profiles(leagueId: string) {
    return db.select({ id: myLeaguePlayers.id, firstname: myLeaguePlayers.firstname, lastname: myLeaguePlayers.lastname, profile: myLeaguePlayers.awardProfile }).from(myLeaguePlayers).where(eq(myLeaguePlayers.leagueId, leagueId)).orderBy(asc(myLeaguePlayers.lastname), asc(myLeaguePlayers.id))
  },
}
