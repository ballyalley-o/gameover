import { buildStatistics, type StatGame, type StatPlayer } from '../../service/myleague/statistics-model'
import type { BoxPlayer, TeamBox } from '../../service/myleague/season-model'
const box = (id: string, points = 20, extra: Partial<BoxPlayer> = {}): BoxPlayer => ({ playerId: id, name: id, position: 'PG', minutes: 30, points, rebounds: 5, assists: 5, steals: 1, blocks: 1, turnovers: 2, fgm: 8, fga: 16, tpm: 2, tpa: 6, ftm: 2, fta: 2, ...extra })
const side = (id: string, players: BoxPlayer[], starters = players.map(p => p.playerId)): TeamBox => ({ teamId: id, name: id, score: players.reduce((s,p) => s+p.points,0), players, lineup: starters.map(playerId => ({ playerId, position: 'PG', minutes: 30 })) })
const game = (n: number, home: TeamBox, away: TeamBox, completed = true): StatGame => ({ id: String(n), gameNumber: n, homeTeamId: home.teamId, awayTeamId: away.teamId, status: completed ? 'completed' : 'scheduled', result: completed ? { version: 2, overtime: 0, home, away } : null })
const player = (id: string, teamId = 'a', experience: number | null = null): StatPlayer => ({ id, name: id, teamId, team: teamId, profile: { experience, previous: null } })

describe('season statistics and awards', () => {
  it('aggregates across all teams using weighted shooting percentages and excludes unplayed games', () => {
    const games = [game(1, side('a', [box('a', 30, { fgm: 1, fga: 2 })]), side('b', [box('b', 20)])), game(2, side('a', [box('a', 10, { fgm: 4, fga: 20 })]), side('b', [box('b', 40)])), game(3, side('a', []), side('b', []), false)]
    const s = buildStatistics(games, [player('a'), player('b', 'b'), player('dnp')])
    const a = s.players.find(p => p.playerId === 'a')!
    expect(a.games).toBe(2); expect(a.averages.points).toBe(20); expect(a.totals.points).toBe(40); expect(a.fgPct).toBeCloseTo(5/22)
    expect(s.players.find(p => p.playerId === 'dnp')?.fgPct).toBeNull()
    expect(s.leaders.points.map(p => p.playerId)).toEqual(['b','a'])
    expect(s.completedGames).toBe(2); expect(s.final).toBe(false); expect(s.winners).toEqual({})
  })
  it('caps leaders at five and award candidates at ten with deterministic ties', () => {
    const roster = Array.from({length: 16},(_,i) => box(String(i).padStart(2,'0')))
    const s = buildStatistics([game(1,side('a',roster),side('b',[]))],roster.map(p => player(p.playerId)))
    expect(s.leaders.points).toHaveLength(5); expect(s.awards.MVP).toHaveLength(10)
    expect(s.leaders.points.map(p => p.playerId)).toEqual(['00','01','02','03','04'])
    expect(s.winners.MVP?.playerId).toBe('00')
  })
  it('enforces rookie, improvement and bench eligibility without inferring missing data', () => {
    const players = [player('rookie','a',0),player('veteran','a',3),player('unknown'),player('bench','a',2)]
    players[1].profile!.previous = { games: 20, points: 5, rebounds: 1, assists: 1, steals: 0, blocks: 0, turnovers: 1 }
    const s = buildStatistics([game(1,side('a',players.map(p => box(p.id)), ['rookie','veteran','unknown']),side('b',[]))],players)
    expect(s.awards.ROY.map(p=>p.playerId)).toEqual(['rookie'])
    expect(s.awards.MIP.map(p=>p.playerId)).toEqual(['veteran'])
    expect(s.awards['Sixth Man'].map(p=>p.playerId)).toEqual(['bench'])
    players[1].profile!.previous!.points=100
    expect(buildStatistics([game(1,side('a',[box('veteran')]),side('b',[]))],players).awards.MIP).toEqual([])
  })
  it('requires attendance, minutes and shooting volume for leaders', () => {
    const games = Array.from({length:4},(_,i)=>game(i+1,side('a',i===0?[box('absent'),box('short',100,{minutes:5}),box('volume',10,{fga:1,fgm:1})]:[box('short',100,{minutes:5}),box('volume',10,{fga:1,fgm:1})]),side('b',[])))
    const s = buildStatistics(games,[player('absent'),player('short'),player('volume')])
    expect(s.leaders.points.map(p=>p.playerId)).toEqual(['volume'])
    expect(s.leaders.fgPct).toEqual([])
    expect(s.awards.MVP.map(p=>p.playerId)).toEqual(['volume'])
  })
  it('records positive/negative movements without mutating prior history and only finalizes at season end', () => {
    const a = game(1,side('a',[box('x',30)]),side('b',[box('y',20)]))
    const b = game(2,side('a',[box('x',10)]),side('b',[box('y',50)]))
    const players = [player('x'),player('y','b')]
    const first = buildStatistics([a,{...b,status:'scheduled',result:null}],players)
    const serialized = JSON.stringify(first)
    const last = buildStatistics([a,b],players,first)
    expect(last.leaders.points.map(p=>[p.playerId,p.movement])).toEqual([['y',1],['x',-1]])
    expect(last.final).toBe(true); expect(last.winners['Scoring Champion']?.playerId).toBe('y')
    expect(JSON.stringify(first)).toBe(serialized)
  })
  it('ignores zero-minute appearances and handles an empty season without winners or NaN', () => {
    const s=buildStatistics([game(1,side('a',[box('dnp',0,{minutes:0,fga:0,fgm:0})]),side('b',[]))],[player('dnp')])
    expect(s.players[0].games).toBe(0); expect(s.awards.MVP).toEqual([])
    const empty=buildStatistics([],[])
    expect(empty.final).toBe(false); expect(empty.winners).toEqual({}); expect(JSON.stringify(empty)).not.toContain('NaN')
  })
  it('uses weighted defensive and MVP formulas explicitly', () => {
    const s=buildStatistics([game(1,side('a',[box('p')]),side('b',[]))],[player('p')])
    expect(s.awards.MVP[0].value).toBe(44.5)
    expect(s.awards.DPOY[0].value).toBe(12)
  })
})
