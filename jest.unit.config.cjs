module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src/test/unit'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: { module: 'CommonJS', target: 'ES2022', esModuleInterop: true, skipLibCheck: true, ignoreDeprecations: '5.0' }, diagnostics: false }] },
  moduleNameMapper: {
    '^gameover$': '<rootDir>/src/config/index.ts',
    '^(config|constant|controller|middleware|route|utility|locale|service|db)(/.*)?$': '<rootDir>/src/$1$2',
  },
  cacheDirectory: '/private/tmp/gameover-jest-unit-cache',
  clearMocks: true,
}
