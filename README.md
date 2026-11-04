# GeoClick!

Plataforma web para consultar información geoespacial de un área dibujada en un mapa, sin saber SIG.
Proyecto de Título de Iñaki Azúa Contreras, Ingeniería en Informática, INACAP (2026).

| Carpeta | Contenido |
|---|---|
| `web/` | Frontend: React + Vite + Leaflet |
| `supabase/` | Migraciones SQL (PostgreSQL + PostGIS, RLS, colas) |
| `api/` | API FastAPI y workers en Vercel |
| `procesamiento/` | Procesamiento geoespacial extraído del notebook de pruebas |
| `contexto/` | Estado del desarrollo, decisiones y plan por objetivo |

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

```bash
cd api
python -m venv .venv
.venv/Scripts/python -m pip install fastapi==0.162.0 httpx==0.28.1 "pyjwt[crypto]==2.15.1" cryptography==50.0.2 pytest==9.2.0 uvicorn==0.54.0
.venv/Scripts/python -m pytest              # pruebas (GEOCLICK_PRUEBA_REAL=1 suma la de Supabase real)
.venv/Scripts/python -m uvicorn main:app    # http://127.0.0.1:8000/api/health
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

## Licencia

Copyright (C) 2026 Iñaki Azúa Contreras.

GeoClick! es software libre: puedes redistribuirlo y modificarlo bajo los términos de la
[GNU General Public License, versión 3](LICENSE) o (a tu elección) cualquier versión posterior, publicada por la
Free Software Foundation. Se distribuye con la esperanza de que sea útil, pero **sin ninguna garantía**; ver el
texto de la licencia para más detalles.

Las fuentes IBM Plex Sans de `procesamiento/geoclick_proc/fuentes/` conservan su propia licencia, la
[SIL Open Font License 1.1](procesamiento/geoclick_proc/fuentes/OFL.txt).
