// `npm run desarrollo`: the whole app on this machine against the DEVELOPMENT Supabase project (Geoclick-dev),
// never the published one. It starts the API (port 8000), the worker (8001) and the web (5173), and calls the
// worker every few seconds: in the development database Vault holds no worker URL, so nothing else wakes it.
//
// Settings: api/.env.desarrollo (SUPABASE_URL, SUPABASE_SECRET_KEY, WORKER_SECRET) and web/.env.desarrollo.local
// (VITE_*), both outside git. They win over api/.env.local, which points at production.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const PRODUCTION = 'rnaoiwxdrccsqdhhplqb'

function readEnv(file) {
  const env = {}
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/)
    if (m) env[m[1]] = m[2].trim()
  }
  return env
}

const dev = readEnv(join(root, 'api', '.env.desarrollo'))
const web = readEnv(join(root, 'web', '.env.desarrollo.local'))
for (const key of ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'WORKER_SECRET']) {
  if (!dev[key]) throw new Error(`api/.env.desarrollo no tiene ${key}`)
}
// A guard against pointing the local app at the published database by mistake.
if (dev.SUPABASE_URL.includes(PRODUCTION) || (web.VITE_SUPABASE_URL ?? '').includes(PRODUCTION)) {
  throw new Error('La configuración de desarrollo apunta al proyecto de PRODUCCIÓN: revisa los archivos .env de desarrollo')
}

const children = []
function start(name, command, args, cwd, env) {
  const child = spawn(command, args, { cwd: join(root, cwd), env: { ...process.env, ...env }, shell: process.platform === 'win32' })
  const prefix = (line) => line && console.log(`[${name}] ${line}`)
  child.stdout.on('data', (d) => String(d).split(/\r?\n/).forEach(prefix))
  child.stderr.on('data', (d) => String(d).split(/\r?\n/).forEach(prefix))
  child.on('exit', (code) => console.log(`[${name}] terminó (${code})`))
  children.push(child)
}

// SITIO_URL: where Flow sends the person back (step 10.4); its own call to /api/pagos/flow/confirmacion cannot reach
// this computer, so the return settles the payment.
start('api', 'python', ['-m', 'uv', 'run', 'uvicorn', 'main:app', '--port', '8000'], 'api', { ...dev, SITIO_URL: 'http://localhost:5173' })
start('worker', 'python', ['-m', 'uv', 'run', '--with', 'uvicorn==0.54.0', 'uvicorn', 'main:app', '--port', '8001'], 'procesamiento', dev)
start('web', 'npm', ['run', 'dev', '--', '--mode', 'desarrollo'], 'web', {
  GEOCLICK_API: 'http://127.0.0.1:8000',
  GEOCLICK_WORKER: 'http://127.0.0.1:8001',
})

// What pg_net does on the published site: wake the worker. Each call drains its queue and returns.
async function drain(queue) {
  for (;;) {
    try {
      const r = await fetch(`http://127.0.0.1:8001/worker/${queue}`, { method: 'POST', headers: { 'X-Worker-Secret': dev.WORKER_SECRET } })
      const body = r.ok ? await r.json() : null
      if (body && JSON.stringify(body).match(/"(listo|cache|no_disponible|reintento)"/)) console.log(`[cola ${queue}] ${JSON.stringify(body)}`)
    } catch {
      // The worker is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 4000))
  }
}
setTimeout(() => { drain('rapida'); drain('historica') }, 8000)

console.log('Desarrollo: web http://localhost:5173 · API :8000 · worker :8001 · base Geoclick-dev. Ctrl+C para salir.')
// On Windows each child runs under a shell: killing the shell leaves uvicorn and Vite running, so the whole
// tree goes.
function stopAll() {
  for (const child of children) {
    if (process.platform === 'win32') spawn('taskkill', ['/T', '/F', '/PID', String(child.pid)], { stdio: 'ignore' })
    else child.kill()
  }
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stopAll(); setTimeout(() => process.exit(0), 500) })
