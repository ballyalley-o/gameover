/// <reference types="jest" />
jest.mock('config/ssm.config', () => ({ getParamFromStore: jest.fn().mockResolvedValue('fixture-value') }))
jest.mock('../../utility', () => jest.requireActual('../../utility/combine'))
jest.mock('config/global', () => ({ GLOBAL: { APP_NAME: 'gameover', STAGE: 'test', SPORTSDATA_URL: 'https://example.invalid', SPORTSDATA_APIKEY: 'fixture-key', SPORTSDATA_HEADER: 'X-Fixture' } }))
import { getParamFromStore } from '../../config/ssm.config'
import { SSM_GET } from '../../config/ssm.global'
import { sportsdataHeaders } from '../../config/dir/sportsdata'
it('does not resolve AWS parameters merely by importing normal application configuration', () => {
  expect(getParamFromStore).not.toHaveBeenCalled()
})
it('uses configured feed credentials without an AWS call', async () => {
  const headers = await sportsdataHeaders()
  expect(Object.values(headers)).toEqual(['fixture-key'])
  expect(getParamFromStore).not.toHaveBeenCalled()
})
it('resolves a stored parameter only when explicitly requested', async () => {
  expect(await SSM_GET.DB_URI).toBe('fixture-value')
  expect(getParamFromStore).toHaveBeenCalledTimes(1)
})
