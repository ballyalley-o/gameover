import { seasonStatisticsService } from '../../service/myleague/statistics.service'
import { exhibitionService } from "../../service/exhibition.service"
import { exhibitionSchema } from "../../service/exhibition-model"
import { leagueSeasonService } from '../../service/myleague/season.service'
import { leagueLineupService } from '../../service/myleague/lineup.service'
/// <reference types="jest" />
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { randomUUID } from 'node:crypto'
import { migratePostgres } from '../../db/migrate'
import { and, eq, sql } from 'drizzle-orm'
import express from 'express'
import request from 'supertest'
import { db, pool } from './runtime'
import { users, teams, players, rosters, trades, myLeagues, myLeagueMembership, myLeagueTeams, myLeaguePlayers, myLeagueRosters, myLeagueGames, myLeagueRankings } from '../../db/schema'
import { myLeagueMembershipService } from '../../service/myleague/membership.service'
import { myLeagueTeamService } from '../../service/myleague/myleague.team.service'
import { myLeagueService } from '../../service/myleague/myleague.service'
import { tradeService } from '../../service/nba/trade/trade.service'
import { myLeagueRosterService } from '../../service/myleague/myleague.roster.service'
import { leagueMember } from '../../middleware/league-owner'
import { errorHandler } from '../../middleware/error'

const user = async () => (await db.insert(users).values({ firstname: 'Test', email: `${randomUUID()}@gameover.test` }).returning())[0]
const league = async (owner: string, extra: Partial<typeof myLeagues.$inferInsert> = {}) => (await db.insert(myLeagues).values({ name: randomUUID(), ownerUserId: owner, ...extra }).returning())[0]
const leagueTeam = async (leagueId: string, key: string, ownerUserId?: string) => (await db.insert(myLeagueTeams).values({ leagueId, key, name: key, city: 'Test', ownerUserId }).returning())[0]
const leaguePlayer = async (leagueId: string) => (await db.insert(myLeaguePlayers).values({ leagueId, playerId: randomUUID(), firstname: 'Test', lastname: 'Player', positions: ['PG'], overall: 80 }).returning())[0]
const accepted = async (leagueId: string, userId: string) => db.insert(myLeagueMembership).values({ leagueId, userId, status: 'accepted' })
const settled = async (operations: Promise<unknown>[]) => {
  const result = await Promise.allSettled(operations)
  expect(result.filter(item => item.status === 'fulfilled')).toHaveLength(1)
  expect(result.filter(item => item.status === 'rejected')).toHaveLength(operations.length - 1)
  return result
}
const dbCode = (error: any) => error?.cause?.code || error?.code
const expectDbCode = async (operation: Promise<unknown>, code: string) => {
  try { await operation; throw new Error('Expected database constraint violation') } catch (error) { expect(dbCode(error)).toBe(code) }
}
const draftOptions = { rosterSize: 1, positionTargets: { PG: 1, SG: 0, SF: 0, PF: 0, C: 0 } }

beforeAll(async () => {
  await migratePostgres(pool, './drizzle')
  const actual = await pool.query('select current_database() as name')
  expect(actual.rows[0].name).toMatch(/^gameover_test_/)
})
beforeEach(async () => {
  // The runner owns this fresh database. The global test guard runs before imports.
  await pool.query('TRUNCATE users, teams, players, my_leagues CASCADE')
})
afterAll(async () => { await pool.end() })

it('rolls back league, membership and team creation if a later step fails', async () => {
  const owner = await user()
  const name = randomUUID()
  const [base] = await db.insert(teams).values({ teamId: randomUUID(), key: 'BAS', name: 'Base', city: 'Test', headcoach: 'Coach' }).returning()
  // Failure occurs at the player insert, after league, owner membership and teams were inserted.
  await pool.query(`CREATE FUNCTION reject_test_players() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected player import failure'; END $$`)
  await pool.query('CREATE TRIGGER fail_player_import BEFORE INSERT ON my_league_players FOR EACH STATEMENT EXECUTE FUNCTION reject_test_players()')
  await db.insert(players).values({ playerId: randomUUID(), firstname: 'Player', lastname: 'One', positions: ['PG'] })
  try {
    await expect(myLeagueService.create({ name, ownerUserId: owner.id, ownerTeam: { teamId: base.teamId }, maxUser: 1 })).rejects.toThrow()
    expect(await db.select().from(myLeagues).where(eq(myLeagues.name, name))).toHaveLength(0)
    expect(await db.select().from(myLeagueMembership)).toHaveLength(0)
    expect(await db.select().from(myLeagueTeams)).toHaveLength(0)
    expect(await db.select().from(teams)).toHaveLength(1)
  } finally {
    await pool.query('DROP TRIGGER fail_player_import ON my_league_players')
    await pool.query('DROP FUNCTION reject_test_players()')
  }
})

it('persists capacity during league creation and rejects invalid capacity before writes', async () => {
  const owner = await user()
  await db.insert(teams).values([{ teamId: randomUUID(), key: 'BAS', name: 'Base', city: 'Test', headcoach: 'Coach' }, { teamId: randomUUID(), key: 'TWO', name: 'Other', city: 'Test', headcoach: 'Coach' }])
  await db.insert(players).values({ playerId: randomUUID(), firstname: 'Test', lastname: 'Player', positions: ['PG'] })
  const created = await myLeagueService.create({ name: randomUUID(), ownerUserId: owner.id, maxUser: 2 })
  expect(created.league.maxUser).toBe(2)
  await expect(myLeagueService.create({ name: randomUUID(), ownerUserId: owner.id, maxUser: 0 })).rejects.toMatchObject({ code: 400 })
})

