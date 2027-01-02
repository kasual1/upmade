// Most specs run in plain Node. Those that need a page say so with a `@jest-environment jsdom` comment.
module.exports = {
  testEnvironment: 'node',
  setupFiles: ['<rootDir>/jest.setup.cjs'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
    '/@ironcalc/.+\\.js$': '<rootDir>/jest.esm-transform.cjs',
  },
  transformIgnorePatterns: ['/node_modules/(?!@ironcalc/)'],
  testRegex: '(\\.|/)spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  testTimeout: 15000,
};
