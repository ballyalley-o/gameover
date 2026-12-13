import { Router } from 'express'
import { combinePathParam, PATH_PARAM } from 'config/dir'
import { UserController } from 'controller'
import { users } from 'db/schema'
import { userSelect } from 'db/select'
import { advanceResult } from 'middleware'
import { authorize, protect } from 'middleware'

const router = Router({ mergeParams: true })

router.route(PATH_PARAM.ROOT)
    .get(protect, authorize('admin'), advanceResult(users, { select: userSelect, includeTotal: false }), UserController.getUserAll)
    .post(protect, authorize('admin'), UserController.createUser)

router.route(combinePathParam(':id'))
    .get(protect, authorize('admin'), UserController.getUser)
    .put(protect, authorize('admin'), UserController.updateUser)
    .delete(protect, authorize('admin'), UserController.removeUser)

/**
 * @path {apiURL}/auth/user
 */
export default router
