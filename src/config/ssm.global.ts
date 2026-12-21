import { getParamFromStore } from './ssm.config'
import { SSM_DIR } from './dir/ssm'

export const SSM_GET = {
  get DB_URI() { return getParamFromStore({ Name: SSM_DIR.DB_URI, WithDecryption: true }) },
  get SPORTSDATA_APIKEY() { return getParamFromStore({ Name: SSM_DIR.SPORTSDATA_APIKEY, WithDecryption: true }) },
  get SPORTSDATA_AUTH_HEADER() { return getParamFromStore({ Name: SSM_DIR.SPORTSDATA_AUTH_HEADER, WithDecryption: false }) }
}
