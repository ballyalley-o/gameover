/// <reference types="jest" />
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import cookieParser from 'cookie-parser'

jest.mock('gameover', () => ({ GLOBAL: { JWT_SECRET: 'unit-secret', COOKIE: { NAME: 'session' }, STAGE: 'test' }, db: { select: jest.fn() } }))
jest.mock('config/dir', () => require('../../config/dir/path'))
jest.mock('controller', () => {
  const handler = (_req: unknown, res: any) => res.json({ reached: true })
  return { GameController: { simulate: handler }, UserController: { getUserAll: handler, createUser: handler, getUser: handler, updateUser: handler, removeUser: handler },
    TradeController: { preview: handler, execute: handler, suggest: handler, history: handler, resetHistory: handler },
    MyLeagueController: { memberships: handler, getMyLeagueAll: handler, list: handler, create: handler, deleteAll: handler, get: handler, updateMyLeague: handler, removeMyLeagueById: handler, draft: handler } }
})
jest.mock('controller/nba', () => {
  const handler = (_req: unknown, res: any) => res.json({ reached: true })
  return { LineupController: { create: handler, get: handler, update: handler, computeMetric: handler } }
})
import { db } from 'gameover'
import { errorHandler } from '../../middleware/error'
import userRoute from '../../route/auth/user'
import simRoute from '../../route/nba/game/sim'
import lineupRoute from '../../route/nba/team/lineup'
import tradeRoute from '../../route/nba/trade/trade'
import leagueRoute from '../../route/myleague/myleague'
const app = express()
app.use(express.json())
app.use(cookieParser())
app.use('/user', userRoute)
app.use('/sim', simRoute)
app.use('/lineup', lineupRoute)
app.use('/trade', tradeRoute)
app.use('/league', leagueRoute)
app.use(errorHandler)
const token = jwt.sign({ id: '00000000-0000-0000-0000-000000000001' }, 'unit-secret')
const query = (rows: unknown[]) => ({ from: () => ({ where: () => Promise.resolve(rows) }) })
beforeEach(() => { (db.select as jest.Mock).mockReset() })
it.each(['get', 'put', 'delete'])('rejects anonymous %s access to individual users without querying persistence', async method => {
  const res = await (request(app) as any)[method]('/user/00000000-0000-0000-0000-000000000002')
  expect(res.status).toBe(401)
  expect(db.select).not.toHaveBeenCalled()
})
it.each(['get', 'put', 'delete'])('rejects non-admin %s access to individual users', async method => {
  (db.select as jest.Mock).mockReturnValue(query([{ id: 'actor', role: 'user' }]))
  expect((await (request(app) as any)[method]('/user/target').set('Authorization', `Bearer ${token}`)).status).toBe(403)
})
it('allows an authenticated admin through user protection', async () => {
  (db.select as jest.Mock).mockReturnValue(query([{ id: 'actor', role: 'admin' }]))
  expect((await request(app).get('/user/target').set('Authorization', `Bearer ${token}`)).body).toEqual({ reached: true })
})
it('rejects anonymous and non-admin shared trade execution', async () => {
  expect((await request(app).post('/trade/execute')).status).toBe(401)
  ;(db.select as jest.Mock).mockReturnValue(query([{ id: 'actor', role: 'user' }]))
  expect((await request(app).post('/trade/execute').set('Authorization', `Bearer ${token}`)).status).toBe(403)
})
it('rejects a league draft by an unrelated authenticated user', async () => {
  (db.select as jest.Mock).mockReturnValueOnce(query([{ id: 'actor', role: 'user' }])).mockReturnValueOnce(query([{ ownerUserId: 'someone-else' }]))
  expect((await request(app).post('/league/target/draft').set('Authorization', `Bearer ${token}`)).status).toBe(403)
})
it('allows the target league owner to draft', async () => {
  (db.select as jest.Mock).mockReturnValueOnce(query([{ id: 'actor', role: 'user' }])).mockReturnValueOnce(query([{ ownerUserId: 'actor' }]))
  expect((await request(app).post('/league/target/draft').set('Authorization', `Bearer ${token}`)).body).toEqual({ reached: true })
})
it('turns invalid and expired JWTs into 401', async () => {
  for (const bad of ['invalid', jwt.sign({ id: 'actor' }, 'unit-secret', { expiresIn: -1 })]) {
    expect((await request(app).get('/user/target').set('Authorization', `Bearer ${bad}`)).status).toBe(401)
  }
  expect(db.select).not.toHaveBeenCalled()
})

it('reads the configured cookie name and rejects missing JWT identity before querying', async () => {
  (db.select as jest.Mock).mockReturnValue(query([{ id: 'actor', role: 'admin' }]))
  expect((await request(app).get('/user/target').set('Cookie', `session=${token}`)).status).toBe(200)
  ;(db.select as jest.Mock).mockClear()
  const noIdentity = jwt.sign({}, 'unit-secret')
  expect((await request(app).get('/user/target').set('Authorization', `Bearer ${noIdentity}`)).status).toBe(401)
  expect(db.select).not.toHaveBeenCalled()
})
it('denies private league reads to nonmembers and admits accepted members', async () => {
  (db.select as jest.Mock).mockReturnValueOnce(query([{ id: 'actor', role: 'user' }])).mockReturnValueOnce(query([{ ownerUserId: 'owner' }])).mockReturnValueOnce(query([]))
  expect((await request(app).get('/league/target').set('Authorization', `Bearer ${token}`)).status).toBe(403)
  ;(db.select as jest.Mock).mockReturnValueOnce(query([{ id: 'actor', role: 'user' }])).mockReturnValueOnce(query([{ ownerUserId: 'owner' }])).mockReturnValueOnce(query([{ status: 'accepted' }]))
  expect((await request(app).get('/league/target').set('Authorization', `Bearer ${token}`)).status).toBe(200)
})

it.each(['/sim', '/lineup'])('restricts shared dataset mutations at %s to admins', async path => {
  expect((await request(app).post(path)).status).toBe(401)
  ;(db.select as jest.Mock).mockReturnValue(query([{ id: 'actor', role: 'user' }]))
  expect((await request(app).post(path).set('Authorization', `Bearer ${token}`)).status).toBe(403)
  ;(db.select as jest.Mock).mockReturnValue(query([{ id: 'actor', role: 'admin' }]))
  expect((await request(app).post(path).set('Authorization', `Bearer ${token}`)).body).toEqual({ reached: true })
})
