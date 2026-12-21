import { playerAppearanceSchema } from '../../security/player-appearance'
import { Request, Response } from 'express'
import { z } from 'zod'
import { Service } from 'controller'
import { transl } from 'utility'
import { ErrorResponse } from 'middleware'
import { CODE, Resp, RESPONSE } from 'constant'
import { myLeagueRosterService, myLeagueTeamService } from 'service/myleague'

const TAG = 'MyLeagueRoster.Controller'
export class MyLeagueRosterController {
  static async appearance(req: Request, res: Response) {
    try {
      const input = z.object({ appearance: playerAppearanceSchema.nullable() }).strict().parse(req.body)
      const result = await myLeagueRosterService.setAppearance(req.params.myLeagueId, req.params.playerId, input.appearance)
      res.status(CODE.OK).send(Resp.Ok(result))
    } catch (error) { Service.catchError(error, TAG, 'appearance', res) }
  }
  static async portrait(req: Request, res: Response) {
    try {
      const input = z.object({ photoUrl: z.url().refine(value => {
        const url = new URL(value)
        return url.protocol === 'https:' && !url.username && !url.password
      }, 'Use an HTTPS image URL').nullable() }).strict().parse(req.body)
      const result = await myLeagueRosterService.setPortrait(req.params.myLeagueId, req.params.playerId, input.photoUrl)
      res.status(CODE.OK).send(Resp.Ok(result))
    } catch (error) { Service.catchError(error, TAG, 'portrait', res) }
  }
  static async list(req: Request, res: Response): Promise<void> {
    try {
      const userId = Service.getAuthUserId(req)
      const { myLeagueId } = req.params
      const user = await Service.getAuthUser(userId ?? '')

      if (!user) throw new ErrorResponse(RESPONSE.ERROR[404], CODE.NOT_FOUND)
      const myLeagueRosterAll = await myLeagueRosterService.list(myLeagueId, user)
      res.status(CODE.OK).send(Resp.Ok(myLeagueRosterAll, myLeagueRosterAll?.length))
    } catch (error) {
      Service.catchError(error, TAG, 'list', res)
    }
  }

  static async listRosterPlayerAll(req: Request, res: Response): Promise<void> {
    try {
      const { myLeagueId, myLeagueTeamId } = req.params

      const rosters = await myLeagueRosterService.listRosterPlayerAll(myLeagueId, myLeagueTeamId)
      res.status(CODE.OK).send(Resp.Ok(rosters, rosters?.length))
    } catch (error) {
      Service.catchError(error, TAG, 'listRosterPlayerAll', res)
    }
  }

  static async get(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user.id) {
        return Service.invalid(RESPONSE.ERROR[401], CODE.FORBIDDEN)
      }
      const { myLeagueId, myLeagueRosterId } = req.params

      if (!myLeagueId || !myLeagueRosterId) {
        throw new ErrorResponse(transl('error.no_id'), CODE.BAD_REQUEST)
      }

      const myLeagueRoster = await myLeagueRosterService.get(myLeagueId, myLeagueRosterId)
      res.status(CODE.OK).send(Resp.Ok(myLeagueRoster))
    } catch (error) {
      Service.catchError(error, TAG, 'get', res)
    }
  }

  static async removeRoster(req: Request, res: Response): Promise<void> {
    try {
      const actorUser = req.user
      const { myLeagueId, myLeagueRosterId } = req.params

      if (!actorUser) {
        throw new ErrorResponse(transl('error.user_not_found'), CODE.NOT_FOUND)
      }

      const removedRoster = await myLeagueRosterService.removeRoster(myLeagueId, myLeagueRosterId, actorUser)
      res.status(CODE.NO_CONTENT).send(Resp.Ok(removedRoster, 0, RESPONSE.SUCCESS.DELETED))
    } catch (error) {
      Service.catchError(error, TAG, 'removeRoster', res)
    }
  }
}