it('accepts only one of two simultaneous requests for the last membership slot', async () => {
  const [owner, first, second] = await Promise.all([user(), user(), user()])
  const game = await league(owner.id, { maxUser: 2, draftStartAt: new Date(Date.now() + 600000), seasonStartAt: new Date(Date.now() + 1200000) })
  await accepted(game.id, owner.id)
  const invites = await db.insert(myLeagueMembership).values([first, second].map(member => ({ leagueId: game.id, userId: member.id, source: 'invite' as const, status: 'pending' as const, expiresAt: game.draftStartAt }))).returning()
  await settled(invites.map(invite => myLeagueMembershipService.respond(game.id, invite.id, invite.userId, 'accept')))
  const members = await db.select().from(myLeagueMembership).where(and(eq(myLeagueMembership.leagueId, game.id), eq(myLeagueMembership.status, 'accepted')))
  expect(members).toHaveLength(2)
  const pending = await db.select().from(myLeagueMembership).where(eq(myLeagueMembership.status, 'pending'))
  expect(pending).toHaveLength(1)
  await expect(myLeagueMembershipService.respond(game.id, pending[0].id, pending[0].userId, 'decline')).resolves.toMatchObject({ status: 'declined' })
})

it('allows only one response to the same invitation and rejects acceptance after draft starts', async () => {
  const [owner, member] = await Promise.all([user(), user()])
  const game = await league(owner.id)
  const [invite] = await db.insert(myLeagueMembership).values({ leagueId: game.id, userId: member.id, source: 'invite', status: 'pending' }).returning()
  await settled([myLeagueMembershipService.respond(game.id, invite.id, member.id, 'accept'), myLeagueMembershipService.respond(game.id, invite.id, member.id, 'accept')])
  await db.update(myLeagueMembership).set({ status: 'pending' }).where(eq(myLeagueMembership.id, invite.id))
  await db.update(myLeagues).set({ status: 'locked' }).where(eq(myLeagues.id, game.id))
  await expect(myLeagueMembershipService.respond(game.id, invite.id, member.id, 'accept')).rejects.toMatchObject({ code: 409 })
})

it('does not lower capacity below existing accepted members', async () => {
  const [owner, member] = await Promise.all([user(), user()])
  const game = await league(owner.id, { maxUser: 3 })
  await accepted(game.id, owner.id); await accepted(game.id, member.id)
  await expect(myLeagueService.updateMyLeague(game.id, { maxUser: 1 })).rejects.toMatchObject({ code: 409 })
  expect((await db.select().from(myLeagues).where(eq(myLeagues.id, game.id)))[0].maxUser).toBe(3)
})

it('allows only one of two team selections by the same member and enforces uniqueness for direct writes', async () => {
  const member = await user()
  const game = await league(member.id)
  await accepted(game.id, member.id)
  const [a, b] = await Promise.all([leagueTeam(game.id, 'AAA'), leagueTeam(game.id, 'BBB')])
  await settled([myLeagueTeamService.selectTeam(game.id, member.id, a.key, a.id), myLeagueTeamService.selectTeam(game.id, member.id, b.key, b.id)])
  const owned = await db.select().from(myLeagueTeams).where(eq(myLeagueTeams.ownerUserId, member.id))
  expect(owned).toHaveLength(1)
  const other = owned[0].id === a.id ? b : a
  await expectDbCode(db.update(myLeagueTeams).set({ ownerUserId: member.id }).where(eq(myLeagueTeams.id, other.id)), '23505')
})

it('allows only one member to claim an available team', async () => {
  const [owner, first, second] = await Promise.all([user(), user(), user()])
  const game = await league(owner.id)
  await accepted(game.id, first.id); await accepted(game.id, second.id)
  const team = await leagueTeam(game.id, 'AAA')
  await settled([myLeagueTeamService.selectTeam(game.id, first.id, team.key, team.id), myLeagueTeamService.selectTeam(game.id, second.id, team.key, team.id)])
  expect((await db.select().from(myLeagueTeams).where(eq(myLeagueTeams.id, team.id)))[0].ownerUserId).toBeTruthy()
})

it('runs only one concurrent draft and preserves the original picks on retry', async () => {
  const owner = await user()
  const game = await league(owner.id)
  await leagueTeam(game.id, 'AAA'); await leagueTeam(game.id, 'BBB')
  await leaguePlayer(game.id); await leaguePlayer(game.id)
  await settled([myLeagueService.draft(game.id, draftOptions), myLeagueService.draft(game.id, draftOptions)])
  const before = await db.select().from(myLeagueRosters).where(eq(myLeagueRosters.leagueId, game.id)).orderBy(myLeagueRosters.id)
  expect(before).toHaveLength(2)
  expect(new Set(before.map(row => row.leaguePlayerId)).size).toBe(2)
  await expect(myLeagueService.draft(game.id, draftOptions)).rejects.toMatchObject({ code: 409 })
  expect(await db.select().from(myLeagueRosters).where(eq(myLeagueRosters.leagueId, game.id)).orderBy(myLeagueRosters.id)).toEqual(before)
})

it('rejects a premature draft and rolls back all picks when draft writing fails', async () => {
  const owner = await user()
  const game = await league(owner.id, { draftStartAt: new Date(Date.now() + 600000) })
  await leagueTeam(game.id, 'AAA'); await leaguePlayer(game.id)
  await expect(myLeagueService.draft(game.id, draftOptions)).rejects.toMatchObject({ code: 409 })
  await db.update(myLeagues).set({ draftStartAt: null }).where(eq(myLeagues.id, game.id))
  await pool.query(`CREATE FUNCTION reject_test_draft() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected draft status failure'; END $$`)
  await pool.query('CREATE TRIGGER fail_draft_status BEFORE UPDATE ON my_leagues FOR EACH ROW EXECUTE FUNCTION reject_test_draft()')
  try {
    await expect(myLeagueService.draft(game.id, draftOptions)).rejects.toThrow()
    expect(await db.select().from(myLeagueRosters)).toHaveLength(0)
    expect((await db.select().from(myLeagues).where(eq(myLeagues.id, game.id)))[0].status).toBe('pending')
  } finally {
    await pool.query('DROP TRIGGER fail_draft_status ON my_leagues'); await pool.query('DROP FUNCTION reject_test_draft()')
  }
})

