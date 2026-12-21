const unit = require('./jest.unit.config.cjs')
module.exports = {
  ...unit,
  roots: ['<rootDir>/src/test/postgres'],
  testMatch: ['<rootDir>/src/test/postgres/*.test.ts'],
  setupFiles: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^gameover$': '<rootDir>/src/test/postgres/runtime.ts',
    '^config/dir$': '<rootDir>/src/config/dir/path.ts',
    ...Object.fromEntries(Object.entries(unit.moduleNameMapper).filter(([key]) => key !== '^gameover$')),
  },
  cacheDirectory: '/private/tmp/gameover-jest-postgres-cache',
  testTimeout: 30000,
}
