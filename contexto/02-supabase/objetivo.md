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
| 2.2 ✅ | Funciones SQL de saldo (RPC transaccionales): alta y compra, reservar, liquidar con devolución por tarea, asignar desde la bolsa, tope mensual, cotización en SQL con la fórmula de `domain/effort.ts`; **datos de referencia** (adelantados del 2.4) | 57 pruebas de base: cotización igual a la del frontend en 1.302 combinaciones, liquidación igual a `settle()`, saldo = suma de movimientos; aplicado en Supabase, asesor sin hallazgos |
| 2.3 ✅ | Límite de Chile continental en PostGIS (de `procesamiento/limites/chile_continental.py`) y validación del área en la base | 69 pruebas de base: 9 áreas de borde iguales al navegador, CP-05 de punta a punta; aplicado en Supabase, asesor sin hallazgos |
| 2.4 ✅ | Cuentas: **las de ejemplo quedan solo en el modo de datos de ejemplo**; la base real parte vacía y el autor crea su propia cuenta de administrador | Decisión del autor (31-10-2026); procedimiento abajo |
| 2.5 ✅ | Frontend conectado (`VITE_DATOS=api`): Auth y perfil, saldo y movimientos, pagos simulados, organización, catálogo, soporte, con supabase-js; el mock sigue para las pruebas | 70 de base, 124 unitarias y 79 de interfaz (con el mock) en verde; recorrido de persona y organización contra Supabase y capturas del build `api` a 1440/768/390 |
| 2.6 ✅ | Vercel: proyecto enlazado a GitHub, variables de entorno, despliegue de `main` | Publicado en https://geoclick-three.vercel.app contra Supabase; recorrido de alta, pago, Créditos, Historial, Soporte y Nueva consulta en el sitio publicado; capturas a 1440/768/390 |

## Paso 2.6: el sitio publicado

- **Dirección:** https://geoclick-three.vercel.app. Proyecto de Vercel enlazado a `inakigittest/geoclick`, con
  directorio raíz `web` (Vite, `npm run build`, `dist`); cada push a `main` publica. `web/vercel.json` reescribe
  todas las rutas a `index.html` (las rutas profundas como `/consultar` responden 200).
- **Variables en Vercel** (no marcadas como Sensitive: las tres quedan en el código público por diseño):
  `VITE_DATOS=api`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Vite las escribe en el código al compilar:
  si se agregan o cambian, hay que hacer **Redeploy**. El nombre tiene que empezar con `VITE_`; sin el prefijo
  la variable no llega al navegador (pasó con la clave en el primer intento).
- **Cómo verificar que el sitio publicado está en modo `api`:** el código servido contiene el ref del proyecto
  de Supabase y una clave `sb_publishable_`, y no contiene las cuentas de ejemplo ni `sb_secret_`.
- **Supabase Auth** (Authentication → URL Configuration): Site URL = la dirección de Vercel;
  `http://localhost:5173/**` como redirección permitida. Importa cuando se usen enlaces por correo.
- **Pendiente para más adelante:** la API (objetivo 3) puede ir en otro proyecto de Vercel desde el mismo
  repositorio o en este; se decide en el objetivo 3. Supabase gratis pausa el proyecto tras una semana sin uso:
  entrar unos días antes de una presentación.

## Paso 2.5: el frontend contra Supabase

- **Cómo se elige:** `VITE_DATOS=api` usa `web/src/services/api/apiBackend.ts`; sin la variable (o `mock`) sigue el
  mock. Variables en `web/.env.example`: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (la clave publicable;
  la de servicio nunca va al frontend). En local están en `web/.env.development.local` (fuera de git), que solo
  lee `npm run dev`: el build y las pruebas de interfaz siguen con el mock y nunca escriben en la base.
- **Builds separados:** el compilador deja solo el servidor elegido. El build `api` no lleva las cuentas de
  ejemplo ni sus claves; el de ejemplo no lleva supabase-js. Ojo: sin `VITE_SUPABASE_URL` y la clave, el build
  `api` compila pero la app no arranca (Vercel debe tenerlas, paso 2.6).