it('scopes team/roster queries and prevents cross-league roster references', async () => {
  const owner = await user()
  const [a, b] = await Promise.all([league(owner.id), league(owner.id)])
  const teamA = await leagueTeam(a.id, 'AAA'); const teamB = await leagueTeam(b.id, 'BBB')
  const playerA = await leaguePlayer(a.id); const playerB = await leaguePlayer(b.id)
  await db.insert(myLeagueRosters).values([{ leagueId: a.id, leagueTeamId: teamA.id, leaguePlayerId: playerA.id }, { leagueId: b.id, leagueTeamId: teamB.id, leaguePlayerId: playerB.id }])
  const actor = { id: owner.id, role: 'user' as const }
  expect((await myLeagueTeamService.list(a.id, actor))!.map(row => row.id)).toEqual([teamA.id])
  expect((await myLeagueRosterService.list(a.id, actor))!.map(row => row.leaguePlayerId)).toEqual([playerA.id])
  const unrosteredA = await leaguePlayer(a.id)
  await expectDbCode(db.insert(myLeagueRosters).values({ leagueId: a.id, leagueTeamId: teamB.id, leaguePlayerId: unrosteredA.id }), '23503')
  await expectDbCode(db.insert(myLeagueRosters).values({ leagueId: a.id, leagueTeamId: teamA.id, leaguePlayerId: playerB.id }), '23503')
})

it('checks real membership records before permitting a private-league request', async () => {
  const [owner, outsider] = await Promise.all([user(), user()])
  const game = await league(owner.id)
  const app = express()
  app.use((req, _res, next) => { req.user = { id: outsider.id, role: 'user' }; next() })
  app.get('/league/:myLeagueId', leagueMember, (_req, res) => { res.json({ ok: true }) })
  app.use(errorHandler)
  expect((await request(app).get(`/league/${game.id}`)).status).toBe(403)
  await accepted(game.id, outsider.id)
  expect((await request(app).get(`/league/${game.id}`)).status).toBe(200)
})

const tradeFixture = async () => {
  const [from, to] = await db.insert(teams).values([
    { teamId: randomUUID(), key: 'AAA', name: 'A', city: 'Test', headcoach: 'Coach', exceptionBudget: 1_000_000 },
    { teamId: randomUUID(), key: 'BBB', name: 'B', city: 'Test', headcoach: 'Coach', exceptionBudget: 0 },
  ]).returning()
  const people = await db.insert(players).values([0, 1, 2, 3].map(() => ({ playerId: randomUUID(), firstname: 'Test', lastname: 'Player', positions: ['PG'] as PlayerPositionType[] }))).returning()
  await db.insert(rosters).values(people.map((person, i) => ({ playerId: person.id, inTeamId: i < 2 ? from.id : to.id, salary: i < 2 ? 1_000_000 : 2_500_000 })))
  return { from, to, people, payload: { fromTeamId: from.id, toTeamId: to.id, outgoingIds: [people[0].id], incomingIds: [people[2].id] } }
}

it('revalidates concurrent trades against the latest exception budget', async () => {
  const { from, to, people, payload } = await tradeFixture()
  const second = { ...payload, outgoingIds: [people[1].id], incomingIds: [people[3].id] }
  expect((await tradeService.preview(payload)).valid).toBe(true)
  expect((await tradeService.preview(second)).valid).toBe(true)
  await settled([tradeService.execute(payload), tradeService.execute(second)])
  expect(await db.select().from(trades)).toHaveLength(1)
  const [after] = await db.select().from(teams).where(eq(teams.id, from.id))
  expect(after.exceptionBudget).toBe(350000)
  expect(await db.select().from(rosters).where(eq(rosters.inTeamId, from.id))).toHaveLength(2)
  expect(await db.select().from(rosters).where(eq(rosters.inTeamId, to.id))).toHaveLength(2)
})

it('executes a repeated player transfer only once', async () => {
  const { payload } = await tradeFixture()
  await settled([tradeService.execute(payload), tradeService.execute(payload)])
  expect(await db.select().from(trades)).toHaveLength(1)
})

it('rolls back roster movement and budget spending when history insertion fails', async () => {
  const { from, payload } = await tradeFixture()
  const before = await db.select().from(rosters).orderBy(rosters.id)
  await pool.query(`CREATE FUNCTION reject_test_trade() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected trade history failure'; END $$`)
  await pool.query('CREATE TRIGGER fail_trade_history BEFORE INSERT ON trades FOR EACH STATEMENT EXECUTE FUNCTION reject_test_trade()')
  try {
    await expect(tradeService.execute(payload)).rejects.toThrow()
    expect(await db.select().from(rosters).orderBy(rosters.id)).toEqual(before)
    expect((await db.select().from(teams).where(eq(teams.id, from.id)))[0].exceptionBudget).toBe(1_000_000)
    expect(await db.select().from(trades)).toHaveLength(0)
  } finally {
    await pool.query('DROP TRIGGER fail_trade_history ON trades'); await pool.query('DROP FUNCTION reject_test_trade()')
  }
})

it('rejects same-team, empty and duplicate-player trades before mutation', async () => {
  const { payload } = await tradeFixture()
  for (const invalid of [
    { ...payload, toTeamId: payload.fromTeamId },
    { ...payload, incomingIds: [], outgoingIds: [] },
    { ...payload, outgoingIds: [...payload.outgoingIds, ...payload.outgoingIds] },
    { ...payload, incomingIds: payload.outgoingIds },
  ]) await expect(tradeService.execute(invalid)).rejects.toMatchObject({ code: 400 })
  expect(await db.select().from(trades)).toHaveLength(0)
})

