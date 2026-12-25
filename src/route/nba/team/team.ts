import { Router }                       from 'express'
import { TeamController }               from 'controller'
import { combinePathParam, PATH_PARAM } from 'config/dir'
import { protect, authorize }           from 'middleware'

const router = Router({ mergeParams: true })

router.route(PATH_PARAM.ROOT)
  .get(protect, TeamController.list)
  .post(protect, authorize('admin'), TeamController.create)
  .delete(protect, authorize('admin'), TeamController.deleteTeamAll)

router
  .post(combinePathParam('create-lite'), protect, authorize('admin'), TeamController.createLite)
  .put(combinePathParam('contract', 'seed'), protect, authorize('admin'), TeamController.seedTeamAllContract)

router.route(combinePathParam(':teamId'))
  .get(protect, TeamController.get)
  .put(protect, authorize('admin'),TeamController.update)


/**
 * @path {apiURL}/nba/team
 */
export default router
