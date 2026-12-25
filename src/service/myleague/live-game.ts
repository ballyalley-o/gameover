import {
  seededRandom,
  type LeagueGameResult,
  type SimTeam,
  type TeamBox,
} from './season-model'

type Side    = 'home' | 'away'
type Rating  = 'offense' | 'defense' | 'pace' | 'passing' | 'iq' | 'rebounding'
type Ratings = Record<Rating, number>

// All player references are indexes into the immutable tip-off roster for that side.
export interface Play {
  periodSeconds?: number
  sequence      : number
  period        : number
  clock         : number
  seconds       : number
  shotClock     : number
  side          : Side
  home          : number[]
  away          : number[]
  handler       : number
  passer        : number
  shooter       : number
  defender      : number
  kind          : 'turnover' | 'foul' | 'shot'
  steal         : boolean
  block         : boolean
  three         : boolean
  freeThrows    : boolean[]
  points        : number
  assist        : boolean
  rebound       : { side: Side; player: number } | null
}
export interface GameRules {
  minutes  : number
  neutral  : boolean
  shotClock: number
  era      : '1980s' | '1990s' | 'Modern'
}
export interface LiveGame {
  rules    ?: GameRules
  box       : LeagueGameResult
  ratings   : Record<Side, Ratings[]>
  rotations : Record<Side, number[][]>
  play      : Play
  recent    : Play[]
}
const other = (side: Side) => (side === 'home' ? 'away' : 'home')
const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n))

// Allocate one-minute units. Reserve compulsory minutes first, then favor
// players behind their target share. Substitutions take effect at possession breaks.
function rotation(team: SimTeam, duration: number) {
  const remaining = team.lineup.map((p) => p.minutes)
  return Array.from({ length: duration }, (_, minute) => {
    const priority = (i: number) => {
      const total = team.lineup[i].minutes
      if (remaining[i] === duration - minute) return 100
      if (minute === 0 && i < 5) return 50
      return (total * (minute + 1)) / duration - (total - remaining[i])
    }
    const five = remaining
      .map((_, i) => i)
      .filter((i) => remaining[i] > 0)
      .sort((a, b) => priority(b) - priority(a))
      .slice(0, 5)
      .sort((a, b) => a - b)
    for (const i of five) remaining[i]--
    return five
  })
}

function snapshot(team: SimTeam, duration: number) {
  const roster = team.lineup.map(
    (slot) => team.players.find((p) => p.id === slot.playerId)!
  )
  const ratings = roster.map((p) => {
    const fallback = p.overall ?? 50
    return {
      offense: p.offense ?? fallback,
      defense: p.defense ?? fallback,
      pace: p.pace ?? fallback,
      passing: p.passing ?? fallback,
      iq: p.iq ?? fallback,
      rebounding: p.rebounding ?? fallback,
    }
  })
  const box: TeamBox = {
    teamId : team.id,
    name   : team.name,
    score  : 0,
    lineup : structuredClone(team.lineup),
    players: team.lineup.map((s, i) => ({
      playerId: s.playerId,
      name: roster[i].name,
      avatar: {
        playerId: roster[i].playerId,
        appearance: roster[i].appearance,
      },
      position : s.position,
      minutes  : s.minutes,
      points   : 0,
      rebounds : 0,
      assists  : 0,
      steals   : 0,
      blocks   : 0,
      turnovers: 0,
      fgm      : 0,
      fga      : 0,
      tpm      : 0,
      tpa      : 0,
      ftm      : 0,
      fta      : 0,
    })),
  }
  return { box, ratings, rotation: rotation(team, duration) }
}