it('serializes a capacity reduction against accepting the last pending member', async () => {
  const [owner, member] = await Promise.all([user(), user()])
  const game = await league(owner.id, { maxUser: 2 })
  await accepted(game.id, owner.id)
  const [invite] = await db.insert(myLeagueMembership).values({ leagueId: game.id, userId: member.id, source: 'invite', status: 'pending' }).returning()
  await settled([myLeagueMembershipService.respond(game.id, invite.id, member.id, 'accept'), myLeagueService.updateMyLeague(game.id, { maxUser: 1 })])
  const [after] = await db.select().from(myLeagues).where(eq(myLeagues.id, game.id))
  const members = await db.select().from(myLeagueMembership).where(and(eq(myLeagueMembership.leagueId, game.id), eq(myLeagueMembership.status, 'accepted')))
  expect(members.length).toBeLessThanOrEqual(after.maxUser!)
})

it('does not change rosters, budgets or history for a hard-cap rejection', async () => {
  const { from, payload } = await tradeFixture()
  await db.update(teams).set({ hardCapActive: true, salaryCap: 2_000_000 }).where(eq(teams.id, from.id))
  const before = await db.select().from(rosters).orderBy(rosters.id)
  await expect(tradeService.execute(payload)).rejects.toMatchObject({ code: 409 })
  expect(await db.select().from(rosters).orderBy(rosters.id)).toEqual(before)
  expect((await db.select().from(teams).where(eq(teams.id, from.id)))[0].exceptionBudget).toBe(1_000_000)
  expect(await db.select().from(trades)).toHaveLength(0)
})

it('serializes simultaneous history resets so exceptions are refunded only once', async () => {
  const { from, payload } = await tradeFixture()
  const original = await db.select({ playerId: rosters.playerId, teamId: rosters.inTeamId }).from(rosters).orderBy(rosters.playerId)
  await tradeService.execute(payload)
  const results = await Promise.all([tradeService.resetHistory(), tradeService.resetHistory()])
  expect(results.reduce((total, result) => total + result.deleted, 0)).toBe(1)
  expect(await db.select({ playerId: rosters.playerId, teamId: rosters.inTeamId }).from(rosters).orderBy(rosters.playerId)).toEqual(original)
  expect((await db.select().from(teams).where(eq(teams.id, from.id)))[0].exceptionBudget).toBe(1_000_000)
  expect(await db.select().from(trades)).toHaveLength(0)
})

it('replays migration setup concurrently without applying anything twice', async () => {
  const before = await pool.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')
  await Promise.all([migratePostgres(pool, './drizzle'), migratePostgres(pool, './drizzle')])
  const after = await pool.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')
  expect(after.rows[0].count).toBe(readMigrationFiles({ migrationsFolder: './drizzle' }).length)
  expect(after.rows).toEqual(before.rows)
})

it('does not reopen drafting or team selection by moving dates after a completed draft', async () => {
  const owner = await user()
  const game = await league(owner.id)
  const team = await leagueTeam(game.id, 'AAA')
  await leaguePlayer(game.id)
  await myLeagueService.draft(game.id, draftOptions)
  await myLeagueService.updateMyLeague(game.id, { draftStartAt: new Date(Date.now() + 600000), seasonStartAt: new Date(Date.now() + 1200000) })
  expect((await db.select().from(myLeagues).where(eq(myLeagues.id, game.id)))[0].status).toBe('locked')
  await accepted(game.id, owner.id)
  await expect(myLeagueTeamService.selectTeam(game.id, owner.id, team.key, team.id)).rejects.toMatchObject({ code: 409 })
})

it('refuses changed migration SQL before advancing the migration ledger', async () => {
  const before = await pool.query('SELECT id, hash FROM drizzle.__drizzle_migrations ORDER BY id LIMIT 1')
  await pool.query('UPDATE drizzle.__drizzle_migrations SET hash = $1 WHERE id = $2', ['changed-checksum', before.rows[0].id])
  try {
    await expect(migratePostgres(pool, './drizzle')).rejects.toThrow('checksum differs')
    const count = await pool.query('SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations')
    expect(count.rows[0].count).toBe(readMigrationFiles({ migrationsFolder: './drizzle' }).length)
  } finally {
    await pool.query('UPDATE drizzle.__drizzle_migrations SET hash = $1 WHERE id = $2', [before.rows[0].hash, before.rows[0].id])
  }
})

it('discovers accepted private leagues without disclosing other users memberships', async () => {
  const [owner, member, outsider] = await Promise.all([user(), user(), user()])
  const game = await league(owner.id, { isPrivate: true })
  await accepted(game.id, member.id)
  const visible = await myLeagueService.list({ id: member.id, role: 'user' })
  expect(visible.some(row => row.id === game.id)).toBe(true)
  const hidden = await myLeagueService.list({ id: outsider.id, role: 'user' })
  expect(hidden.some(row => row.id === game.id)).toBe(false)
  expect((await myLeagueMembershipService.self(member.id)).map(row => row.leagueId)).toEqual([game.id])
  expect(await myLeagueMembershipService.self(outsider.id)).toHaveLength(0)
})

it('starts an explicitly requested early draft and expires outstanding invitations atomically', async () => {
  const [owner, invited] = await Promise.all([user(), user()])
  const game = await league(owner.id, { draftStartAt: new Date(Date.now() + 600000), seasonStartAt: new Date(Date.now() + 1200000) })
  await leagueTeam(game.id, 'AAA')
  await leaguePlayer(game.id)
  const [invite] = await db.insert(myLeagueMembership).values({ leagueId: game.id, userId: invited.id, status: 'pending', source: 'invite', expiresAt: game.draftStartAt }).returning()
  await myLeagueService.draft(game.id, { ...draftOptions, startNow: true })
  const [after] = await db.select().from(myLeagues).where(eq(myLeagues.id, game.id))
  expect(after.status).toBe('locked')
  expect(after.draftStartAt!.getTime()).toBeLessThanOrEqual(Date.now())
  expect((await db.select().from(myLeagueMembership).where(eq(myLeagueMembership.id, invite.id)))[0].status).toBe('expired')
})

