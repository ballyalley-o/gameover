import { db }                       from 'gameover'
import { randomInt }                from 'node:crypto'
import { and, desc, eq, sql }       from 'drizzle-orm'
import { exhibitionGames as games } from 'db/schema'
import { ErrorResponse }            from 'middleware'
import { CODE }                     from 'constant'
import {
  exhibitionTeams,
  startExhibition,
  type ExhibitionConfig,
} from './exhibition-model'
import { finishPossession, simulateRemaining } from './myleague/live-game'

const owned = (userId: string, id: string) =>
  and(eq(games.id, id), eq(games.userId, userId))
function view(game?: typeof games.$inferSelect) {
  if (!game)
    throw new ErrorResponse('Exhibition game not found', CODE.NOT_FOUND)
  const { id, config, live, result } = game
  return {
    id,
    config,
    result,
    live: live ? { box: live.box, play: live.play, recent: live.recent } : null,
  }
}

export const exhibitionService = {
  async catalog(userId: string) {
    const recent = await db
      .select({
        id: games.id,
        config: games.config,
        finished: sql<boolean>`${games.result} is not null`,
      })
      .from(games)
      .where(eq(games.userId, userId))
      .orderBy(desc(games.createdAt))
      .limit(10)
    return { teams: exhibitionTeams, recent }
  },
  async create(userId: string, config: ExhibitionConfig, instant: boolean) {
    const seed = randomInt(1, 2147483647)
    const state = startExhibition(config, seed)
    const [game] = await db
      .insert(games)
      .values({
        userId,
        config,
        seed,
        live: instant ? null : state,
        result: instant ? simulateRemaining(state, seed) : null,
      })
      .returning()
    return view(game)
  },
  async get(userId: string, id: string) {
    const [game] = await db.select().from(games).where(owned(userId, id))
    return view(game)
  },
  async advance(userId: string, id: string, action: number | 'finish') {
    return db.transaction(async (tx) => {
      const scope = owned(userId, id)
      const [game] = await tx.select().from(games).where(scope).for('update')
      if (!game?.live) return view(game)
      const { live, seed } = game
      if (action !== 'finish') {
        if (action < live.play.sequence) return view(game)
        if (action !== live.play.sequence)
          throw new ErrorResponse(
            'Refresh to resume the current possession.',
            CODE.CONFLICT
          )
      }
      const result =
        action === 'finish'
          ? simulateRemaining(live, seed)
          : finishPossession(live, seed)
      const [updated] = await tx
        .update(games)
        .set({ result, live: result ? null : live })
        .where(scope)
        .returning()
      return view(updated)
    })
  },
}
