import { Router }             from 'express'
import { PATH_PARAM }         from 'config/dir'
import { GameController }     from 'controller'
import { protect, authorize } from 'middleware'

const router = Router({ mergeParams: true })

router.post(PATH_PARAM.ROOT, protect, authorize('admin'), GameController.simulate)

/**
 * @path {apiURL}/nba/game/sim
 */
export default router
