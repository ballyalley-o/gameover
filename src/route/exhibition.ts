import { Router, type Request, type Application } from 'express'
import { z } from 'zod'
import { protect, asyncHandler } from 'middleware'
import { CODE, Resp } from 'constant'
import { Service } from 'controller'
import { combine } from 'utility'
import { exhibitionSchema } from '../service/exhibition-model'
import { exhibitionService as games } from '../service/exhibition.service'

const router = Router()
router.use(protect)
const handle = (fn: (req: Request) => Promise<unknown>) =>
  asyncHandler(async (req, res) => {
    try {
      res.status(CODE.OK).send(Resp.Ok(await fn(req)))
    } catch (error) {
      Service.catchError(error, 'Exhibition', 'request', res)
    }
  })
const id = (req: Request) => z.string().uuid().parse(req.params.id)
router.get(
  '/',
  handle((req) => games.catalog(req.user.id))
)
router.post(
  '/',
  handle((req) => {
    const { config, instant } = z
      .object({ config: exhibitionSchema, instant: z.boolean() })
      .strict()
      .parse(req.body)
    return games.create(req.user.id, config, instant)
  })
)
router.get(
  '/:id',
  handle((req) => games.get(req.user.id, id(req)))
)
router.post(
  '/:id/advance',
  handle((req) => {
    const { sequence } = z
      .object({ sequence: z.number().int().positive() })
      .strict()
      .parse(req.body)
    return games.advance(req.user.id, id(req), sequence)
  })
)
router.post(
  '/:id/finish',
  handle((req) => {
    z.object({})
      .strict()
      .parse(req.body ?? {})
    return games.advance(req.user.id, id(req), 'finish')
  })
)
export function linkExhibitionRoute(app: Application, apiVer: string) {
  app.use(combine(apiVer, 'exhibition'), router)
}
