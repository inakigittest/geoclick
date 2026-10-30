# Para retomar

Última sesión: 31-10-2026. Objetivo 1 (frontend) terminado. **Objetivo 2 (Supabase): paso 2.0 listo**, en
`origin/main`. Pasos y diferencias del esquema con el Anexo A en `02-supabase/objetivo.md`.

## Dónde estamos

| Paso | Estado |
|---|---|
| 2.0 CLI de Supabase, migración base (12 tablas + agregados), RLS sin políticas, pruebas en PGlite | ✅ |
| **2.1 Políticas RLS por rol** | **Siguiente** |
| 2.2 Funciones SQL de saldo | |
| 2.3 Límite de Chile continental en PostGIS | |
| 2.4 Datos de referencia y cuentas de ejemplo | |
| 2.5 Frontend conectado con supabase-js | |
| 2.6 Vercel | |

Pruebas al cierre: 13 de base (`npm run db:test` en la raíz), 123 unitarias y 79 de interfaz en `web/`.

**Falta subir las migraciones al proyecto de Supabase** para probarlas en el Postgres 17 real. Lo hace el
autor (credenciales): `npx supabase login`, `npx supabase link --project-ref <ref>` y `npx supabase db push`
desde la raíz del repo.

## Paso 2.1, lo que hay que hacer

- Políticas por tabla y rol: cada usuario lee lo suyo (perfil, consultas, productos, reportes, movimientos,
  órdenes, incidencias); `admin_org` lee su organización, sus integrantes y la bolsa; `admin` lee todo y
  modifica el catálogo; `anon` y `authenticated` leen el catálogo público (tipos de usuario, servicios,
  tareas, productos activos, paquetes activos, parámetros de precio).
- Las escrituras de saldo no van por políticas sino por las funciones del paso 2.2.
- Funciones auxiliares `security definer` para leer el rol y la organización de quien consulta sin
  recursión de RLS.
- Pruebas: CP-13 y una matriz tabla × rol en `supabase/tests/`.

## Decisiones vigentes (detalle en `00-estado-y-decisiones.md`)

- Créditos por esfuerzo, por tarea: factor de área (×2 sobre 25 km²) y factor de período en tareas
  históricas (referencia 8 años, mínimo 0,5, máximo 1,5). Clima histórico va en Clima. Calibrado a la
  Tabla 10. Ver `01-frontend/creditos-y-pagos.md`.
- Entrega parcial: se devuelven los créditos de cada tarea que falla.
- Chile continental = tierra + 12 millas de mar, sin islas oceánicas ni países vecinos (Natural Earth).
- Pagos simulados con el mismo recorrido que Flow/Khipu; la cuenta nueva se activa al confirmar el pago.
- Cambio a usuario avanzado inmediato y sin costo, desde Créditos.
- Comparar períodos: casilla junto a Imágenes, sin costo extra; una sola leyenda para ambos mapas.
- Organizaciones: compras a la bolsa común; el administrador asigna y fija topes; los integrantes no compran.
- Portada: *El producto en acción*, con imágenes reales del reporte de San José de Maipo (`01-frontend/portada.md`).
- Logo: propuesta 02 «Clic sobre el terreno», cursor naranja sobre curvas en tinta, Sora solo en el nombre
  (`01-frontend/logo.md`).
- Dirección visual: taste-skill, modo app screens, estilo `framed-sheet` con la paleta turquesa del boceto.

## Cómo trabajar

- Un paso a la vez; al cerrar cada uno: pruebas en verde, capturas a 1440/768/390 revisadas, contexto
  actualizado, commit y push a `main` (Vercel despliega desde ahí).
- Comandos en `web/`: `npm run dev`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run lint`.
- Comandos en la raíz: `npm run db:test` (migraciones + pruebas en PGlite), `npx supabase …` (CLI).
- Los pasos sin cambios de interfaz (2.0 a 2.4) no llevan capturas.
- Capturas: build + `npx vite preview --port 4173` y un script de Playwright con `channel: 'chrome'`
  fuera del repo (carpeta temporal de la sesión).
- Para entrar a la app con datos de ejemplo: botones "Entrar como…" en `/ingresar` (clave `geoclick2026`).
  Integrantes de la organización de Rodrigo: `daniela.paredes@…` y `tomas.ilabaca@consultoramaullin.example.cl`.

## Pendientes anotados

- Límite de Chile en PostGIS (`procesamiento/limites/chile_continental.py`): paso 2.3.
- Funciones SQL de saldo para asignar créditos (bolsa −N y persona +N en una transacción) y para el tope
  mensual; `movimiento_credito` con `organizacion_id` para los movimientos de la bolsa.
- Gestión de incidencias por soporte (clasificar P1–P4, responder, resolver): objetivo 6.
- API: cotización con el número real de escenas; buscador de lugares vía Nominatim desde el servidor.
- Confirmar condiciones de uso de los mapas base de Esri sin clave.
- La carpeta `primera iteración/` ya está copiada en `web/` y fuera de git; se puede borrar.
