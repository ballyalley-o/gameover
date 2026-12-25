import { Router }                       from 'express'
import { MyLeagueController }           from 'controller'
import { combinePathParam, PATH_PARAM } from 'config/dir'
import { authorize, protect }           from 'middleware'
import { leagueOwner, leagueMember }    from '../../middleware/league-owner'

const router = Router({ mergeParams: true })

router.get('/membership/self', protect, MyLeagueController.memberships)

router
    .route(PATH_PARAM.ROOT)
    .get(protect, MyLeagueController.list)
    .post(protect, MyLeagueController.create)
    .delete(protect, authorize('admin'), MyLeagueController.deleteAll)

router
    .route(combinePathParam(PATH_PARAM.MY_LEAGUE_ID))
    .get(protect, leagueMember, MyLeagueController.get)
    .put(protect, leagueOwner, MyLeagueController.updateMyLeague)
    .delete(protect, MyLeagueController.removeMyLeagueById)

router.post(combinePathParam(PATH_PARAM.MY_LEAGUE_ID, PATH_PARAM.DRAFT), protect, leagueOwner, MyLeagueController.draft)

router.get(combinePathParam(PATH_PARAM.OWNER, PATH_PARAM.ALL), protect, MyLeagueController.getMyLeagueAll)

/**
 * @path {apiURL}/myleague
 */
export default router
