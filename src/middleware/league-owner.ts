import { and, eq } from 'drizzle-orm'
import { db } from 'gameover'
import { myLeagues, myLeagueMembership } from '../db/schema'
import { asyncHandler, ErrorResponse } from 'middleware'
import { CODE, RESPONSE } from 'constant'

export const leagueOwner = asyncHandler(async (req, _res, next) => {
  const [league] = await db.select({ ownerUserId: myLeagues.ownerUserId }).from(myLeagues).where(eq(myLeagues.id, req.params.myLeagueId))
  if (!league) throw new ErrorResponse(RESPONSE.ERROR[404], CODE.NOT_FOUND)
  if (!req.user || (req.user.role !== 'admin' && league.ownerUserId !== req.user.id)) {
    throw new ErrorResponse(RESPONSE.ERROR[403], CODE.FORBIDDEN)
  }
  next()
})

export const leagueMember = asyncHandler(async (req, _res, next) => {
  const [league] = await db.select({ ownerUserId: myLeagues.ownerUserId }).from(myLeagues).where(eq(myLeagues.id, req.params.myLeagueId))
  if (!league) throw new ErrorResponse(RESPONSE.ERROR[404], CODE.NOT_FOUND)
  if (!req.user) throw new ErrorResponse(RESPONSE.ERROR[401], CODE.UNAUTHORIZED)
  if (req.user.role === 'admin' || league.ownerUserId === req.user.id) return next()
  const [member] = await db.select({ status: myLeagueMembership.status }).from(myLeagueMembership).where(and(
    eq(myLeagueMembership.leagueId, req.params.myLeagueId), eq(myLeagueMembership.userId, req.user.id)
  ))
  if (member?.status !== 'accepted') throw new ErrorResponse(RESPONSE.ERROR[403], CODE.FORBIDDEN)
  next()
})
