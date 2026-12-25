import { z }                          from 'zod'
import { lineupPositions }            from './myleague/lineup-model'
import { seededRandom, type SimTeam } from './myleague/season-model'
import { tipOff }                     from './myleague/live-game'

// Finals year, champion, runner-up, losses by champion.
// https://www.nba.com/news/history-nba-champions
const finals = [
  [1980, 'LAL', 'PHI', 2],
  [1981, 'BOS', 'HOU', 2],
  [1982, 'LAL', 'PHI', 2],
  [1983, 'PHI', 'LAL', 0],
  [1984, 'BOS', 'LAL', 3],
  [1985, 'LAL', 'BOS', 2],
  [1986, 'BOS', 'HOU', 2],
  [1987, 'LAL', 'BOS', 2],
  [1988, 'LAL', 'DET', 3],
  [1989, 'DET', 'LAL', 0],
  [1990, 'DET', 'POR', 1],
  [1991, 'CHI', 'LAL', 1],
  [1992, 'CHI', 'POR', 2],
  [1993, 'CHI', 'PHX', 2],
  [1994, 'HOU', 'NYK', 3],
  [1995, 'HOU', 'ORL', 0],
  [1996, 'CHI', 'SEA', 2],
  [1997, 'CHI', 'UTA', 2],
  [1998, 'CHI', 'UTA', 2],
  [1999, 'SAS', 'NYK', 1],
] as const

// Original arcade ratings by position, then tempo. These are gameplay choices.
const franchises = {
  LAL: ['Los Angeles Lakers', 98, 87, 92, 83, 91, 94],
  BOS: ['Boston Celtics', 87, 85, 98, 94, 89, 77],
  PHI: ['Philadelphia 76ers', 87, 91, 95, 81, 96, 81],
  HOU: ['Houston Rockets', 82, 88, 85, 89, 98, 73],
  DET: ['Detroit Pistons', 96, 91, 84, 93, 86, 58],
  POR: ['Portland Trail Blazers', 88, 96, 86, 88, 83, 91],
  CHI: ['Chicago Bulls', 83, 99, 96, 92, 82, 78],
  PHX: ['Phoenix Suns', 93, 86, 84, 98, 80, 98],
  NYK: ['New York Knicks', 82, 88, 83, 90, 96, 51],
  ORL: ['Orlando Magic', 95, 85, 87, 82, 98, 84],
  SEA: ['Seattle SuperSonics', 95, 84, 86, 96, 81, 87],
  UTA: ['Utah Jazz', 96, 88, 85, 98, 79, 62],
  SAS: ['San Antonio Spurs', 85, 82, 86, 98, 94, 55],
} as const
const first =
  'Dex Jalen Max Ellis Corey Troy Nico Leon Vance Roy Andre Dax Wes Milo Cal Theo Marlon Cole Zeke Otto Len Micah Drew Ty'.split(
    ' '
  )
const last =
  'Frost Graves Bishop Stroud Pike Nash Stone Archer Banks Knox Vega King Carter Pierce Grant Hill Watts Blake Hayes Bennett Flynn Drake Price Silva Ford Wolf Clay Cruz Chase Rivers'.split(
    ' '
  )

export const exhibitionTeams = finals.flatMap(
  ([year, winner, runner, losses]) =>
    [winner, runner].map((code, index) => {
      const [name, ...ratings] = franchises[code]
      const id = code + '-' + year
      const seed = year * 101 + Object.keys(franchises).indexOf(code) * 729
      const rng = seededRandom(seed)
      const roster = Array.from({ length: 8 }, (_, i) => {
        const overall = Math.min(
          99,
          (i < 5 ? ratings[i] : 82 - i) +
            Math.floor(rng() * 5) -
            2 +
            (index === 0 ? 1 : 0)
        )
        return {
          name:
            first[(seed + i * 7) % first.length] +
            ' ' +
            last[(Math.floor(seed / 7) + i * 11) % last.length],
          id: id + '-' + i,
          position: lineupPositions[i % 5],
          overall,
          injured: i === 6,
        }
      })
      return {
        id,
        name,
        year,
        code,
        champion: index === 0,
        series: index === 0 ? '4–' + losses : losses + '–4',
        overall: Math.round(
          roster.slice(0, 5).reduce((sum, p) => sum + p.overall, 0) / 5
        ),
        pace: ratings[5],
        roster,
      }
    })
)
const pick = z
  .object({
    id: z
      .string()
      .refine((id) => exhibitionTeams.some((team) => team.id === id)),
    starters: z
      .array(z.number().int().min(0).max(7))
      .length(5)
      .refine((indices) => new Set(indices).size === 5),
  })
  .strict()
export const exhibitionSchema = z
  .object({
    home: pick,
    away: pick,
    minutes: z.union([z.literal(3), z.literal(6), z.literal(9), z.literal(12)]),
    era: z.enum(['1980s', '1990s', 'Modern']),
    shotClock: z.union([z.literal(18), z.literal(24), z.literal(30)]),
    neutral: z.boolean(),
    playoffs: z.boolean(),
    heal: z.boolean(),
  })
  .strict()
  .refine((c) => c.home.id !== c.away.id)
  .refine(
    (c) =>
      c.heal ||
      [c.home, c.away].every((p) =>
        p.starters.every(
          (i) => !exhibitionTeams.find((t) => t.id === p.id)?.roster[i]?.injured
        )
      )
  )
export type ExhibitionConfig = z.infer<typeof exhibitionSchema>

function buildTeam(config: ExhibitionConfig, side: 'home' | 'away'): SimTeam {
  const pick = config[side]
  const team = exhibitionTeams.find((t) => t.id === pick.id)!
  const players = team.roster.map((p) => ({
    ...p,
    playerId: p.id,
    offense: p.overall,
    defense: p.overall + (config.playoffs ? 8 : 0),
    passing: p.overall + (p.position === 'PG' ? 12 : 0),
    rebounding: p.overall + (['C', 'PF'].includes(p.position) ? 14 : -12),
    pace: team.pace - (config.playoffs ? 12 : 0),
  }))
  const reserves = players
    .map((_, i) => i)
    .filter((i) => !pick.starters.includes(i))
  const available = reserves.filter((i) => !players[i].injured || config.heal)
  const duration = config.minutes * 4
  const starter = Math.round(duration * (config.playoffs ? 0.85 : 0.75))
  const remaining = 5 * (duration - starter)
  const lineup = [...pick.starters, ...reserves].map((i, k) => {
    const rank = available.indexOf(i)
    const minutes =
      k < 5
        ? starter
        : rank < 0
          ? 0
          : Math.floor(remaining / available.length) +
            Number(rank < remaining % available.length)
    return {
      playerId: players[i].id,
      position: k < 5 ? lineupPositions[k] : ('BENCH' as const),
      minutes,
    }
  })
  return { id: team.id, name: team.year + ' ' + team.name, players, lineup }
}

export function startExhibition(config: ExhibitionConfig, seed: number) {
  const { minutes, shotClock, neutral, era } = config
  return tipOff(buildTeam(config, 'home'), buildTeam(config, 'away'), seed, {
    minutes,
    shotClock,
    neutral,
    era,
  })
}
