import { playerAppearanceSchema } from '../../security/player-appearance'
describe('bounded player appearance metadata', () => {
  it('accepts partial supported drawing layers', () => {
    expect(playerAppearanceSchema.parse({ hair: 'locs', beard: 'full', skin: 2, headband: false })).toEqual({ hair: 'locs', beard: 'full', skin: 2, headband: false })
    expect(playerAppearanceSchema.parse({})).toEqual({})
  })
  it.each([{ skin: -1 }, { skin: 6 }, { hairColor: 5 }, { face: 4 }, { eyes: 3 }, { brows: 0.5 }, { mouth: '1' }, { background: 4 }, { hair: 'unknown' }, { beard: 'unknown' }, { headband: 'true' }, { markup: '<svg/>' }])('rejects invalid or unknown traits %p', value => {
    expect(playerAppearanceSchema.safeParse(value).success).toBe(false)
  })
})