- **Conectado:** registro (los datos van en `options.data` al disparador `crear_perfil`), ingreso, cierre y
  sesión (solo cuentas `activa`; una `pendiente_pago` retoma su pago); saldo y movimientos; paquetes, órdenes y
  pasarela simulada (`crear_orden`, `confirmar_pago`); tipo de usuario; organización (equipo, bolsa,
  `asignar_creditos`, `fijar_tope_mensual`, compra a la bolsa); catálogo (lectura; edición del `admin`, sin guardar aún el registro de cambios); soporte
  (reportar, `confirmar_cierre_incidencia`); estadísticas (solo las de incidencias por ahora).
- **Todavía no conectado (objetivo 3):** crear y procesar consultas. En modo `api`, Nueva consulta cotiza y
  valida igual, pero al confirmar avisa «El procesamiento de consultas todavía no está conectado…»; el historial
  queda vacío.
- **Rechazos:** las funciones SQL rechazan con `P0001` (`message` = código, `hint` = frase); el servidor `api`
  muestra la frase. `sin_permiso`, `sin_sesion` y `42501` son errores de sesión.
- **Migraciones nuevas:** `rut_disponible` (Supabase Auth oculta el error del disparador, así que el formulario
  pregunta antes si el RUT ya tiene cuenta) y `incidencia` con `on delete cascade` (borrar una cuenta que había
  reportado una incidencia fallaba).
- **Supabase Auth:** «Confirm email» desactivado en el proyecto, para que el alta abra sesión y pase directo
  al pago. Si se activa, el formulario avisa que se envió un correo en vez de fallar. El correo propio (Resend
  como SMTP de Supabase, con dominio verificado) queda para después del 2.6.
- **Correo de bienvenida:** con `api` no se envía (llega con el correo propio); el retorno del pago ya no lo
  menciona si no se envió.
- **Fechas:** las marcas de tiempo se muestran con su fecha y hora de Chile (antes, entre las 21:00 y la
  medianoche salían con el día siguiente, también en el mock).
- **Recorrido probado contra Supabase** (cuentas desechables, borradas al terminar; la base quedó vacía):
  persona (alta pagada, saldo 100, recarga rechazada, cambio de tipo, catálogo, soporte) y organización (alta
  pagada a la bolsa, asignación, tope mensual, RUT repetido rechazado); además, por la interfaz del build `api`:
  alta, pasarela, retorno, Créditos, Historial, Soporte y el aviso de Nueva consulta.

## Paso 2.4: cuentas en la base real

Decisión del autor: las cuentas de ejemplo (contraseña pública en `/ingresar`) no se crean en Supabase, porque
en el sitio publicado cualquiera podría entrar como administrador. Con `VITE_DATOS=api` la app no muestra
«Cuentas de ejemplo» ni «Datos de ejemplo · ver como» (paso 2.5).

**Crear la cuenta de administrador** (una vez, cuando la app ya esté conectada en el paso 2.5):

1. Crear una cuenta normal desde la app (`/crear-cuenta`) con el correo propio, y pagar el paquete x en la
   pasarela simulada para activarla.
2. Darle el rol desde la raíz del repo (solo quien tiene acceso al proyecto puede hacerlo; ningún dato del
   formulario puede dar este rol):

   ```
   npx supabase db query --linked "update public.perfil set rol = 'admin' where correo = '<correo>'"
   ```

Un administrador de organización no necesita esto: es quien crea la cuenta de la organización.

## Paso 2.3: Chile continental en la base

- `privado.limite_chile` guarda las dos regiones del frontend (`web/src/data/chileContinental.json`):
  `permitida` (tierra + 12 millas de mar, sin Argentina, Bolivia ni Perú) y `tierra` (sin islas oceánicas).
  La migración la genera `procesamiento/limites/migracion_sql.py` desde ese mismo archivo: navegador y base
  usan un solo límite. Si el límite cambia, se regenera el JSON con `chile_continental.py` y se escribe una
  migración nueva con `migracion_sql.py` (cambiando el nombre de la tabla destino o con un `truncate` previo).
