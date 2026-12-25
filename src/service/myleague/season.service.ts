import { refreshStatistics } from './statistics.service'
import { randomInt }                               from 'node:crypto'
import { and, asc, eq, getTableColumns, sql }      from 'drizzle-orm'
import { db }                                      from 'gameover'
import { myLeagues, myLeagueTeams, myLeagueGames } from 'db/schema'
import { ErrorResponse }                           from 'middleware'
import { CODE }                                    from 'constant'
import { rosterFor }                               from './lineup.service'
import { autoLeagueLineup, lineupIssues }          from './lineup-model'
import { leagueStandings, roundRobin }             from './season-model'

import { tipOff, finishPossession, simulateRemaining } from './live-game'

function publicGame({
  live,
  simSeed: _seed,
  ...game
}: typeof myLeagueGames.$inferSelect) {
  return {
    ...game,
    live: live ? { box: live.box, play: live.play, recent: live.recent } : null,
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Actor = { id: string; role: string }
const {
  result: _result,
  simSeed: _simSeed,
  live: _live,
  ...columns
} = getTableColumns(myLeagueGames)
const summaryColumns = {
  ...columns,
  inProgress: sql<boolean>`${myLeagueGames.live} is not null`.as('in_progress'),
}
const fail = (message: string, code: CODE = CODE.CONFLICT) =>
  new ErrorResponse(message, code)
const canManage = (league: typeof myLeagues.$inferSelect, actor: Actor) =>
  actor.role === 'admin' || league.ownerUserId === actor.id
const managedLeague = async (tx: Tx, leagueId: string, actor: Actor) => {
  const [league] = await tx
    .select()
    .from(myLeagues)
    .where(eq(myLeagues.id, leagueId))
    .for('update')
  if (!league) throw fail('League not found', CODE.NOT_FOUND)
  if (!canManage(league, actor))
    throw fail('Only the league owner can advance the season', CODE.FORBIDDEN)
  return league
}
const nextGame = (tx: Tx, leagueId: string) =>
  tx
    .select(summaryColumns)
    .from(myLeagueGames)
    .where(
      and(
        eq(myLeagueGames.leagueId, leagueId),
        eq(myLeagueGames.status, 'scheduled')
      )
    )
    .orderBy(asc(myLeagueGames.gameNumber))
    .limit(1)

export const leagueSeasonService = {
  async get(leagueId: string, actor: Actor) {
    return db.transaction(async (tx) => {
      const [league] = await tx
        .select()
        .from(myLeagues)
        .where(eq(myLeagues.id, leagueId))
      if (!league) throw fail('League not found', CODE.NOT_FOUND)
      const teams = await tx
        .select()
        .from(myLeagueTeams)
        .where(eq(myLeagueTeams.leagueId, leagueId))
        .orderBy(asc(myLeagueTeams.key), asc(myLeagueTeams.id))
      const games = await tx
        .select(summaryColumns)
        .from(myLeagueGames)
        .where(eq(myLeagueGames.leagueId, leagueId))
        .orderBy(asc(myLeagueGames.gameNumber))
      const next = games.find((g) => g.status === 'scheduled')
      const readiness = []
      for (const team of teams.filter(
        (t) =>
          !next?.inProgress &&
          (t.id === next?.homeTeamId || t.id === next?.awayTeamId)
      )) {
        const roster = await rosterFor(tx, leagueId, team.id)
        const autoManaged = team.isCpu || !team.ownerUserId
        let issues = team.lineup
          ? lineupIssues(team.lineup, roster)
          : ['Save a starting lineup first.']
        if (issues.length && autoManaged) {
          try {
            autoLeagueLineup(roster)
            issues = []
          } catch {
            issues = ['At least five active roster players are required.']
          }
        }
        readiness.push({
          teamId: team.id,
          name: `${team.city} ${team.name}`,
          autoManaged,
          issues,
        })
      }
      return {
        league: { id: league.id, name: league.name, status: league.status },
        canManage: canManage(league, actor),
        teams: teams.map((t) => ({
          id: t.id,
          name: `${t.city} ${t.name}`,
          key: t.key,
          ownerUserId: t.ownerUserId,
          isCpu: t.isCpu,
        })),
        games,
        nextGameId: next?.id ?? null,
        readiness,
        standings: leagueStandings(
          teams.map((t) => ({ id: t.id, name: `${t.city} ${t.name}` })),
          games
        ),
      }
    })
  },
  async create(leagueId: string, actor: Actor, legs: 1 | 2) {
    return db.transaction(async (tx) => {
      const league = await managedLeague(tx, leagueId, actor)
      if (league.status === 'finished') throw fail('This season has finished')
      const [existing] = await tx
        .select({ id: myLeagueGames.id })
        .from(myLeagueGames)
        .where(eq(myLeagueGames.leagueId, leagueId))
        .limit(1)
      if (existing)
        throw fail(
          'A schedule already exists for this league. Refresh to view it.'
        )
      const teams = await tx
        .select()
        .from(myLeagueTeams)
        .where(eq(myLeagueTeams.leagueId, leagueId))
        .orderBy(asc(myLeagueTeams.key), asc(myLeagueTeams.id))
      if (teams.length < 2 || teams.length > 30)
        throw fail('A schedule needs 2–30 teams.', CODE.BAD_REQUEST)
      for (const team of teams) {
        const roster = await rosterFor(tx, leagueId, team.id)
        if (roster.filter((p) => p.status !== 'Inactive').length < 5)
          throw fail(
            `Draft at least five active players for ${team.city} ${team.name} before creating a schedule.`
          )
      }
      const schedule = roundRobin(
        teams.map((t) => t.id),
        legs
      )
      await tx
        .insert(myLeagueGames)
        .values(schedule.map((game) => ({ ...game, leagueId })))
      return {
        created: schedule.length,
        rounds: Math.max(...schedule.map((g) => g.round)),
      }
    })
  },
  async game(leagueId: string, gameId: string, actor: Actor) {
    return db.transaction(async (tx) => {
      const [league] = await tx
        .select()
        .from(myLeagues)
        .where(eq(myLeagues.id, leagueId))
      const [game] = await tx
        .select()
        .from(myLeagueGames)
        .where(
          and(
            eq(myLeagueGames.leagueId, leagueId),
            eq(myLeagueGames.id, gameId)
          )
        )
      if (!league || !game)
        throw fail('Game not found in this league', CODE.NOT_FOUND)
      const [next] = await nextGame(tx, leagueId)
      return {
        game: publicGame(game),
        nextGameId: next?.id ?? null,
        canManage: canManage(league, actor),
        leagueName: league.name,
      }
    })
  },
  async play(
    leagueId: string,
    gameId: string,
    actor: Actor,
    action?: number | 'finish'
  ) {
    return db.transaction(async (tx) => {
      const league = await managedLeague(tx, leagueId, actor)
      const [game] = await tx
        .select()
        .from(myLeagueGames)
        .where(
          and(
            eq(myLeagueGames.leagueId, leagueId),
            eq(myLeagueGames.id, gameId)
          )
        )
        .for('update')
      if (!game) throw fail('Game not found in this league', CODE.NOT_FOUND)
      // A retried request always returns this result; it never advances a second game.
      if (game.status === 'completed') return publicGame(game)
      if (league.status === 'finished') throw fail('This season has finished')
      const [next] = await nextGame(tx, leagueId)
      if (!next || next.id !== game.id)
        throw fail(
          'Play the earlier scheduled game first. Refresh the schedule.'
        )
      if (game.live) {
        // Only the explicit finish action can advance more than one possession.
        if (action === undefined) return publicGame(game)
        if (action !== 'finish') {
          if (action < game.live.play.sequence) return publicGame(game)
          if (action !== game.live.play.sequence)
            throw fail('Refresh to resume the current possession.')
        }
        const result =
          action === 'finish'
            ? simulateRemaining(game.live, game.simSeed!)
            : finishPossession(game.live, game.simSeed!)
        const [updated] = await tx
          .update(myLeagueGames)
          .set(
            result
              ? {
                  status: 'completed',
                  homeScore: result.home.score,
                  awayScore: result.away.score,
                  live: null,
                  result,
                  playedAt: new Date(),
                }
              : { live: game.live }
          )
          .where(eq(myLeagueGames.id, game.id))
          .returning()
        if (result) {
          await refreshStatistics(tx, leagueId)
          const [upcoming] = await nextGame(tx, leagueId)
          if (!upcoming)
            await tx
              .update(myLeagues)
              .set({ status: 'finished' })
              .where(eq(myLeagues.id, leagueId))
        }
        return publicGame(updated)
      }
      if (action !== undefined) throw fail('Start this game first.')
      const load = async (teamId: string) => {
        const [team] = await tx
          .select()
          .from(myLeagueTeams)
          .where(
            and(
              eq(myLeagueTeams.leagueId, leagueId),
              eq(myLeagueTeams.id, teamId)
            )
          )
          .for('update')
        if (!team) throw fail('A scheduled team is no longer available')
        const players = await rosterFor(tx, leagueId, team.id)
        let lineup = team.lineup
        const issues = lineup
          ? lineupIssues(lineup, players)
          : ['No saved lineup']
        if (issues.length) {
          if (!team.isCpu && team.ownerUserId)
            throw fail(
              `Save a valid lineup for ${team.city} ${team.name} first: ${issues.join(' ')}`
            )
          try {
            lineup = autoLeagueLineup(players)
          } catch {
            throw fail(
              `${team.city} ${team.name} needs at least five active players.`
            )
          }
          await tx
            .update(myLeagueTeams)
            .set({ lineup })
            .where(eq(myLeagueTeams.id, team.id))
        }
        return {
          id: team.id,
          name: `${team.city} ${team.name}`,
          lineup: lineup!,
          players,
        }
      }
      const home = await load(game.homeTeamId)
      const away = await load(game.awayTeamId)
      const seed = randomInt(1, 2147483647)
      const [updated] = await tx
        .update(myLeagueGames)
        .set({ simSeed: seed, live: tipOff(home, away, seed) })
        .where(eq(myLeagueGames.id, game.id))
        .returning()
      await tx
        .update(myLeagues)
        .set({
          status: 'active',
          seasonStartAt: league.seasonStartAt ?? new Date(),
        })
        .where(eq(myLeagues.id, leagueId))
      return publicGame(updated)
    })
  },
}
