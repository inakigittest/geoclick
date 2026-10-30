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

Por ahora el frontend funciona con datos de ejemplo y pagos simulados; no se conecta a ningún servicio real.

## Base de datos (Supabase)

```bash
npm install        # en la raíz: CLI de Supabase y PGlite
npm run db:test    # aplica las migraciones en PGlite (Postgres + PostGIS en WebAssembly) y las prueba
npx supabase db push   # sube las migraciones al proyecto enlazado (requiere `supabase login` y `supabase link`)
```

Las pruebas no necesitan Docker: `supabase/tests/supabase-stub.sql` imita lo que Supabase ya trae
(esquema `auth`, `auth.uid()`, roles `anon`, `authenticated` y `service_role`).
