/**
 * Two Jest projects:
 *  - unit:        pure functions, no database or network. Runs anywhere in seconds.
 *  - integration: real HTTP calls (Supertest) against service apps with a real MongoDB.
 *                 Needs MONGO_URL (e.g. mongodb://localhost:27017). CI starts MongoDB as a service container.
 */
module.exports = {
  projects: [
    { displayName: 'unit', testEnvironment: 'node', testMatch: ['<rootDir>/tests/unit/**/*.test.js'] },
    { displayName: 'integration', testEnvironment: 'node', testMatch: ['<rootDir>/tests/integration/**/*.test.js'], setupFiles: ['<rootDir>/tests/integration/env.js'] },
  ],
  collectCoverageFrom: ['*/src/**/*.js', 'common/*.js', '!**/node_modules/**'],
};