it('creates a solo league, excludes CPU teams from selection and drafts the saved roster size for every team', async () => {
  const owner = await user()
  await db.insert(teams).values(['AAA', 'BBB'].map(key => ({ teamId: randomUUID(), key, name: key, city: 'Test', headcoach: 'Coach' })))
  await db.insert(players).values(Array.from({ length: 10 }, (_, i) => ({ playerId: String(i), firstname: 'Test', lastname: String(i), positions: ['PG', 'SG', 'SF', 'PF', 'C'] as PlayerPositionType[] })))
  const created = await myLeagueService.create({ name: randomUUID(), ownerUserId: owner.id, teamCount: 2, cpuTeamCount: 1, rosterSize: 5 })
  expect(created.league.maxUser).toBe(1)
  expect(created.league.rosterSize).toBe(5)
  const all = await db.select().from(myLeagueTeams).where(eq(myLeagueTeams.leagueId, created.league.id))
  expect(all.filter(team => team.isCpu)).toHaveLength(1)
  const human = all.find(team => !team.isCpu)!
  const cpu = all.find(team => team.isCpu)!
  await expect(myLeagueTeamService.selectTeam(created.league.id, owner.id, cpu.key, cpu.id)).rejects.toMatchObject({ code: 409 })
  expect(await myLeagueTeamService.listAvailableTeamAll(created.league.id, owner.id)).toHaveLength(1)
  await myLeagueTeamService.selectTeam(created.league.id, owner.id, human.key, human.id)
  await myLeagueService.draft(created.league.id, { startNow: true })
  const picks = await db.select().from(myLeagueRosters).where(eq(myLeagueRosters.leagueId, created.league.id))
  expect(picks.filter(pick => pick.leagueTeamId === cpu.id)).toHaveLength(5)
  expect(picks.filter(pick => pick.leagueTeamId === human.id)).toHaveLength(5)
  const [cpuAfterDraft] = await db.select().from(myLeagueTeams).where(eq(myLeagueTeams.id, cpu.id))
  expect(cpuAfterDraft.lineup).toHaveLength(5)
  expect(cpuAfterDraft.lineup!.reduce((sum, slot) => sum + slot.minutes, 0)).toBe(240)
})

it('rejects invalid CPU and human slot configurations without leaving partial leagues', async () => {
  const owner = await user()
  await db.insert(teams).values(['AAA', 'BBB'].map(key => ({ teamId: randomUUID(), key, name: key, city: 'Test', headcoach: 'Coach' })))
  for (const config of [{ cpuTeamCount: -1 }, { cpuTeamCount: 2 }, { cpuTeamCount: 1, maxUser: 2 }, { rosterSize: 4 }, { rosterSize: 16 }, { teamCount: 3 }]) {
    await expect(myLeagueService.create({ name: randomUUID(), ownerUserId: owner.id, teamCount: 2, ...config })).rejects.toMatchObject({ code: 400 })
  }
  expect(await db.select().from(myLeagues)).toHaveLength(0)
})

it('returns portrait metadata and player ratings only from the requested league roster', async () => {
  const owner = await user()
  const game = await league(owner.id)
  const team = await leagueTeam(game.id, 'AAA')
  const player = await leaguePlayer(game.id)
  await db.update(myLeaguePlayers).set({ nbaPlayerId: 2544, photoUrl: 'https://images.example.test/player.png', offense: 82, heightInches: 81 }).where(eq(myLeaguePlayers.id, player.id))
  await db.insert(myLeagueRosters).values({ leagueId: game.id, leagueTeamId: team.id, leaguePlayerId: player.id, draftRound: 1, draftPick: 1 })
  const result = await myLeagueRosterService.listRosterPlayerAll(game.id, team.id)
  expect(result![0]).toMatchObject({ id: player.id, nbaPlayerId: 2544, photoUrl: 'https://images.example.test/player.png', offense: 82, heightInches: 81, draftPick: 1 })
  const other = await league(owner.id)
  await expect(myLeagueRosterService.setPortrait(other.id, player.id, 'https://images.example.test/other.png')).rejects.toMatchObject({ code: 404 })
  expect((await myLeagueRosterService.listRosterPlayerAll(game.id, team.id))![0].photoUrl).toBe('https://images.example.test/player.png')
})

it('persists appearance only in the selected league and resets without changing portraits or ratings', async () => {
  const owner = await user()
  const game = await league(owner.id)
  const other = await league(owner.id)
  const team = await leagueTeam(game.id, 'AAA')
  const player = await leaguePlayer(game.id)
  await db.update(myLeaguePlayers).set({ photoUrl: 'https://example.test/custom.png', offense: 82 }).where(eq(myLeaguePlayers.id, player.id))
  await db.insert(myLeagueRosters).values({ leagueId: game.id, leagueTeamId: team.id, leaguePlayerId: player.id })
  const appearance = { hair: 'locs' as const, beard: 'full' as const, skin: 2, headband: false }
  await expect(myLeagueRosterService.setAppearance(other.id, player.id, appearance)).rejects.toMatchObject({ code: 404 })
  await expect(myLeagueRosterService.setAppearance(game.id, player.id, appearance)).resolves.toMatchObject({ appearance })
  expect((await myLeagueRosterService.listRosterPlayerAll(game.id, team.id))![0]).toMatchObject({ appearance, photoUrl: 'https://example.test/custom.png', offense: 82 })
  await myLeagueRosterService.setAppearance(game.id, player.id, null)
  expect((await myLeagueRosterService.listRosterPlayerAll(game.id, team.id))![0]).toMatchObject({ appearance: null, photoUrl: 'https://example.test/custom.png', offense: 82 })
})

