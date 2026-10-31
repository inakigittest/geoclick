# Para retomar

Última sesión: 31-10-2026. Objetivo 1 (frontend) terminado. **Objetivo 2 (Supabase): pasos 2.0 a 2.5
listos**, en `origin/main` y aplicados en el proyecto de Supabase `rnaoiwxdrccsqdhhplqb`
(Postgres 17.6, PostGIS 3.3.7). Detalle en `02-supabase/objetivo.md`.

## Dónde estamos

| Paso | Estado |
|---|---|
| 2.0 CLI de Supabase, migración base (12 tablas + agregados), pruebas en PGlite | ✅ |
| 2.1 Políticas RLS por rol | ✅ |
| 2.2 Funciones de saldo y datos de referencia | ✅ |
| 2.3 Límite de Chile continental en PostGIS | ✅ |
| 2.4 Cuentas: las de ejemplo solo en modo ejemplo; la base real parte vacía | ✅ |
| 2.5 Frontend conectado con supabase-js (`VITE_DATOS=api`); consultas aún en el mock | ✅ |
| **2.6 Vercel** | **Siguiente** |

Pruebas al cierre: 70 de base (`npm run db:test` en la raíz), 124 unitarias y 79 de interfaz en `web/`.
Asesor de Supabase (`npx supabase db advisors --linked`) sin hallazgos.

La CLI tiene sesión iniciada y el proyecto enlazado: `npx supabase db push --linked` sube las migraciones
nuevas y `npx supabase db query --linked "<sql>"` consulta la base remota (solo lecturas para verificar;
pasar el SQL directo en la línea, no desde un archivo temporal).

## Paso 2.6, lo que hay que hacer

- Proyecto de Vercel enlazado al repositorio de GitHub, con directorio raíz `web/` (Vite: `npm run build`,
  salida `dist`) y reescritura de todas las rutas a `index.html` (es un SPA con react-router).
- Variables de entorno en Vercel: `VITE_DATOS=api`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la
  publicable). Sin la URL y la clave, el build `api` compila pero la app no arranca.
- En Supabase (Authentication → URL Configuration): `Site URL` con la dirección de Vercel y las direcciones
  de vista previa como redirecciones permitidas (sin pisar la configuración con `supabase config push`).
- Revisar el sitio publicado: portada, alta con pago simulado, ingreso, Créditos; luego el autor crea su cuenta
  de administrador (`02-supabase/objetivo.md`, paso 2.4).
- Después del 2.6 (a decidir con el autor): Resend como servidor de correo de Supabase, que necesita un dominio
  verificado; con él se reactiva «Confirm email».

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
- Modo `api` en local: `npm run dev` en `web/` lee `web/.env.development.local` (fuera de git). Las pruebas
  contra Supabase usan correos `geoclick.prueba.*@mailinator.com` y se borran al terminar
  (`delete from auth.users where email like 'geoclick.prueba.%'`).
- Capturas: build + `npx vite preview --port 4173` y un script de Playwright con `channel: 'chrome'`
  fuera del repo (carpeta temporal de la sesión).
- Para entrar a la app con datos de ejemplo: botones "Entrar como…" en `/ingresar` (clave `geoclick2026`).
  Cuentas de ejemplo con nombre de rol: `usuario@example.cl`, `admin.org@consultoramaullin.example.cl`,
  `admin@example.cl`; integrantes `integrante1@…` e `integrante2@consultoramaullin.example.cl`.

## Pendientes anotados

- Límite de Chile en PostGIS (`procesamiento/limites/chile_continental.py`): paso 2.3.
- Funciones SQL de saldo para asignar créditos (bolsa −N y persona +N en una transacción) y para el tope
  mensual; `movimiento_credito` con `organizacion_id` para los movimientos de la bolsa.
- Gestión de incidencias por soporte (clasificar P1–P4, responder, resolver): objetivo 6.
- API: cotización con el número real de escenas; buscador de lugares vía Nominatim desde el servidor.
- Confirmar condiciones de uso de los mapas base de Esri sin clave.
- La carpeta `primera iteración/` ya está copiada en `web/` y fuera de git; se puede borrar.
