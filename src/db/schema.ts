import type { AwardProfile, StatisticsSnapshot } from '../service/myleague/statistics-model'
import type { ExhibitionConfig } from '../service/exhibition-model'
import type { LiveGame } from '../service/myleague/live-game'
import { sql } from 'drizzle-orm'
import type { LeagueGameResult } from '../service/myleague/season-model'
import type { LeagueLineupSlot } from '../service/myleague/lineup-model'
import type { PlayerAppearance } from '../security/player-appearance'
import type { LineupSlot } from 'types/game'
import { pgEnum, pgTable, boolean, check, foreignKey, index, integer, jsonb, smallint, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'

const  _SALARY_CAP_DEFAULT = 136000000

export const positionEnum  = pgEnum('position', ['PG', 'SG', 'SF', 'PF', 'C'])
export const archetypeEnum = pgEnum('archetype', [
  'playmaker',
  'sharpshooter',
  'slasher',
  'two_way',
  'rim_protector',
  'stretch_big',
  'rebounder',
  'utility',
  'unknown'
])
export const gameStatusEnum       = pgEnum('game_status', ['scheduled', 'completed', 'simulated'])
export const statusEnum           = pgEnum('status', ['Active', 'Inactive'])
export const myLeagueRoleEnum     = pgEnum('my_league_role', ['owner', 'member'])
export const myLeagueStatusEnum   = pgEnum('my_league_status', ['pending', 'active', 'locked', 'finished'])
export const membershipStatusEnum = pgEnum('membership_status', ['pending', 'accepted', 'declined', 'expired'])
export const sourceEnum           = pgEnum('membership_source', ['invite', 'request', 'system'])
export const conferenceEnum       = pgEnum('conference', ['Eastern', 'Western'])
export const divisionEnum         = pgEnum('division', ['Southeast', 'Central', 'Atlantic', 'Southwest', 'Northwest', 'Pacific'])

export const users = pgTable('users', {
  id           : uuid('id').defaultRandom().primaryKey(),
  firstname    : varchar('firstname', { length: 255 }).notNull(),
  lastname     : varchar('lastname', { length: 255 }),
  email        : varchar('email', { length: 255 }).notNull().unique(),
  username     : varchar('username', { length: 255 }).unique(),
  emailVerified: timestamp('emailVerified', { withTimezone: false, mode: 'date' }),
  password     : varchar('password', { length: 255 }),
  role         : varchar('role', { length: 32 }).$type<Role>().notNull().default('user'),
  createdAt    : timestamp('createdAt', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt    : timestamp('updatedAt', { withTimezone: false, mode: 'date' }).defaultNow().$onUpdate(() => new Date())
})

export const exhibitionGames = pgTable('exhibition_games', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  config: jsonb('config').$type<ExhibitionConfig>().notNull(),
  seed: integer('seed').notNull(),
  live: jsonb('live').$type<LiveGame>(),
  result: jsonb('result').$type<LeagueGameResult>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, table => ({
  byUser: index('idx_exhibition_user').on(table.userId,table.createdAt),
  state: check('ck_exhibition_state',sql`(${table.live} IS NULL) <> (${table.result} IS NULL)`),
}))

export const players = pgTable('players', {
  id          : uuid('id').defaultRandom().primaryKey(),
  playerId    : varchar('player_id', { length: 64 }).notNull(),
  nbaPlayerId : integer('nba_player_id'),
  photoUrl    : varchar('photo_url', { length: 1000 }),
  appearance  : jsonb('appearance').$type<PlayerAppearance>(),
  firstname   : varchar('first_name', { length: 255 }).notNull(),
  lastname    : varchar('last_name', { length: 255 }).notNull(),
  archetype   : archetypeEnum('archetype').default('unknown'),
  positions   : positionEnum('positions').array().notNull(),
  status      : statusEnum('status').default('Active'),
  heightInches: smallint('height_inches'),
  weightLbs   : smallint('weight_lbs'),
  overall     : smallint('overall'),
  offense     : smallint('offense'),
  defense     : smallint('defense'),
  rebounding  : smallint('rebounding'),
  passing     : smallint('passing'),
  iq          : smallint('iq'),
  pace        : smallint('pace'),
  clutch      : smallint('clutch'),
  stamina     : smallint('stamina'),
  salary      : integer('salary'),
  injuryRisk  : varchar('injury_risk', { length: 16 }),
  createdAt   : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt   : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date())
})

export const teams = pgTable('teams', {
  id             : uuid('id').defaultRandom().primaryKey(),
  teamId         : varchar('team_id', { length: 64 }).notNull().unique(),
  ownerUserId    : uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  stadiumId      : smallint('stadium_id').unique(),
  status         : statusEnum('status'),
  city           : varchar('city', { length: 100 }).notNull(),
  name           : varchar('name', { length: 255 }).notNull(),
  key            : varchar('key', { length: 3 }).notNull().unique(),
  conference     : conferenceEnum('conference'),
  division       : divisionEnum('division'),
  primaryColor   : varchar('primary_color', { length: 8 }),
  secondaryColor : varchar('secondary_color', { length: 8 }),
  tertiaryColor  : varchar('tertiary_color', { length: 8 }),
  quaternaryColor: varchar('quaternary_color', { length: 8 }),
  logoUrl        : varchar('logo_url', { length: 255 }),
  wordmarkUrl    : varchar('wordmark_url', { length: 255 }),
  headcoach      : varchar('headcoach', { length: 255 }).notNull(),
  market         : varchar('market', { length: 255 }),
  styleTags      : text('style_tags').array(),
  salaryCap      : integer('salary_cap').notNull().default(_SALARY_CAP_DEFAULT),
  hardCapActive  : boolean('hard_cap_active').notNull().default(false),
  exceptionBudget: integer('exception_budget').notNull().default(0),
  exceptionType  : varchar('exception_type', { length: 32 }),
  createdAt      : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt      : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  ownerIdx: index('idx_teams_owner').on(table.ownerUserId)
}))

