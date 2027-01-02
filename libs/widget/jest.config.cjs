// Most specs run in plain Node. Those that need a page say so with a `@jest-environment jsdom` comment.
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testRegex: '(\\.|/)spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  globals: { SDK_VERSION: '0.0.0-test' },
  testTimeout: 15000,
};
