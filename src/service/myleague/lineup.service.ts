import { db }                                                                        from 'gameover'
import { and, eq, getTableColumns, sql }                                             from 'drizzle-orm'
import { myLeagues, myLeagueTeams, myLeaguePlayers, myLeagueRosters }                from 'db/schema'
import { ErrorResponse }                                                             from 'middleware'
import { CODE }                                                                      from 'constant'
import { autoLeagueLineup, leagueLineupSchema, lineupIssues, type LeagueLineupSlot } from './lineup-model'

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Actor = { id: string; role: string }
export const rosterFor = (tx: Tx, leagueId: string, teamId: string) => tx.select({
  ...getTableColumns(myLeaguePlayers),
  name: sql<string>`trim(concat_ws(' ', ${myLeaguePlayers.firstname}, ${myLeaguePlayers.lastname}))`,
  position: myLeaguePlayers.positions,
}).from(myLeagueRosters).innerJoin(myLeaguePlayers, and(eq(myLeaguePlayers.id, myLeagueRosters.leaguePlayerId), eq(myLeaguePlayers.leagueId, myLeagueRosters.leagueId))).where(and(eq(myLeagueRosters.leagueId, leagueId), eq(myLeagueRosters.leagueTeamId, teamId)))
const bad = (message: string) => new ErrorResponse(message, CODE.BAD_REQUEST)

export const leagueLineupService = {
  async get(leagueId: string, teamId: string) {
    return db.transaction(async tx => {
      const [team] = await tx.select().from(myLeagueTeams).where(and(eq(myLeagueTeams.leagueId, leagueId), eq(myLeagueTeams.id, teamId)))
      if (!team) throw new ErrorResponse('Team not found in this league', CODE.NOT_FOUND)
      const roster   = await rosterFor(tx, leagueId, teamId)
      const issues   = team.lineup ? lineupIssues(team.lineup, roster) : ['Set your starting five and rotation.']
      const cpus     = await tx.select().from(myLeagueTeams).where(and(eq(myLeagueTeams.leagueId, leagueId), eq(myLeagueTeams.isCpu, true)))
      const cpuTeams = []
      for (const cpu of cpus) {
        const cpuRoster = await rosterFor(tx, leagueId, cpu.id)
        cpuTeams.push({ id: cpu.id, name: `${cpu.city} ${cpu.name}`, ready: !!cpu.lineup && !lineupIssues(cpu.lineup, cpuRoster).length })
      }
      return { team, roster, lineup: team.lineup, issues, cpuTeams }
    })
  },
  async save(leagueId: string, teamId: string, actor: Actor, input?: LeagueLineupSlot[]) {
    return db.transaction(async tx => {
      const [league] = await tx.select().from(myLeagues).where(eq(myLeagues.id, leagueId)).for('update')
      if (!league) throw new ErrorResponse('League not found', CODE.NOT_FOUND)
      if (league.status === 'finished') throw new ErrorResponse('This league has finished', CODE.CONFLICT)
      const [team] = await tx.select().from(myLeagueTeams).where(and(eq(myLeagueTeams.leagueId, leagueId), eq(myLeagueTeams.id, teamId))).for('update')
      if (!team) throw new ErrorResponse('Team not found in this league', CODE.NOT_FOUND)
      if (team.isCpu || (team.ownerUserId !== actor.id && actor.role !== 'admin')) throw new ErrorResponse('Only this team’s manager can set its lineup', CODE.FORBIDDEN)
      const roster = await rosterFor(tx, leagueId, teamId)
      let slots: LeagueLineupSlot[]
      try { slots = input === undefined ? autoLeagueLineup(roster) : leagueLineupSchema.parse(input) }
      catch (error) { throw bad(error instanceof Error ? error.message : 'Invalid lineup') }
      const issues = lineupIssues(slots, roster)
      if (issues.length) throw bad(issues.join(' '))
      await tx.update(myLeagueTeams).set({ lineup: slots }).where(and(eq(myLeagueTeams.leagueId, leagueId), eq(myLeagueTeams.id, teamId)))
      return { lineup: slots }
    })
  },
  async prepareCpu(leagueId: string, actor: Actor) {
    return db.transaction(async tx => {
      const [league] = await tx.select().from(myLeagues).where(eq(myLeagues.id, leagueId)).for('update')
      if (!league) throw new ErrorResponse('League not found', CODE.NOT_FOUND)
      if (actor.role !== 'admin' && league.ownerUserId !== actor.id) throw new ErrorResponse('Only the league owner can prepare CPU teams', CODE.FORBIDDEN)
      if (league.status === 'finished') throw new ErrorResponse('This league has finished', CODE.CONFLICT)
      const cpus = await tx.select().from(myLeagueTeams).where(and(eq(myLeagueTeams.leagueId, leagueId), eq(myLeagueTeams.isCpu, true))).for('update')
      let prepared = 0
      for (const team of cpus) {
        const roster = await rosterFor(tx, leagueId, team.id)
        if (team.lineup && !lineupIssues(team.lineup, roster).length) continue
        let slots: LeagueLineupSlot[]
        try { slots = autoLeagueLineup(roster) } catch { throw bad(`Draft at least five active players for ${team.name} first.`) }
        await tx.update(myLeagueTeams).set({ lineup: slots }).where(eq(myLeagueTeams.id, team.id))
        prepared++
      }
      return { prepared, total: cpus.length }
    })
  },
}
