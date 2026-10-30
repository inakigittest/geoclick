# Objetivo 2: Supabase

Tareas del informe: **T06** (Supabase y CI/CD en Vercel) y **T07** (autenticación y perfiles).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §5 (modelo de datos, Anexo A) y §11 (orden de construcción).

## Alcance

La base de datos del prototipo en Supabase (PostgreSQL 17 + PostGIS), con seguridad por filas, las
funciones de saldo, el límite de Chile continental y los datos de referencia; y el frontend conectado a
ella detrás de los mismos contratos (`web/src/services/contracts.ts`), sin cambiar sus pantallas.

Fuera de este objetivo: la API FastAPI y la cotización con el número real de escenas (objetivo 3), los
workers y Storage con resultados reales (objetivos 4 y 5), pgmq (colas, con la API).

## Pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 2.0 ✅ | CLI de Supabase en el repo (`supabase/config.toml`), migración base: las 12 tablas del Anexo A con PostGIS, más orden de pago, estado de la cuenta y el catálogo de tareas y servicios; RLS activado en todas las tablas sin políticas; pruebas en PGlite | 13 pruebas de base en verde (`npm run db:test`) |
| 2.1 ✅ | Políticas RLS por rol (usuario, `admin_org`, `admin`; `anon` lee el catálogo) | 29 pruebas de base (CP-13 y matriz tabla × rol); aplicado en Supabase y asesor de seguridad y rendimiento sin hallazgos |
| 2.2 | Funciones SQL de saldo (RPC transaccionales): alta y compra, reservar, liquidar con devolución por tarea, asignar desde la bolsa, tope mensual, cotización en SQL con la fórmula de `domain/effort.ts` | Mismos casos que las pruebas del mock; saldo y movimiento siempre juntos |
| 2.3 | Límite de Chile continental en PostGIS (de `procesamiento/limites/chile_continental.py`) y validación del área en la base | CP-03, CP-04 y CP-05 en SQL |
| 2.4 | Datos de referencia (tipos de usuario, servicios, tareas, productos, proveedores, paquetes, parámetros) en una migración; cuentas de ejemplo en `seed.sql` | La cotización en SQL calza con la Tabla 10 |
| 2.5 | Frontend conectado (`VITE_DATOS=api`): Auth y perfil, saldo y movimientos, historial, organización, catálogo, con supabase-js; el mock sigue para las pruebas | Pruebas de interfaz en verde con datos de ejemplo; recorrido manual contra Supabase |
| 2.6 | Vercel: proyecto enlazado a GitHub, variables de entorno, despliegue de `main` | Sitio publicado con la portada y la app contra Supabase |

## Paso 2.1: quién ve qué

| Datos | `anon` | usuario | `admin_org` | `admin` |
|---|---|---|---|---|
| Catálogo: tipos de usuario, servicios, tareas, productos, parámetros de precio | lee | lee | lee | lee y edita |
| Paquetes | activos | activos | activos | todos, edita |
| Proveedores (estado del interruptor) | — | — | — | lee y edita |
| Perfil | — | el propio; cambia solo su nombre | el propio y los de su organización | todos |
| Organización | — | la propia (nombre) | la propia | todas |
| Órdenes de pago | — | las propias | las propias | todas |
| Movimientos de créditos | — | los propios | los propios y los de la bolsa | todos |
| Consultas, sus productos, resultados y reportes | — | los de sus consultas | los de sus consultas | todos |
| Incidencias | — | las propias; reporta (sin prioridad) | igual | todas; clasifica, responde, resuelve |

- **Ninguna escritura de saldo** pasa por políticas: perfil, organización, órdenes y movimientos no se
  escriben desde la API. Lo hacen las funciones del paso 2.2.
- **Funciones auxiliares** en el esquema `privado` (no expuesto por la API): `rol_actual()`,
  `organizacion_actual()`, `es_admin()`, `administra(org)`. Son `security definer` para leer `perfil` sin
  que sus propias políticas se llamen en bucle, y siempre leen al usuario de la sesión.
