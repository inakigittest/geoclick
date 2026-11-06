# GeoClick!

Plataforma web para consultar información geoespacial de un área dibujada en un mapa, sin saber SIG.
Proyecto de Título de Iñaki Azúa Contreras, Ingeniería en Informática, INACAP (2026).

| Carpeta | Contenido |
|---|---|
| `web/` | Frontend: React + Vite + Leaflet |
| `supabase/` | Migraciones SQL (PostgreSQL + PostGIS, RLS, colas) |
| `api/` | API FastAPI y workers en Vercel |
| `procesamiento/` | Procesamiento geoespacial extraído del notebook de pruebas |

## Frontend

```bash
cd web
npm install
npm run dev     # servidor de desarrollo
npm test        # pruebas (Vitest)
npm run build
```

`VITE_DATOS=mock` usa datos de ejemplo y `VITE_DATOS=api` se conecta a Supabase y a la API (es el modo del
sitio publicado). En local, Vite reenvía `/api` a la API publicada; para usar una local:
`GEOCLICK_API=http://127.0.0.1:8000 npm run dev`. Los pagos siguen simulados.

## API (FastAPI)

Python con [uv](https://docs.astral.sh/uv/), como el procesamiento:

```bash
cd api
python -m uv sync                       # crea .venv con las versiones de uv.lock
python -m uv run pytest                 # pruebas (GEOCLICK_PRUEBA_REAL=1 suma la de Supabase real)
python -m uv run uvicorn main:app       # http://127.0.0.1:8000/api/health
```

La clave secreta de Supabase va en `api/.env.local` (ver `api/.env.example`, fuera de git) y en Vercel como
variable Sensitive. Nunca en `web/` ni con prefijo `VITE_`.

## Procesamiento (`procesamiento/`)

Python 3.12 con [uv](https://docs.astral.sh/uv/) (`python -m pip install --user uv`):

```bash
cd procesamiento
python -m uv sync                       # crea .venv con las versiones de uv.lock
python -m uv run pytest                 # pruebas; las marcadas `red` leen Planetary Computer
python -m uv run pytest -m "not red"    # sin internet
```

## Publicación (Vercel)

Un solo proyecto con [Vercel Services](https://vercel.com/docs/services), definido en `vercel.json`: el servicio
`web` (Vite) atiende el sitio y el servicio `api` (FastAPI) atiende `/api/*`. Cada push a `main` publica en
https://geoclick-three.vercel.app.

## Base de datos (Supabase)

```bash
npm install        # en la raíz: CLI de Supabase y PGlite
npm run db:test    # aplica las migraciones en PGlite (Postgres + PostGIS en WebAssembly) y las prueba
npx supabase db push   # sube las migraciones al proyecto enlazado (requiere `supabase login` y `supabase link`)
```

Las pruebas no necesitan Docker: `supabase/tests/supabase-stub.sql` imita lo que Supabase ya trae
(esquema `auth`, `auth.uid()`, roles `anon`, `authenticated` y `service_role`).

## Desarrollo local contra la base de desarrollo

Hay un segundo proyecto de Supabase, **Geoclick-dev**, con las mismas migraciones y sin datos reales, para probar
sin tocar el sitio publicado. `npm run desarrollo` (en la raíz) arranca la API (puerto 8000), el worker (8001) y la
web (http://localhost:5173) apuntando a ese proyecto, y despierta al worker cada pocos segundos, como lo hace pg_net
en producción. Necesita dos archivos fuera de git:

- `api/.env.desarrollo`: `SUPABASE_URL`, `SUPABASE_SECRET_KEY` y `WORKER_SECRET` del proyecto de desarrollo.
- `web/.env.desarrollo.local`: `VITE_DATOS=api`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` del mismo proyecto.

El lanzador se niega a arrancar si alguno apunta al proyecto de producción. Las migraciones nuevas se prueban
primero en desarrollo (`supabase link --project-ref <desarrollo>` en una copia de `supabase/`, para no cambiar el
enlace de esta carpeta) y después se suben a producción. Ctrl+C cierra las tres partes.

## Licencia

Copyright (C) 2026 Iñaki Azúa Contreras.

GeoClick! es software libre: puedes redistribuirlo y modificarlo bajo los términos de la
[GNU General Public License, versión 3](LICENSE) o (a tu elección) cualquier versión posterior, publicada por la
Free Software Foundation. Se distribuye con la esperanza de que sea útil, pero **sin ninguna garantía**; ver el
texto de la licencia para más detalles.

Las fuentes IBM Plex Sans de `procesamiento/geoclick_proc/fuentes/` conservan su propia licencia, la
[SIL Open Font License 1.1](procesamiento/geoclick_proc/fuentes/OFL.txt).
