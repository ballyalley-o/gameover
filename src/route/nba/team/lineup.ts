import { Router } from 'express'
import { combinePathParam, PATH_PARAM } from 'config/dir'
import { LineupController } from 'controller/nba'
import { protect, authorize } from 'middleware'

const router = Router({ mergeParams: true })
router.use(protect, authorize('admin'))

router.route(PATH_PARAM.ROOT)
  .post(LineupController.create)

router.route(combinePathParam(':id'))
  .get(LineupController.get)
  .put(LineupController.update)

router.route(combinePathParam(':id', 'metric'))
  .post(LineupController.computeMetric)

/**
 * @path {apiURL}/nba/team/lineup
 */
export default router
