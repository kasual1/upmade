// Plain Node, not the Stencil preset of @upmade/core: the handler streams Web Responses, which needs Node's own
// fetch, Request, Response and ReadableStream.
module.exports = {
  testEnvironment: 'node',
  transform: { '^.+\\.tsx?$': ['ts-jest', { tsconfig: 'tsconfig.json' }] },
  testRegex: '(\\.|/)spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '/dist/'],
  testTimeout: 15000,
};
