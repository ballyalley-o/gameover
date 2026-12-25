import { seasonStatisticsService } from '../../service/myleague/statistics.service'
import { Router, type Request }      from 'express'
import { z }                         from 'zod'
import { protect, asyncHandler }     from 'middleware'
import { Service }                   from 'controller'
import { CODE, Resp }                from 'constant'
import { leagueMember, leagueOwner } from '../../middleware/league-owner'
import { leagueSeasonService }       from '../../service/myleague/season.service'

const router = Router({ mergeParams: true })
router.use(protect, leagueMember)
const handle = (fn: (req: Request) => Promise<unknown>) =>
  asyncHandler(async (req, res) => {
    try {
      z.string().uuid().parse(req.params.myLeagueId)
      res.status(CODE.OK).send(Resp.Ok(await fn(req)))
    } catch (error) {
      Service.catchError(error, 'LeagueSeason', 'request', res)
    }
  })
const gameId = (req: Request) => z.string().uuid().parse(req.params.gameId)
router.get(
  '/',
  handle((req) => leagueSeasonService.get(req.params.myLeagueId, req.user))
)
router.get('/statistics', handle(req => {
  const query = z.object({ throughGame: z.coerce.number().int().positive().optional() }).strict().parse(req.query)
  return seasonStatisticsService.get(req.params.myLeagueId, query.throughGame)
}))
router.get('/award-profiles', handle(req => seasonStatisticsService.profiles(req.params.myLeagueId)))
router.put('/award-profiles/:playerId', leagueOwner, handle(req => {
  const playerId = z.string().uuid().parse(req.params.playerId)
  const average = z.number().finite().min(0).max(200)
  const profile = z.object({
    experience: z.number().int().min(0).max(50).nullable(),
    previous: z.object({ games: z.number().int().min(1).max(200), points: average, rebounds: average, assists: average, steals: average, blocks: average, turnovers: average }).strict().nullable(),
  }).strict().parse(req.body)
  return seasonStatisticsService.profile(req.params.myLeagueId, playerId, profile)
}))
router.post(
  '/schedule',
  leagueOwner,
  handle((req) => {
    const input = z
      .object({ legs: z.union([z.literal(1), z.literal(2)]).default(2) })
      .strict()
      .parse(req.body ?? {})
    return leagueSeasonService.create(
      req.params.myLeagueId,
      req.user,
      input.legs
    )
  })
)
router.get(
  '/games/:gameId',
  handle((req) =>
    leagueSeasonService.game(req.params.myLeagueId, gameId(req), req.user)
  )
)
router.post(
  '/games/:gameId/play',
  leagueOwner,
  handle((req) =>
    leagueSeasonService.play(req.params.myLeagueId, gameId(req), req.user)
  )
)
router.post(
  '/games/:gameId/advance',
  leagueOwner,
  handle((req) => {
    const { sequence } = z
      .object({ sequence: z.number().int().positive() })
      .strict()
      .parse(req.body)
    return leagueSeasonService.play(
      req.params.myLeagueId,
      gameId(req),
      req.user,
      sequence
    )
  })
)
router.post(
  '/games/:gameId/finish',
  leagueOwner,
  handle((req) => {
    z.object({})
      .strict()
      .parse(req.body ?? {})
    return leagueSeasonService.play(
      req.params.myLeagueId,
      gameId(req),
      req.user,
      'finish'
    )
  })
)
export default router
