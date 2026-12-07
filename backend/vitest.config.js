const { defineConfig } = require('vitest/config');

module.exports = defineConfig({
  test: {
    globals: true,
    environment: 'node',
    globalSetup: './tests/globalSetup.js',
    setupFiles: ['./tests/envSetup.js'],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
