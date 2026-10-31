import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// On Vercel /api/* reaches the FastAPI service on the same origin. Locally it is proxied to
// the published API, or to another one (`GEOCLICK_API=http://127.0.0.1:8000 npm run dev`).
const api = {
  '/api': { target: process.env.GEOCLICK_API ?? 'https://geoclick-three.vercel.app', changeOrigin: true },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: api },
  preview: { proxy: api },
  test: {
    // e2e/ holds Playwright tests, run with `npm run test:e2e`.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