function plan(
  state: Pick<LiveGame, 'ratings' | 'rotations' | 'rules'>,
  seed: number,
  previous?: Play
): Play {
  const sequence      = (previous?.sequence ?? 0) + 1
  const rng           = seededRandom(seed + Math.imul(sequence, 0x9e3779b1))
  const newPeriod     = !previous || previous.clock === previous.seconds
  const period        = (previous?.period ?? 0) + Number(newPeriod)
  const minutes       = state.rules?.minutes ?? 12
  const periodSeconds = period > 4 ? 300 : minutes * 60
  const clock         = newPeriod ? periodSeconds : previous.clock - previous.seconds
  const minute        =
    (period - 1) * minutes + Math.floor((periodSeconds - clock) / 60)
  const five = (side: Side) =>
    period > 4 ? [0, 1, 2, 3, 4] : state.rotations[side][minute]
  const units = { home: five('home'), away: five('away') }
  const side: Side = newPeriod
    ? period === 1 || period === 4 || (period > 4 && rng() < 0.5)
      ? 'home'
      : 'away'
    : (previous.rebound?.side ?? other(previous.side))
  const defense   = other(side)
  const putback   = !newPeriod && previous.side === side
  const shotClock = putback ? 14 : (state.rules?.shotClock ?? 24)
  const era       = state.rules?.era
  const choose    = (team: Side, key: Rating, exclude?: number) => {
    const pool   = units[team].filter((i) => i !== exclude)
    const weight = (i: number) => Math.max(5, state.ratings[team][i][key])
    let   draw   = pool.reduce((sum, i) => sum + weight(i), 0) * rng()
    return pool.find((i) => (draw -= weight(i)) <= 0) ?? pool[0]
  }
  const average = (team: Side, key: Rating) =>
    units[team].reduce((sum, i) => sum + state.ratings[team][i][key], 0) / 5
  const pace   = (average(side, 'pace') + average(defense, 'pace')) / 2
  const target = Math.round(
    (putback ? 6 + 7 * rng() : 10 + 12 * rng()) -
      (pace - 50) * 0.05 +
      (era === '1990s' ? 1 : era === '1980s' ? -1 : 0)
  )
  // Leave enough time for the last play without exceeding the possession clock.
  let   seconds                       = clamp(target, 6, shotClock)
  if    (clock - seconds < 6) seconds = clock <= shotClock ? clock : clock - 6
  const shooter                       = choose(side, 'offense')
  const passer                        = choose(side, 'passing', shooter)
  const receiver                      = !newPeriod
    ? (previous.rebound?.player ??
      (previous.steal ? previous.defender : undefined))
    : undefined
  const handler =
    receiver !== undefined && units[side].includes(receiver)
      ? receiver
      : units[side][0]
  const defender   = choose(defense, 'defense')
  const skill      = state.ratings[side][shooter]
  const resistance = average(defense, 'defense')
  const play: Play = {
    ...(state.rules ? { periodSeconds } : {}),
    sequence,
    period,
    clock,
    seconds,
    shotClock,
    side,
    ...units,
    handler,
    passer,
    shooter,
    defender,
    kind      : 'shot',
    steal     : false,
    block     : false,
    three     : false,
    freeThrows: [],
    points    : 0,
    assist    : false,
    rebound   : null,
  }
  if (rng() < clamp(0.14 - (skill.iq - resistance) * 0.0007, 0.06, 0.22)) {
    play.kind  = 'turnover'
    play.steal = rng() < 0.65
    return play
  }
  if (rng() < 0.13) {
    play.kind = 'foul'
    play.freeThrows = [0, 1].map(
      () => rng() < clamp(0.65 + (skill.offense - 50) * 0.003, 0.5, 0.95)
    )
    play.points = play.freeThrows.filter(Boolean).length
    if (play.freeThrows[1]) return play
  } else {
    const perimeter = units[side].indexOf(shooter) < 3
    play.three =
      rng() <
      (era === '1980s'
        ? perimeter
          ? 0.11
          : 0.03
        : era === '1990s'
          ? perimeter
            ? 0.26
            : 0.09
          : perimeter
            ? 0.42
            : 0.23)
    const probability = clamp(
      (play.three ? 0.32 : 0.48) +
        (skill.offense - 50) * 0.002 -
        (resistance - 50) * 0.0015 +
        (side === 'home' && !state.rules?.neutral ? 0.012 : 0),
      0.2,
      0.75
    )
    if (rng() < probability) {
      play.points = play.three ? 3 : 2
      play.assist = rng() < 0.6
      return play
    }
    play.block = !play.three && rng() < 0.08
  }
  const board = rng() < 0.23 ? side : defense
  play.rebound = { side: board, player: choose(board, 'rebounding') }
  return play
}

export function tipOff(
home  : SimTeam,
away  : SimTeam,
seed  : number,
rules?: GameRules
)     : LiveGame {
  const duration = (rules?.minutes ?? 12) * 4
  const h = snapshot(home, duration),
    a = snapshot(away, duration)
  const state = {
    ...(rules ? { rules } : {}),
    ratings: { home: h.ratings, away: a.ratings },
    rotations: { home: h.rotation, away: a.rotation },
  }
  return {
    ...state,
    box: { version: 2, overtime: 0, home: h.box, away: a.box },
    recent: [],
    play: plan(state, seed),
  }
}

// Mutate only the locked database snapshot. Never roll the next play before
// the current one has been acknowledged, including the final play of a quarter.
export function finishPossession(
  live: LiveGame,
  seed: number
): LeagueGameResult | null {
  const { box, play: p }  = live
  const team              = box[p.side],
        shooter           = team.players[p.shooter],
        defender          = box[other(p.side)].players[p.defender]
        team.score       += p.points
        shooter.points   += p.points
  if (p.kind === 'turnover') {
    shooter.turnovers++
    if (p.steal) defender.steals++
  } else if (p.kind === 'foul') {
    shooter.fta += 2
    shooter.ftm += p.points
  } else {
    shooter.fga++
    if (p.three) shooter.tpa++
    if (p.points) {
      shooter.fgm++
      if (p.three) shooter.tpm++
      if (p.assist) team.players[p.passer].assists++
    }
    if (p.block) defender.blocks++
  }
  if (p.rebound) box[p.rebound.side].players[p.rebound.player].rebounds++
  if (p.clock === p.seconds && p.period >= 4) {
    if (box.home.score !== box.away.score) return box
    box.overtime++
    for (const team of [box.home, box.away])
      for (const player of team.players.slice(0, 5)) player.minutes += 5
  }
  live.recent = [p, ...live.recent.slice(0, 11)]
  live.play = plan(live, seed, p)
  return null
}

/** Continue the same pending play, ratings, rotations and random sequence as live playback. */
export function simulateRemaining(
  live: LiveGame,
  seed: number
): LeagueGameResult {
  // Bound work inside the game transaction even if a malformed clock cannot expire.
  for (let i = 0; i < 1000; i++) {
    const result = finishPossession(live, seed)
    if (result) return result
  }
  throw new Error('The game could not finish within the possession limit.')
}
