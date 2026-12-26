import { db }                                                                        from 'gameover'
import { z }                                                                         from 'zod'
import { Router }                                                                    from 'express'
import { and, eq, isNotNull }                                                        from 'drizzle-orm'
import { myLeagues, myLeagueGames, myLeagueTeams, myLeaguePlayers, myLeagueRosters } from 'db/schema'
import { MyLeagueRosterController }                                                  from 'controller'
import { asyncHandler, ErrorResponse }                                               from 'middleware'
import { protect }                                                                   from 'middleware'
import { Resp, CODE }                                                                from 'constant'
import { combinePathParam, PATH_PARAM }                                              from 'config/dir'
import { autoLeagueLineup, lineupIssues }                                            from '../../service/myleague/lineup-model'
import { leagueMember, leagueOwner }                                                 from '../../middleware/league-owner'

const router = Router({ mergeParams: true })
router.use(protect, leagueMember)

const asset = z.object({ team: z.uuid(), player: z.uuid() })
router.post('/trade', leagueOwner, asyncHandler(async (req, res) => {
  const leagueId = req.params.myLeagueId
  const offer = z.tuple([asset, asset]).safeParse(req.body)
  if (!offer.success || offer.data[0].team === offer.data[1].team || offer.data[0].player === offer.data[1].player)
    throw new ErrorResponse('Choose one player from each of two teams.', CODE.BAD_REQUEST)
  const pair = offer.data
  await db.transaction(async tx => {
    const [league] = await tx.select().from(myLeagues).where(eq(myLeagues.id, leagueId)).for('update')
    if (!league || (league.status !== 'locked' && league.status !== 'active'))
      throw new ErrorResponse('Trades open after the draft and close at season end.', CODE.BAD_REQUEST)
    const [live] = await tx.select().from(myLeagueGames).where(and(eq(myLeagueGames.leagueId, leagueId), eq(myLeagueGames.status, 'scheduled'), isNotNull(myLeagueGames.live)))
    if (live) throw new ErrorResponse('Finish the live game before trading.', CODE.BAD_REQUEST)
    for (const [i, item] of pair.entries()) {
      const [row] = await tx.update(myLeagueRosters).set({leagueTeamId: pair[1-i].team})
        .where(and(eq(myLeagueRosters.leagueId, leagueId),eq(myLeagueRosters.leagueTeamId,item.team),eq(myLeagueRosters.leaguePlayerId,item.player))).returning()
      if (!row) throw new ErrorResponse('Rosters changed. Refresh and review the trade.', CODE.BAD_REQUEST)
    }
    for (const {team} of pair) {
      const players = await tx.select({player:myLeaguePlayers}).from(myLeagueRosters)
        .innerJoin(myLeaguePlayers,eq(myLeaguePlayers.id,myLeagueRosters.leaguePlayerId))
        .where(and(eq(myLeagueRosters.leagueId,leagueId),eq(myLeagueRosters.leagueTeamId,team)))
      const roster = players.map(row => row.player)
      const lineup = autoLeagueLineup(roster)
      if (lineupIssues(lineup,roster).length) throw new ErrorResponse('Both teams need a playable lineup.',CODE.BAD_REQUEST)
      await tx.update(myLeagueTeams).set({lineup}).where(and(eq(myLeagueTeams.leagueId,leagueId),eq(myLeagueTeams.id,team)))
    }
  })
  res.send(Resp.Ok({traded:true}))
}))
router.patch('/player/:playerId/appearance', leagueOwner, MyLeagueRosterController.appearance)
router.patch('/player/:playerId/portrait', leagueOwner, MyLeagueRosterController.portrait)

router
    .route(PATH_PARAM.ROOT)
    .get(protect, MyLeagueRosterController.list)

router
    .route(combinePathParam(PATH_PARAM.MY_LEAGUE_ROSTER_ID))
    .get(protect, MyLeagueRosterController.get)
    .delete(protect, MyLeagueRosterController.removeRoster)

router.get(combinePathParam(PATH_PARAM.MY_LEAGUE_TEAM_ID, PATH_PARAM.PLAYER), protect, MyLeagueRosterController.listRosterPlayerAll)

/**
 * @path {apiURL}/myleague/{:myLeagueId}/roster/...
 */
export default router
