// Native ES modules, because Vite and the built widgets are ES modules. See the `test` script for the flag they need.
module.exports = {
  testEnvironment: 'node',
  extensionsToTreatAsEsm: ['.ts'],
  transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json', useESM: true }] },
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  testRegex: '(\\.|/)spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/_e2e/', '/fixtures/', '/template/'],
  testTimeout: 60000,
};