it('saves a manager lineup, rejects other managers and cross-league players, and preserves saved values on errors', async () => {
  const owner = await user()
  const otherUser = await user()
  const game = await league(owner.id)
  const other = await league(otherUser.id)
  const team = await leagueTeam(game.id, 'AAA', owner.id)
  const outsider = await leaguePlayer(other.id)
  for (let i = 0; i < 8; i++) {
    const p = await leaguePlayer(game.id)
    await db.insert(myLeagueRosters).values({ leagueId: game.id, leagueTeamId: team.id, leaguePlayerId: p.id })
  }
  await expect(leagueLineupService.save(game.id, team.id, { id: otherUser.id, role: 'user' })).rejects.toMatchObject({ code: 403 })
  await expect(leagueLineupService.save(other.id, team.id, { id: owner.id, role: 'user' })).rejects.toMatchObject({ code: 404 })
  const result = await leagueLineupService.save(game.id, team.id, { id: owner.id, role: 'user' })
  expect(result.lineup).toHaveLength(8)
  const loaded = await leagueLineupService.get(game.id, team.id)
  expect(loaded.lineup).toEqual(result.lineup)
  expect(loaded.issues).toEqual([])
  const invalid = structuredClone(result.lineup)
  invalid[0].playerId = outsider.id
  await expect(leagueLineupService.save(game.id, team.id, { id: owner.id, role: 'user' }, invalid)).rejects.toMatchObject({ code: 400 })
  invalid[0].playerId = result.lineup[1].playerId
  await expect(leagueLineupService.save(game.id, team.id, { id: owner.id, role: 'user' }, invalid)).rejects.toMatchObject({ code: 400 })
  expect((await leagueLineupService.get(game.id, team.id)).lineup).toEqual(result.lineup)
  await db.update(myLeagues).set({ status: 'finished' }).where(eq(myLeagues.id, game.id))
  await expect(leagueLineupService.save(game.id, team.id, { id: owner.id, role: 'user' })).rejects.toMatchObject({ code: 409 })
})

it('prepares missing CPU lineups for existing drafts without changing human teams or ready CPU lineups', async () => {
  const owner = await user()
  const manager = await user()
  const game = await league(owner.id)
  const cpu = await leagueTeam(game.id, 'CPU')
  await db.update(myLeagueTeams).set({ isCpu: true }).where(eq(myLeagueTeams.id, cpu.id))
  for (let i = 0; i < 5; i++) {
    const p = await leaguePlayer(game.id)
    await db.insert(myLeagueRosters).values({ leagueId: game.id, leagueTeamId: cpu.id, leaguePlayerId: p.id })
  }
  await expect(leagueLineupService.prepareCpu(game.id, { id: manager.id, role: 'user' })).rejects.toMatchObject({ code: 403 })
  await expect(leagueLineupService.save(game.id, cpu.id, { id: owner.id, role: 'user' })).rejects.toMatchObject({ code: 403 })
  expect(await leagueLineupService.prepareCpu(game.id, { id: owner.id, role: 'user' })).toMatchObject({ prepared: 1, total: 1 })
  const saved = (await leagueLineupService.get(game.id, cpu.id)).lineup
  expect(saved).toHaveLength(5)
  expect(await leagueLineupService.prepareCpu(game.id, { id: owner.id, role: 'user' })).toMatchObject({ prepared: 0 })
  expect((await leagueLineupService.get(game.id, cpu.id)).lineup).toEqual(saved)
})


const seasonFixture = async (withHumanLineup = true) => {
  const owner = await user()
  const game = await league(owner.id, { status: 'locked' })
  const human = await leagueTeam(game.id, 'AAA', owner.id)
  const cpu = await leagueTeam(game.id, 'BBB')
  await db.update(myLeagueTeams).set({ isCpu: true }).where(eq(myLeagueTeams.id, cpu.id))
  for (const team of [human, cpu]) for (let i = 0; i < 8; i++) {
    const player = await leaguePlayer(game.id)
    await db.insert(myLeagueRosters).values({ leagueId: game.id, leagueTeamId: team.id, leaguePlayerId: player.id })
  }
  const actor = { id: owner.id, role: 'user' as const }
  if (withHumanLineup) await leagueLineupService.save(game.id, human.id, actor)
  return { owner, league: game, human, cpu, actor }
}

it('creates exactly one schedule concurrently and rejects non-owner or pre-draft creation', async () => {
  const f = await seasonFixture()
  const stranger = await user()
  await expect(leagueSeasonService.create(f.league.id, { id: stranger.id, role: 'user' }, 2)).rejects.toMatchObject({ code: 403 })
  await settled([leagueSeasonService.create(f.league.id, f.actor, 2), leagueSeasonService.create(f.league.id, f.actor, 2)])
  const season = await leagueSeasonService.get(f.league.id, f.actor)
  expect(season.games).toHaveLength(2)
  expect(season.games[0].homeTeamId).toBe(season.games[1].awayTeamId)
  expect(season.standings.every(t => t.played === 0)).toBe(true)
  await expect(myLeagueTeamService.removeTeam(f.league.id, f.cpu.id, f.actor)).rejects.toMatchObject({ code: 409 })
  expect((await leagueSeasonService.get(f.league.id, f.actor)).games).toHaveLength(2)
  const undrafted = await league(f.owner.id)
  await leagueTeam(undrafted.id, 'CCC', f.owner.id)
  await leagueTeam(undrafted.id, 'DDD')
  await expect(leagueSeasonService.create(undrafted.id, f.actor, 2)).rejects.toMatchObject({ code: 409 })
  expect(await db.select().from(myLeagueGames).where(eq(myLeagueGames.leagueId, undrafted.id))).toHaveLength(0)
})