- **Permisos por columna:** un usuario solo actualiza `perfil.nombre`, e inserta incidencias sin prioridad,
  estado ni respuesta. La confirmación del cierre de una incidencia va por función (2.2): una política de
  actualización también le habría dejado escribir la respuesta.
- `TRUNCATE` revocado a `anon` y `authenticated` (RLS no lo detiene).
- El caché de resultados es compartido entre cuentas, pero cada persona ve solo los resultados ligados a
  sus consultas.
- El integrante de una organización ve el nombre de su organización, no la bolsa ni el resto del equipo.

## Paso 2.0: lo que quedó

- **Herramientas** en la raíz (`package.json`): CLI de Supabase 2.121.0, PGlite 0.5.10 y su PostGIS
  0.2.10 (versiones con más de dos semanas). `npm run db:test` aplica las migraciones en una base nueva
  y corre `supabase/tests/*.test.ts` con Vitest.
- **Sin Docker:** la CLI necesita Docker para `supabase start`, y este equipo no lo tiene. Las migraciones
  se prueban en PGlite (Postgres 18 con PostGIS 3.6 en WebAssembly) con `supabase/tests/supabase-stub.sql`,
  que imita el esquema `auth` y los roles de Supabase. Se escribe SQL compatible con Postgres 15–18. La
  prueba en el Postgres 17 real se hace al subir las migraciones al proyecto (`supabase db push`).
- **Migraciones** (`supabase/migrations/`): `tipos`, `catalogo`, `cuentas`, `consultas`, `rls_base`.

### Diferencias con el Anexo A

Lo marcado **[Informe]** no se cambió; lo que sigue son agregados, salvo uno:

| Cambio | Por qué |
|---|---|
| **`producto.creditos` no existe**; el precio sale de `tarea.esfuerzo_base` (y `servicio`, `servicio_tarea`, `parametro_precio`) | Cobro por esfuerzo por tarea, aceptado el 30-10-2026; el frontend ya calcula así |
| `producto.tarea_codigo` | Cada producto pertenece a una tarea (IMG y NDVI salen de una sola lectura de Sentinel-2) |
| `perfil.estado` (`pendiente_pago`, `activa`, `suspendida`) y `perfil.correo` | La cuenta se activa al pagar el paquete x (P1); el administrador de la organización lista correos |
| `perfil.mes_creditos` | Mes al que corresponde `creditos_mes`, para reiniciarlo al cambiar de mes |
| Tabla `orden_pago` | Recorrido de Flow/Khipu (y del simulador): orden, confirmación idempotente, vencimiento a 15 min |
| `movimiento_credito.asignado_a` | En la bolsa, a quién se asignaron los créditos |
| `consulta.servicios`, `cotizacion` (jsonb) y `creditos_reservados` | La cotización reservada, tarea por tarea, para liquidar y devolver por tarea |
| `consulta.area_km2` es columna generada | Siempre `ST_Area(geography)`: nadie puede escribir otra cifra |
| `incidencia.respuesta`; `prioridad` puede ser nula | Soporte responde en la incidencia y clasifica después |
| `paquete.codigo` (x, 10x, 100x, planes) | El frontend nombra los paquetes así |
| RUT guardado sin puntos (`76354912-7`) y validado con módulo 11 en la base (`rut_valido`) | Unicidad sin depender de cómo se escribió; la prueba lo compara con `web/src/domain/rut.ts` |

### Pendiente de decidir (objetivo 4)

- Un `resultado` del Anexo A tiene una sola `ruta_storage` y un `formato`, pero un producto entrega varios
  archivos (PNG para el mapa, GeoTIFF, JSON con tablas). Propuesta: que `ruta_storage` sea la carpeta del
  resultado y `formato` el del archivo principal. Se decide con el worker.