export const rosters = pgTable('rosters', {
  id               : uuid('id').defaultRandom().primaryKey(),
  inTeamId         : uuid('in_team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  exTeamId         : varchar('ex_team_id', { length: 64 }).references(() => teams.teamId, { onDelete: 'cascade' }),
  playerId         : uuid('player_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  contractYrs      : smallint('contract_years').notNull().default(1),
  contractStartYear: smallint('contract_start_year'),
  salary           : integer('salary').notNull().default(0),
  salaryByYear     : jsonb('salary_by_year').$type<number[]>(),
  isActive         : boolean('is_active').notNull().default(true),
  createdAt        : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt        : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  teamIdx     : index('idx_rosters_team').on(table.inTeamId),
  playerIdx   : index('idx_rosters_player').on(table.playerId),
  teamPlayerUq: uniqueIndex('uq_rosters_team_player').on(table.inTeamId, table.playerId),
}))

export const myLeagues = pgTable('my_leagues', {
  id           : uuid('id').defaultRandom().primaryKey(),
  name         : varchar('name', { length: 255 }).notNull().unique(),
  ownerUserId  : uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  isPrivate    : boolean('is_private').notNull().default(true),
  status       : myLeagueStatusEnum('status').notNull().default('pending'),
  draftStartAt : timestamp('draft_start_at', { withTimezone: false, mode: 'date' }),
  seasonStartAt: timestamp('season_start_at', { withTimezone: false, mode: 'date' }),
  createdAt    : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  maxUser      : smallint('max_user'),
  rosterSize   : smallint('roster_size').notNull().default(12),
  updatedAt    : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  ownerIdx: index('idx_my_leagues_owner').on(table.ownerUserId),
}))

export const myLeagueTeams = pgTable('my_league_teams', {
  id             : uuid('id').defaultRandom().primaryKey(),
  leagueId       : uuid('league_id').notNull().references(() => myLeagues.id, { onDelete: 'cascade' }),
  baseTeamId     : uuid('base_team_id').references(() => teams.id, { onDelete: 'set null' }),
  ownerUserId    : uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
  stadiumId      : smallint('stadium_id').unique(),
  city           : varchar('city', { length: 100 }).notNull(),
  name           : varchar('name', { length: 255 }).notNull(),
  key            : varchar('key', { length: 3 }).notNull(),
  conference     : conferenceEnum('conference'),
  division       : divisionEnum('division'),
  primaryColor   : varchar('primary_color', { length: 8 }),
  secondaryColor : varchar('secondary_color', { length: 8 }),
  tertiaryColor  : varchar('tertiary_color', { length: 8 }),
  quaternaryColor: varchar('quaternary_color', { length: 8 }),
  logoUrl        : varchar('logo_url', { length: 255 }),
  wordmarkUrl    : varchar('wordmark_url', { length: 255 }),
  isCpu          : boolean('is_cpu').notNull().default(false),
  lineup         : jsonb('lineup').$type<LeagueLineupSlot[]>(),
  createdAt      : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt      : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  leagueIdx       : index('idx_my_league_teams_league').on(table.leagueId),
  ownerIdx        : index('idx_my_league_teams_owner').on(table.ownerUserId),
  leagueOwnerUq   : uniqueIndex('uq_my_league_teams_league_owner').on(table.leagueId, table.ownerUserId),
  leagueIdUq      : uniqueIndex('uq_my_league_teams_league_id').on(table.leagueId, table.id),
  leagueKey       : uniqueIndex('uq_my_league_teams_league_key').on(table.leagueId, table.key),
  leagueBaseTeamUq: uniqueIndex('uq_my_league_teams_league_base_team').on(table.leagueId, table.baseTeamId),
}))