- `privado.problemas_area(área, km²)` da los mismos rechazos que `validateArea`: `fuera_de_chile` con los
  km² fuera (si pasan del 1 % del área, por la simplificación de unos 400 m del borde) y `sin_tierra` (solo
  mar). `reservar_consulta` los suma a los de la solicitud.
- Casos probados contra el navegador: Santiago, Pichiquillaipe con su mar, Arica, Puerto Williams (aceptados);
  Mendoza, un área que cruza los Andes en Paso Los Libertadores, mar abierto y Rapa Nui (fuera de Chile);
  mar dentro de las 12 millas frente a Valparaíso (sin tierra). Los km² fuera difieren menos de 3 % entre
  PostGIS (elipsoide) y el navegador (esfera).

## Paso 2.2: funciones de saldo

Las llama la app por RPC (`supabase.rpc(...)`) o la API con el rol de servicio. En todas, el saldo y su
movimiento cambian en la misma transacción. Los rechazos llevan el código que ya usa el frontend en
`message`, los datos en `details` (JSON) y una frase en `hint`.

| Función | Quién | Qué hace |
|---|---|---|
| `cotizar(km², desde, hasta, servicios)` | todos, también `anon` | La cotización de `domain/effort.ts`, con la misma forma que `Quote` |
| disparador `crear_perfil` en `auth.users` | Supabase Auth | Perfil `pendiente_pago` con los datos del formulario (`options.data`): nombre, tipo de cuenta y de usuario, organización y RUT. Crea la organización y deja a quien la crea como `admin_org`. Los metadatos nunca dan rol `admin` |
| `crear_orden(paquete)` | usuario | Orden de pago: la cuenta pendiente solo paga el paquete x (alta); una organización compra para su bolsa y solo su administrador compra; pasarela según paquete y tipo de cuenta |
| `confirmar_pago(orden, aprobado, referencia)` | usuario (solo sus órdenes simuladas) y rol de servicio | Carga los créditos una vez, activa la cuenta en el alta; repetirla no cambia nada; una orden vencida queda anulada |
| `anular_ordenes_vencidas()` | rol de servicio | Para una tarea programada |
| `asignar_creditos(integrante, n)` / `fijar_tope_mensual(integrante, tope)` | `admin_org` | Bolsa −n e integrante +n juntos; tope nulo = sin tope |
| `cambiar_tipo_usuario(tipo)` | usuario | Normal ↔ avanzado, inmediato y sin costo |
| `confirmar_cierre_incidencia(id)` | usuario | Solo una incidencia propia y resuelta |
| `reservar_consulta(perfil, área GeoJSON, desde, hasta, servicios, comparar…)` | rol de servicio (la API) | Valida como `validateRequest` más lo que sabe el servidor (servicio apagado en el catálogo), cotiza, revisa tope mensual y saldo, crea la consulta y sus productos y descuenta |
| `liquidar_consulta(consulta, tareas_fallidas)` | rol de servicio | Estado final y devolución por tarea como `settle()`; liquidar dos veces no cambia nada |

- Las funciones que escriben saldos son `security definer` y viven en `privado`; la API expone funciones
  delgadas con el mismo nombre (recomendación del asesor de Supabase).
- `creditos_mes` se reinicia al cambiar el mes de Chile (`America/Santiago`). Para mostrar lo gastado en el
  mes, el frontend puede seguir sumando movimientos, como el mock.
- Los **datos de referencia** pasaron del 2.4 a este paso porque las funciones los necesitan:
  tipos de usuario, proveedores, servicios, tareas (con su orden), productos con principal y respaldo,
  paquetes (con su pasarela) y los parámetros de precio.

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
