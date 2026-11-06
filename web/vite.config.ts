import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// On Vercel /api/* reaches the FastAPI service on the same origin. Locally it is proxied to
// the published API, or to another one (`GEOCLICK_API=http://127.0.0.1:8000 npm run dev`).
// With a local worker too (`npm run desarrollo`), the API keeps this server's host, so it reaches
// the worker through /worker here, as it does on Vercel.
const worker = process.env.GEOCLICK_WORKER
const api = {
  '/api': { target: process.env.GEOCLICK_API ?? 'https://geoclick-three.vercel.app', changeOrigin: !worker },
  ...(worker ? { '/worker': { target: worker, changeOrigin: false } } : {}),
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