export const myLeagueGames = pgTable('my_league_games', {
  id: uuid('id').defaultRandom().primaryKey(),
  leagueId: uuid('league_id').notNull().references(() => myLeagues.id, { onDelete: 'cascade' }),
  round: integer('round').notNull(),
  gameNumber: integer('game_number').notNull(),
  homeTeamId: uuid('home_team_id').notNull(),
  awayTeamId: uuid('away_team_id').notNull(),
  status: gameStatusEnum('status').notNull().default('scheduled'),
  homeScore: integer('home_score'),
  awayScore: integer('away_score'),
  simSeed: integer('sim_seed'),
  live: jsonb('live').$type<LiveGame>(),
  result: jsonb('result').$type<LeagueGameResult>(),
  playedAt: timestamp('played_at', { mode: 'date' }),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
}, table => ({
  leagueNumber: uniqueIndex('uq_my_league_games_number').on(table.leagueId, table.gameNumber),
  leagueStatus: index('idx_my_league_games_status').on(table.leagueId, table.status),
  homeLeague: foreignKey({ columns: [table.leagueId, table.homeTeamId], foreignColumns: [myLeagueTeams.leagueId, myLeagueTeams.id] }).onDelete('cascade'),
  awayLeague: foreignKey({ columns: [table.leagueId, table.awayTeamId], foreignColumns: [myLeagueTeams.leagueId, myLeagueTeams.id] }).onDelete('cascade'),
  differentTeams: check('ck_my_league_games_different_teams', sql`${table.homeTeamId} <> ${table.awayTeamId}`),
  validResult: check('ck_my_league_games_result', sql`(${table.status} = 'scheduled' AND ${table.homeScore} IS NULL AND ${table.awayScore} IS NULL AND ${table.result} IS NULL) OR (${table.status} = 'completed' AND ${table.homeScore} IS NOT NULL AND ${table.awayScore} IS NOT NULL AND ${table.homeScore} >= 0 AND ${table.awayScore} >= 0 AND ${table.homeScore} <> ${table.awayScore} AND ${table.result} IS NOT NULL AND ${table.simSeed} IS NOT NULL AND ${table.playedAt} IS NOT NULL)`),
}))

export const myLeaguePlayers = pgTable('my_league_players', {
  id          : uuid('id').defaultRandom().primaryKey(),
  leagueId    : uuid('league_id').notNull().references(() => myLeagues.id, { onDelete: 'cascade' }),
  awardProfile: jsonb('award_profile').$type<AwardProfile>(),
  basePlayerId: uuid('base_player_id').references(() => players.id, { onDelete: 'set null' }),
  playerId    : varchar('player_id', { length: 64 }).notNull(),
  nbaPlayerId : integer('nba_player_id'),
  photoUrl    : varchar('photo_url', { length: 1000 }),
  appearance  : jsonb('appearance').$type<PlayerAppearance>(),
  firstname   : varchar('first_name', { length: 255 }).notNull(),
  lastname    : varchar('last_name', { length: 255 }).notNull(),
  archetype   : archetypeEnum('archetype').default('unknown'),
  positions   : positionEnum('positions').array().notNull(),
  status      : statusEnum('status').default('Active'),
  heightInches: smallint('height_inches'),
  weightLbs   : smallint('weight_lbs'),
  overall     : smallint('overall'),
  offense     : smallint('offense'),
  defense     : smallint('defense'),
  rebounding  : smallint('rebounding'),
  passing     : smallint('passing'),
  iq          : smallint('iq'),
  pace        : smallint('pace'),
  clutch      : smallint('clutch'),
  stamina     : smallint('stamina'),
  salary      : integer('salary'),
  injuryRisk  : varchar('injury_risk', { length: 16 }),
  createdAt   : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt   : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  leagueIdx: index('idx_my_league_players_league').on(table.leagueId),
  baseIdx  : index('idx_my_league_players_base').on(table.basePlayerId),
  leagueIdUq: uniqueIndex('uq_my_league_players_league_id').on(table.leagueId, table.id),
}))

