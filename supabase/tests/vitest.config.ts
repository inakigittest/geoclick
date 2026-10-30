import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Starting PGlite with PostGIS and applying every migration takes seconds, more on a busy machine.
    hookTimeout: 60_000,
    testTimeout: 30_000,
  },
})