it('plays exactly one expected game under concurrent retries, stores snapshots and finishes the season', async () => {
  const f = await seasonFixture()
  await leagueSeasonService.create(f.league.id, f.actor, 2)
  const initial = await leagueSeasonService.get(f.league.id, f.actor)
  const first = initial.games[0], second = initial.games[1]
  await expect(leagueSeasonService.play(f.league.id, second.id, f.actor)).rejects.toMatchObject({ code: 409 })
  const [start,b] = await Promise.all([leagueSeasonService.play(f.league.id, first.id, f.actor), leagueSeasonService.play(f.league.id, first.id, f.actor)])
  expect(start).toEqual(b)
  expect(start.result).toBeNull()
  expect(start.live?.play.sequence).toBe(1)
  const during = await leagueSeasonService.get(f.league.id, f.actor)
  expect(during.games[0].inProgress).toBe(true)
  expect(during.standings.every(t=>t.played===0)).toBe(true)
  const advance = (id:string,sequence:number)=>leagueSeasonService.play(f.league.id,id,f.actor,sequence)
  await expect(advance(first.id,3)).rejects.toMatchObject({code:409})
  const [one,retry] = await Promise.all([advance(first.id,1),advance(first.id,1)])
  expect(one).toEqual(retry)
  expect(one.live?.play.sequence).toBe(2)
  expect(await leagueSeasonService.play(f.league.id,first.id,f.actor)).toEqual(one)
  const finish = async (game: typeof start) => {
    while(game.live) game = await advance(game.id,game.live.play.sequence)
    return game
  }
  const a = await finish(one)
  expect(a.result!.home.players.reduce((sum, p) => sum + p.points, 0)).toBe(a.homeScore)
  expect(a.result!.away.players.reduce((sum, p) => sum + p.points, 0)).toBe(a.awayScore)
  const after = await leagueSeasonService.get(f.league.id, f.actor)
  expect(after.games.filter(g => g.status === 'completed')).toHaveLength(1)
  expect(after.league.status).toBe('active')
  expect(after.standings.reduce((sum, t) => sum + t.wins, 0)).toBe(1)
  const [cpu] = await db.select().from(myLeagueTeams).where(eq(myLeagueTeams.id, f.cpu.id))
  expect(cpu.lineup).toHaveLength(8)
  await db.update(myLeaguePlayers).set({ firstname: 'Changed', offense: 1 }).where(eq(myLeaguePlayers.leagueId, f.league.id))
  expect((await leagueSeasonService.game(f.league.id, first.id, f.actor)).game.result).toEqual(a.result)
  await finish(await leagueSeasonService.play(f.league.id, second.id, f.actor))
  const final = await leagueSeasonService.get(f.league.id, f.actor)
  expect(final.nextGameId).toBeNull()
  expect(final.league.status).toBe('finished')
  expect(final.standings.every(t => t.played === 2)).toBe(true)
  expect(await leagueSeasonService.play(f.league.id, first.id, f.actor)).toEqual(a)
})

it('blocks incomplete human lineups and rolls back CPU setup and game state on a failed result write', async () => {
  const f = await seasonFixture(false)
  await leagueSeasonService.create(f.league.id, f.actor, 1)
  const season = await leagueSeasonService.get(f.league.id, f.actor)
  const id = season.nextGameId!
  expect(season.readiness.some(t => t.issues.length)).toBe(true)
  await expect(leagueSeasonService.play(f.league.id, id, f.actor)).rejects.toMatchObject({ code: 409 })
  expect((await leagueSeasonService.game(f.league.id, id, f.actor)).game.status).toBe('scheduled')
  await leagueLineupService.save(f.league.id, f.human.id, f.actor)
  await pool.query(`CREATE FUNCTION fail_test_game_write() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced result failure'; END $$`)
  await pool.query('CREATE TRIGGER fail_test_game BEFORE UPDATE ON my_league_games FOR EACH ROW EXECUTE FUNCTION fail_test_game_write()')
  try {
    await expect(leagueSeasonService.play(f.league.id, id, f.actor)).rejects.toThrow()
    expect((await leagueSeasonService.game(f.league.id, id, f.actor)).game.status).toBe('scheduled')
    const [cpu] = await db.select().from(myLeagueTeams).where(eq(myLeagueTeams.id, f.cpu.id))
    expect(cpu.lineup).toBeNull()
    expect((await leagueSeasonService.get(f.league.id, f.actor)).standings.every(t => t.played === 0)).toBe(true)
  } finally {
    await pool.query('DROP TRIGGER fail_test_game ON my_league_games')
    await pool.query('DROP FUNCTION fail_test_game_write()')
  }
})

it('scopes games to their league, refuses non-owner advancement and enforces same-league team references', async () => {
  const f = await seasonFixture()
  const g = await seasonFixture()
  await leagueSeasonService.create(f.league.id, f.actor, 1)
  const season = await leagueSeasonService.get(f.league.id, f.actor)
  const id = season.nextGameId!
  await expect(leagueSeasonService.game(g.league.id, id, g.actor)).rejects.toMatchObject({ code: 404 })
  await expect(leagueSeasonService.play(g.league.id, id, g.actor)).rejects.toMatchObject({ code: 404 })
  await expect(leagueSeasonService.play(f.league.id, id, g.actor)).rejects.toMatchObject({ code: 403 })
  await expectDbCode(db.insert(myLeagueGames).values({ leagueId: f.league.id, round: 1, gameNumber: 99, homeTeamId: f.human.id, awayTeamId: g.cpu.id }), '23503')
  await expectDbCode(db.insert(myLeagueGames).values({ leagueId: f.league.id, round: 1, gameNumber: 100, homeTeamId: f.human.id, awayTeamId: f.human.id }), '23514')
  expect((await leagueSeasonService.get(f.league.id, f.actor)).games.filter(g => g.status === 'completed')).toHaveLength(0)
})

it('finishes only a started game, even when finish and advance race each other', async () => {
  const f = await seasonFixture()
  const id = f.league.id
  await leagueSeasonService.create(id, f.actor, 2)
  const [first, second] = (await leagueSeasonService.get(id, f.actor)).games
  const finish = () => leagueSeasonService.play(id, first.id, f.actor, 'finish')
  await expect(finish()).rejects.toMatchObject({ code: 409 })
  await leagueSeasonService.play(id, first.id, f.actor)
  await leagueSeasonService.play(id, first.id, f.actor, 1)
  await expect(leagueSeasonService.play(id, first.id, { id: randomUUID(), role: 'user' }, 'finish')).rejects.toMatchObject({ code: 403 })
  const [, result, retry] = await Promise.all([
    leagueSeasonService.play(id, first.id, f.actor, 2), finish(), finish()
  ])
  expect(result.status).toBe('completed')
  expect(result.live).toBeNull()
  expect(result).toEqual(retry)
  expect(await finish()).toEqual(result)
  const season = await leagueSeasonService.get(id, f.actor)
  expect(season.nextGameId).toBe(second.id)
  expect(season.games[1].inProgress).toBe(false)
  expect(season.standings.every(t => t.played === 1)).toBe(true)
})