export const myLeagueRosters = pgTable('my_league_rosters', {
  id            : uuid('id').defaultRandom().primaryKey(),
  leagueId      : uuid('league_id').notNull().references(() => myLeagues.id, { onDelete: 'cascade' }),
  leagueTeamId  : uuid('league_team_id').notNull().references(() => myLeagueTeams.id, { onDelete: 'cascade' }),
  leaguePlayerId: uuid('league_player_id').notNull().references(() => myLeaguePlayers.id, { onDelete: 'cascade' }),
  draftRound    : smallint('draft_round'),
  draftPick     : smallint('draft_pick'),
  createdAt     : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt     : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  leagueIdx     : index('idx_my_league_rosters_league').on(table.leagueId),
  teamIdx       : index('idx_my_league_rosters_team').on(table.leagueTeamId),
  playerIdx     : index('idx_my_league_rosters_player').on(table.leaguePlayerId),
  leaguePlayerUq: uniqueIndex('uq_my_league_rosters_league_player').on(table.leagueId, table.leaguePlayerId),
  leagueTeamUq  : uniqueIndex('uq_my_league_rosters_team_player').on(table.leagueTeamId, table.leaguePlayerId),
  teamLeagueFk: foreignKey({ name: 'fk_roster_team_league', columns: [table.leagueId, table.leagueTeamId], foreignColumns: [myLeagueTeams.leagueId, myLeagueTeams.id] }).onDelete('cascade'),
  playerLeagueFk: foreignKey({ name: 'fk_roster_player_league', columns: [table.leagueId, table.leaguePlayerId], foreignColumns: [myLeaguePlayers.leagueId, myLeaguePlayers.id] }).onDelete('cascade'),
}))

export const myLeagueMembership = pgTable('my_league_memberships', {
  id       : uuid('id').defaultRandom().primaryKey(),
  leagueId : uuid('league_id').notNull().references(() => myLeagues.id, { onDelete: 'cascade' }),
  userId   : uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role     : myLeagueRoleEnum('role').notNull().default('member'),
  status   : membershipStatusEnum('status').notNull().default('pending'),
  source   : sourceEnum('source').notNull().default('system'),
  expiresAt: timestamp('expires_at', { withTimezone: false, mode: 'date' }),
  createdAt: timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  leagueIdx: index('idx_my_league_membership_league').on(table.leagueId),
  userIdx  : index('idx_my_league_membership_user').on(table.userId),
  statusIdx: index('idx_my_league_membership_status').on(table.status),
  leagueUserUq: uniqueIndex('uq_my_league_membership_league_user').on(table.leagueId, table.userId),
}))

export const lineups = pgTable('lineups', {
  id       : uuid('id').defaultRandom().primaryKey(),
  teamId   : uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  name     : varchar('name', { length: 255 }).notNull(),
  slots    : jsonb('slots').$type<LineupSlot[]>().notNull(),
  pacePref : smallint('pace_pref'),
  styleTags: text('style_tags').array(),
  createdAt: timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  teamIdx   : index('idx_lineups_team').on(table.teamId),
  teamNameUq: uniqueIndex('uq_lineups_team_name').on(table.teamId, table.name),
}))

