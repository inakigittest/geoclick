# Para retomar

Última sesión: 31-10-2026. Objetivo 1 (frontend) terminado. **Objetivo 2 (Supabase): pasos 2.0 a 2.4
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
| **2.5 Frontend conectado con supabase-js** | **Siguiente** |
| 2.6 Vercel | |

Pruebas al cierre: 69 de base (`npm run db:test` en la raíz), 123 unitarias y 79 de interfaz en `web/`.
Asesor de Supabase (`npx supabase db advisors --linked`) sin hallazgos.

La CLI tiene sesión iniciada y el proyecto enlazado: `npx supabase db push --linked` sube las migraciones
nuevas y `npx supabase db query --linked "<sql>"` consulta la base remota (solo lecturas para verificar;
pasar el SQL directo en la línea, no desde un archivo temporal).

## Paso 2.5, lo que hay que hacer

- `@supabase/supabase-js` en `web/` y un servidor `api` que implemente los contratos de
  `web/src/services/contracts.ts` con Supabase, al lado del mock; `VITE_DATOS=mock|api` elige
  (`web/src/services/index.ts`). Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la clave
  publicable; nunca la de servicio en el frontend). `.env.example` con los nombres, sin valores.
- Conectar: Auth (registro con `options.data` para el disparador, ingreso, cierre, sesión), perfil y tipo de
  usuario, saldo y movimientos, paquetes y órdenes (`crear_orden`, `confirmar_pago` desde la pasarela
  simulada), organización (perfiles del equipo, bolsa, `asignar_creditos`, `fijar_tope_mensual`), catálogo
  (lectura; edición del admin), soporte (incidencias propias, `confirmar_cierre_incidencia`), cotización.
- Las consultas (crear, avance, resultados) siguen en el mock hasta la API (objetivo 3): en modo `api`, la
  pantalla Nueva consulta debe decir que el procesamiento aún no está conectado, sin romper.
- Con `api`: ocultar «Cuentas de ejemplo» y «Datos de ejemplo · ver como»; RUT al disparador sin puntos.
- Mapear los rechazos (`message` = código, `details` = JSON) a los errores que ya usa el frontend.
- Auth: confirmar correo desactivado en el proyecto (el alta paga de inmediato) o decidir con el autor.
- Pruebas: las de interfaz siguen con el mock; prueba manual del recorrido contra Supabase.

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
