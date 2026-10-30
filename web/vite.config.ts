import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    // e2e/ holds Playwright tests, run with `npm run test:e2e`.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
