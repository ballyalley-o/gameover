import { Router, type Request }      from 'express'
import { z }                         from 'zod'
import { protect, asyncHandler }     from 'middleware'
import { Service }                   from 'controller'
import { CODE, Resp }                from 'constant'
import { leagueMember, leagueOwner } from '../../middleware/league-owner'
import { leagueLineupService }       from '../../service/myleague/lineup.service'
import { leagueLineupSchema }        from '../../service/myleague/lineup-model'

const router = Router({ mergeParams: true })
router.use(protect, leagueMember)
const handle = (fn: (req: Request) => Promise<unknown>) => asyncHandler(async (req, res) => {
  try { res.status(CODE.OK).send(Resp.Ok(await fn(req))) }
  catch (error) { Service.catchError(error, 'LeagueLineup', 'request', res) }
})
const ids = (req: Request) => z.object({ myLeagueId: z.string().uuid(), teamId: z.string().uuid() }).parse(req.params)
router.post('/cpu/auto', leagueOwner, handle(req => leagueLineupService.prepareCpu(req.params.myLeagueId, req.user)))
router.get('/:teamId', handle(req => { const p = ids(req); return leagueLineupService.get(p.myLeagueId, p.teamId) }))
router.put('/:teamId', handle(req => { const p = ids(req); const input = z.object({ lineup: leagueLineupSchema }).strict().parse(req.body); return leagueLineupService.save(p.myLeagueId, p.teamId, req.user, input.lineup) }))
router.post('/:teamId/auto', handle(req => { const p = ids(req); return leagueLineupService.save(p.myLeagueId, p.teamId, req.user) }))
export default router
