# Para retomar

Última sesión: 31-10-2026. **Objetivo 1 (frontend) terminado**, pasos 1.0 a 1.10, en `origin/main`.

## Dónde estamos

El frontend completo funciona con datos de ejemplo detrás de las interfaces del informe (`web/src/services/contracts.ts`).
Pruebas al cierre: 123 unitarias (Vitest) y 79 de interfaz (Playwright), de ellas 35 de accesibilidad con axe
y la primera consulta solo con teclado en 4 pasos (K5). Build sin errores; 4 avisos de oxlint heredados del boceto.
Revisión final en `01-frontend/revision-final.md`.

**Sigue: confirmar con el autor el orden y los pasos del objetivo 2 (Supabase)** antes de empezar.

## Objetivo 2, propuesta de pasos (por confirmar)

| Paso | Contenido |
|---|---|
| 2.0 | Supabase CLI en el repo (`supabase/`), enlace al proyecto, migración base: las 12 tablas del Anexo A con PostGIS, más `orden_pago` y el estado de la cuenta |
| 2.1 | RLS por rol (usuario, `admin_org`, `admin`); pruebas de CP-13 (A no ve lo de B) |
| 2.2 | Funciones SQL de saldo (RPC transaccionales): comprar, reservar, liquidar con devolución por tarea, asignar desde la bolsa, tope mensual; los precios desde tablas, con la misma fórmula de `domain/effort.ts` |
| 2.3 | PostGIS: límite de Chile continental cargado una vez, área en `geography`, validación del área en la base |
| 2.4 | Datos semilla: tipos de usuario, paquetes, productos, proveedores y las cuentas de ejemplo |
| 2.5 | Conectar el frontend (`VITE_DATOS=api`): Auth y perfil, saldo y movimientos, historial, organización, catálogo, con supabase-js detrás de los mismos contratos; el mock sigue para pruebas |
| 2.6 | Vercel: proyecto enlazado a GitHub, variables de entorno, despliegue de `main` |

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
- Capturas: build + `npx vite preview --port 4173` y un script de Playwright con `channel: 'chrome'`
  fuera del repo (carpeta temporal de la sesión).
- Para entrar a la app con datos de ejemplo: botones "Entrar como…" en `/ingresar` (clave `geoclick2026`).
  Integrantes de la organización de Rodrigo: `daniela.paredes@…` y `tomas.ilabaca@consultoramaullin.example.cl`.

## Pendientes fuera del frontend (anotados para el objetivo 2 en adelante)

- Tablas nuevas o campos: `orden_pago` (con `proposito`), estado de la cuenta, RUT único, parámetros de
  precio en la base, límite de Chile en PostGIS (`procesamiento/limites/chile_continental.py`).
- Funciones SQL de saldo para asignar créditos (bolsa −N y persona +N en una transacción) y para el tope
  mensual; `movimiento_credito` con `organizacion_id` para los movimientos de la bolsa.
- Gestión de incidencias por soporte (clasificar P1–P4, responder, resolver): objetivo 6.
- API: cotización con el número real de escenas; buscador de lugares vía Nominatim desde el servidor.
- Confirmar condiciones de uso de los mapas base de Esri sin clave.
- La carpeta `primera iteración/` ya está copiada en `web/` y fuera de git; se puede borrar.
