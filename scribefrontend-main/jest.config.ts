import type { Config } from 'jest'

const config: Config = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { esModuleInterop: true, jsx: 'react' } }],
  },
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  testMatch: [
    '**/tests/unit/**/*.test.ts',
    '**/tests/integration/**/*.test.ts',
    '**/tests/security/**/*.test.ts',
  ],
  testPathIgnorePatterns: ['<rootDir>/tests/security/live/'],
  moduleFileExtensions: ['ts', 'tsx', 'js'],
  // Prevent Next.js server internals from running during tests
  transformIgnorePatterns: ['/node_modules/(?!(@google/generative-ai)/)'],
}

export default config
