import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    // a test that draws on a canvas asks for jsdom in its first line
    environment: 'node',
    environmentOptions: { jsdom: { url: 'http://localhost' } },
    include: ['src/**/*.test.ts'],
    // catches a hang: the slowest test took 15 s on a busy machine
    testTimeout: 60000,
  },
})