it('keeps exhibition play private, retry-safe and independent of league history',async()=>{
  const a=await user(), b=await user()
  const starters=[0,1,2,3,4]
  const config=exhibitionSchema.parse({home:{id:'BOS-1986',starters},away:{id:'CHI-1996',starters},minutes:3,era:'1980s',shotClock:24,neutral:true,playoffs:true,heal:true})
  const game=await exhibitionService.create(a.id,config,false)
  expect(game.live?.play.sequence).toBe(1)
  expect((await exhibitionService.catalog(b.id)).recent).toEqual([])
  await expect(exhibitionService.get(b.id,game.id)).rejects.toMatchObject({code:404})
  await expect(exhibitionService.advance(b.id,game.id,'finish')).rejects.toMatchObject({code:404})
  await expect(exhibitionService.advance(a.id,game.id,2)).rejects.toMatchObject({code:409})
  const advance=()=>exhibitionService.advance(a.id,game.id,1)
  const [one,two]=await Promise.all([advance(),advance()])
  expect(one).toEqual(two)
  expect(one.live?.play.sequence).toBe(2)
  const end=await exhibitionService.advance(a.id,game.id,'finish')
  expect(await advance()).toEqual(end)
  expect(end.result).toBeTruthy()
  expect((await exhibitionService.create(a.id,config,true)).result).toBeTruthy()
  expect(await db.select().from(myLeagueGames)).toHaveLength(0)
  expect(await db.select().from(myLeagues)).toHaveLength(0)
})


it('persists atomic ranking history, locks eligibility at tip-off, and finalizes winners exactly once', async () => {
  const f = await seasonFixture()
  const [rookie] = await db.select().from(myLeaguePlayers).where(eq(myLeaguePlayers.leagueId, f.league.id))
  await seasonStatisticsService.profile(f.league.id, rookie.id, { experience: 0, previous: null })
  await leagueSeasonService.create(f.league.id, f.actor, 2)
  const schedule = (await leagueSeasonService.get(f.league.id, f.actor)).games
  await leagueSeasonService.play(f.league.id, schedule[0].id, f.actor)
  await expect(seasonStatisticsService.profile(f.league.id, rookie.id, { experience: 2, previous: null })).rejects.toMatchObject({ code: 409 })
  expect((await seasonStatisticsService.get(f.league.id)).completedGames).toBe(0)
  await Promise.all([1,2,3].map(() => leagueSeasonService.play(f.league.id, schedule[0].id, f.actor, 'finish')))
  const first = await seasonStatisticsService.get(f.league.id)
  expect(first.completedGames).toBe(1)
  expect(first.players).toHaveLength(16)
  const [stored] = await db.select().from(myLeagueGames).where(eq(myLeagueGames.id, schedule[0].id))
  expect(first.players.reduce((sum,p) => sum+p.totals.points,0)).toBe(stored.homeScore!+stored.awayScore!)
  expect(first.winners).toEqual({})
  expect(await db.select().from(myLeagueRankings).where(eq(myLeagueRankings.leagueId,f.league.id))).toHaveLength(1)
  await leagueSeasonService.play(f.league.id, schedule[1].id, f.actor)
  await leagueSeasonService.play(f.league.id, schedule[1].id, f.actor, 'finish')
  const final = await seasonStatisticsService.get(f.league.id)
  expect(final.final).toBe(true); expect(final.history).toEqual([1,2])
  expect(final.winners.MVP).toEqual(final.awards.MVP[0])
  expect(await seasonStatisticsService.get(f.league.id, 1)).toEqual({ ...first, history: [1,2] })
  await expect(seasonStatisticsService.get(f.league.id,99)).rejects.toMatchObject({code:404})
  // Existing completed seasons are safely backfilled and concurrent reads do not duplicate snapshots.
  await db.delete(myLeagueRankings).where(eq(myLeagueRankings.leagueId,f.league.id))
  const rebuilt = await Promise.all([seasonStatisticsService.get(f.league.id),seasonStatisticsService.get(f.league.id)])
  expect(rebuilt).toEqual([final,final])
  expect(await db.select().from(myLeagueRankings).where(eq(myLeagueRankings.leagueId,f.league.id))).toHaveLength(2)
  const other = await seasonFixture()
  expect((await seasonStatisticsService.get(other.league.id)).players.some(p=>p.playerId===rookie.id)).toBe(false)
  await expect(seasonStatisticsService.profile(other.league.id,rookie.id,{experience:0,previous:null})).rejects.toMatchObject({code:404})
})

it('rolls back the final buzzer if saving its rankings fails', async () => {
  const f = await seasonFixture()
  await leagueSeasonService.create(f.league.id, f.actor, 1)
  const id = (await leagueSeasonService.get(f.league.id, f.actor)).nextGameId!
  await leagueSeasonService.play(f.league.id,id,f.actor)
  await pool.query(`CREATE FUNCTION reject_rankings() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'ranking failure'; END $$`)
  await pool.query('CREATE TRIGGER reject_rankings BEFORE INSERT ON my_league_rankings FOR EACH STATEMENT EXECUTE FUNCTION reject_rankings()')
  try {
    await expect(leagueSeasonService.play(f.league.id,id,f.actor,'finish')).rejects.toThrow()
    const [game] = await db.select().from(myLeagueGames).where(eq(myLeagueGames.id,id))
    expect(game.status).toBe('scheduled'); expect(game.result).toBeNull(); expect(game.live).not.toBeNull()
    expect(await db.select().from(myLeagueRankings)).toHaveLength(0)
  } finally {
    await pool.query('DROP TRIGGER reject_rankings ON my_league_rankings')
    await pool.query('DROP FUNCTION reject_rankings()')
  }
  await leagueSeasonService.play(f.league.id,id,f.actor,'finish')
  expect((await seasonStatisticsService.get(f.league.id)).final).toBe(true)
})