export const chemistryLinks = pgTable('chemistry_links', {
  id       : uuid('id').defaultRandom().primaryKey(),
  playerAId: uuid('player_a_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  playerBId: uuid('player_b_id').notNull().references(() => players.id, { onDelete: 'cascade' }),
  score    : smallint('score').notNull(),
  reason   : varchar('reason', { length: 255 }),
  createdAt: timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
}, (table) => ({
  playerAIdx: index('idx_chemistry_player_a').on(table.playerAId),
  playerBIdx: index('idx_chemistry_player_b').on(table.playerBId),
  pairUnique: uniqueIndex('uq_chemistry_pair').on(table.playerAId, table.playerBId),
}))

export const lineupMetrics = pgTable('lineup_metrics', {
  id        : uuid('id').defaultRandom().primaryKey(),
  lineupId  : uuid('lineup_id').notNull().references(() => lineups.id, { onDelete: 'cascade' }),
  overall   : smallint('overall').notNull(),
  offense   : smallint('offense').notNull(),
  defense   : smallint('defense').notNull(),
  rebounding: smallint('rebounding').notNull(),
  pace      : smallint('pace').notNull(),
  chemistry : smallint('chemistry').notNull(),
  computedAt: timestamp('computed_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
}, (table) => ({
  lineupIdx: uniqueIndex('uq_lineup_metrics_lineup').on(table.lineupId),
}))

export const games = pgTable('games', {
  id          : uuid('id').defaultRandom().primaryKey(),
  homeTeamId  : uuid('home_team_id').notNull().references(() => teams.id, { onDelete: 'restrict' }),
  awayTeamId  : uuid('away_team_id').notNull().references(() => teams.id, { onDelete: 'restrict' }),
  homeLineupId: uuid('home_lineup_id').references(() => lineups.id, { onDelete: 'set null' }),
  awayLineupId: uuid('away_lineup_id').references(() => lineups.id, { onDelete: 'set null' }),
  homeScore   : integer('home_score').notNull().default(0),
  awayScore   : integer('away_score').notNull().default(0),
  status      : gameStatusEnum('status').notNull().default('scheduled'),
  simSeed     : integer('sim_seed'),
  playedAt    : timestamp('played_at', { withTimezone: false, mode: 'date' }),
  createdAt   : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
  updatedAt   : timestamp('updated_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (table) => ({
  homeIdx  : index('idx_games_home_team').on(table.homeTeamId),
  awayIdx  : index('idx_games_away_team').on(table.awayTeamId),
  statusIdx: index('idx_games_status').on(table.status),
}))

export const gameEvents = pgTable('game_events', {
  id       : uuid('id').defaultRandom().primaryKey(),
  gameId   : uuid('game_id').notNull().references(() => games.id, { onDelete: 'cascade' }),
  clockSec : integer('clock_sec').notNull(),
  teamId   : uuid('team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  playerId : uuid('player_id').references(() => players.id, { onDelete: 'set null' }),
  type     : varchar('type', { length: 24 }).notNull(),
  value    : smallint('value'),
  note     : text('note'),
  createdAt: timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
}, (table) => ({
  gameIdx: index('idx_game_events_game').on(table.gameId),
}))

export const trades = pgTable('trades', {
  id               : uuid('id').defaultRandom().primaryKey(),
  fromTeamId       : uuid('from_team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  toTeamId         : uuid('to_team_id').notNull().references(() => teams.id, { onDelete: 'cascade' }),
  outgoingIds      : jsonb('outgoing_player_ids').$type<string[]>().notNull(),
  incomingIds      : jsonb('incoming_player_ids').$type<string[]>().notNull(),
  outgoingSalary   : integer('outgoing_salary').notNull(),
  incomingSalary   : integer('incoming_salary').notNull(),
  fromExceptionUsed: integer('from_exception_used').notNull().default(0),
  toExceptionUsed  : integer('to_exception_used').notNull().default(0),
  status           : varchar('status', { length: 24 }).notNull().default('processed'),
  createdAt        : timestamp('created_at', { withTimezone: false, mode: 'date' }).notNull().defaultNow(),
}, (table) => ({
  fromIdx: index('idx_trades_from_team').on(table.fromTeamId),
  toIdx  : index('idx_trades_to_team').on(table.toTeamId),
}))

export const myLeagueRankings = pgTable('my_league_rankings', {
  id: uuid('id').defaultRandom().primaryKey(),
  leagueId: uuid('league_id').notNull().references(() => myLeagues.id, { onDelete: 'cascade' }),
  gameNumber: integer('game_number').notNull(),
  snapshot: jsonb('snapshot').$type<StatisticsSnapshot>().notNull(),
  createdAt: timestamp('created_at', { mode: 'date' }).notNull().defaultNow(),
}, table => ({
  leagueGame: uniqueIndex('uq_my_league_rankings_game').on(table.leagueId, table.gameNumber),
}))
