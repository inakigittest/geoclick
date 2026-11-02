# Objetivo 7: pruebas CP-01 a CP-16, carga, seguridad y monitoreo

Tareas del informe: **T14** (pruebas unitarias y de integración, continuas) y **T15** (QA: sistema, carga y seguridad).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §10 (KPI, OLA-01, Tabla 53 y herramientas) y §3 (monitoreo con UptimeRobot).

**Estado: propuesta (01-11-2026), por confirmar con el autor.**

## Lo que ya existe

- **Pruebas automatizadas:** 111 de base (PGlite: saldos, RLS, colas, worker, vencimiento), 80 de la API, 114 de
  procesamiento (92 locales y 22 con datos reales), 144 unitarias y 82 de interfaz en `web/` (Playwright con datos de
  ejemplo, incluida una revisión de accesibilidad con axe).
- **Verificaciones en el sitio** hechas paso a paso: K1 (4.7), K9 y CP-14 (5.6), reporte (6.2), descargas (6.3),
  soporte (6.4), estadísticas y CP-11 (6.5), vencimiento (6.6).
- **No hay:** integración continua (GitHub Actions), medición de cobertura, prueba de carga, escaneo de seguridad ni
  monitoreo externo. En este equipo no están instalados Docker (para OWASP ZAP) ni k6.

## Casos de prueba (Tabla 53): dónde están

| CP | Caso | Hoy | Falta |
|---|---|---|---|
| CP-01 | Registro válido: cuenta y correo | Base, interfaz; **en el sitio con correo real** (01-11-2026): confirmación de correo por Gmail SMTP, enlace, pago del paquete x, cuenta activa | — |
| CP-02 | Contraseña incorrecta: error y sin token | Interfaz (mock), API | Comprobarlo en el sitio |
| CP-03 | 3 km² en Chile: consulta pendiente | API, interfaz; en el sitio (3.3) | — |
| CP-04 | Normal con 30 km²: rechazo y oferta de avanzado | Base, API, interfaz | Comprobarlo en el sitio |
| CP-05 | Fuera de Chile: rechazo | Base, API, interfaz | Comprobarlo en el sitio |
| CP-06 | Imagen con fecha de captura y fuente | Interfaz; en el sitio (4.2, 4.6) | — |
| CP-07 | NDVI: leyenda −1 a 1 y fecha | Interfaz; en el sitio (4.6) | — |
| CP-08 | Open-Meteo caído: NASA POWER, con la fuente | Unitaria (respaldo con transporte simulado) | Simularlo en el sitio (ver 7.1) |
| CP-09 | Comparar dos períodos: misma escala y leyenda | Interfaz (mock) | Comprobarlo en el sitio |
| CP-10 | PDF con área, productos, fuentes y fecha | Unitaria; en el sitio (6.2) | — |
| CP-11 | Sin rol admin no modifica el catálogo | Base, interfaz; en el sitio (6.5) | — |
| CP-12 | 20 consultas rápidas simultáneas de 25 km²: P95 ≤ 15 s | — | La prueba de carga (7.2) |
| CP-13 | A pide la consulta de B: rechazo por RLS | Base, API | Comprobarlo en el sitio |
| CP-14 | Histórico de 81 km² 2019–2026: ≤ 10 min | En el sitio (5.6): 31–112 s, ninguna invocación sobre 300 s | — |
| CP-15 | Avanzado, Terreno en 60 km²: cobra 40 | Unitaria (cotización), interfaz | Comprobarlo en el sitio |
| CP-16 | `admin_org` asigna 300 con tope 200 | Base, interfaz | Comprobarlo en el sitio |

## Propuesta de pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 7.0 | **Humo en producción:** un recorrido de Playwright contra el sitio publicado, con cuentas de prueba que se borran al final, para los CP que faltan comprobar en el sitio (02, 04, 05, 09, 13, 15, 16); la matriz de arriba con la evidencia de cada uno | Matriz CP-01…CP-16 completa, cada caso con su prueba o su verificación |
| 7.1 | **CP-08, proveedor caído:** el circuito de la Tabla 33 también para Open-Meteo (hoy solo Planetary Computer); con Open-Meteo bloqueado en `proveedor` (como lo dejaría el circuito, o a mano desde la base), el clima sale de NASA POWER y la pantalla lo dice | Consulta de clima en el sitio con la fuente «NASA POWER» |
| 7.2 | **CP-12, carga:** 20 consultas rápidas de 25 km² a la vez, en áreas distintas (sin caché), con un script (k6 o Python asíncrono); P95 de `tiempo_resp_ms`, fases del worker y errores; si no cumple, ajustar (concurrencia de Fluid compute, lecturas en paralelo) | P95 ≤ 15 s con 20 a la vez, o el ajuste y su medición |
| 7.3 | **Seguridad:** prueba de RLS «de ataque» con el token de una persona contra cada tabla, vista y función expuesta; búsqueda de secretos en el repositorio y en el JavaScript publicado; asesor de Supabase; cabeceras HTTP de seguridad (CSP, HSTS, X-Frame-Options) en `vercel.json`; OWASP ZAP en modo pasivo contra el sitio | Sin hallazgos altos; los demás anotados con su decisión |
| 7.4 | **Monitoreo (K2, OLA-01):** UptimeRobot cada 5 min sobre `/api/health`; un vigilante propio con `pg_cron` que, si el health check falla dos veces seguidas o la cuota de Open-Meteo pasa el 80 % (K8), abre una incidencia de origen «monitoreo» (P1/P2) que el admin ve en Incidencias | Una caída simulada abre su incidencia; K2 medido |
| 7.5 | **Regresión y cobertura:** GitHub Actions en cada push: pruebas de base, API, procesamiento sin red y `web/` (lint, unitarias, build, Playwright con datos de ejemplo); cobertura del backend ≥ 70 % (pytest-cov) | CI en verde en `main`; cobertura medida |
| 7.6 | **Cierre:** informe de pruebas para la tesis (matriz CP, KPI medidos, carga, seguridad, monitoreo) | Documento revisado por el autor |

## Respuestas del autor (01-11-2026)

- **CP-12 (carga): pospuesta.** El autor pregunta si se puede hacer en local para no perjudicar la página; se le
  explicó que en local se mide el equipo y no Vercel, y que sin usuarios reales una tanda corta contra producción no
  perjudica a nadie. Queda para cuando el autor decida.
- **Nuevo pedido:** botón «¿Olvidaste tu contraseña?» en Ingresar, que funcione de verdad, y verificar el correo al
  crear la cuenta. Ambos necesitan enviar correos a cualquier dirección: el correo de Supabase por defecto solo llega
  a los integrantes del proyecto, y Resend sin dominio verificado solo envía a la dirección del dueño. Opciones
  presentadas: dominio propio con Resend, o Gmail por SMTP con una contraseña de aplicación (sin comprar dominio).
- Monitoreo: se le explicó la diferencia entre UptimeRobot y el vigilante propio, y otras opciones; esperando su
  elección.

## Recuperar la contraseña (pedido del autor, 01-11-2026)

- **Correo por Gmail (SMTP)**, decisión del autor: cuenta `geoclickoficial@gmail.com`, con su contraseña de aplicación
  pegada por el autor en Supabase (puerto 465), la URL de vuelta `/restablecer-clave` y la plantilla «Reset Password»
  en español (`correos.md`).
- **Programado y probado con datos de ejemplo:** «¿Olvidaste tu contraseña?» en Ingresar → `/recuperar-clave` (pide el
  correo; la misma respuesta exista o no la cuenta) → el enlace del correo abre `/restablecer-clave` (contraseña nueva y
  repetida, 8 caracteres como mínimo; si el enlace venció o ya se usó, lo dice y ofrece otro) → Ingresar con «Guardamos tu
  contraseña nueva». En el backend real: `resetPasswordForEmail` con vuelta a `/restablecer-clave`, `getSession` (supabase-js
  lee el enlace al arrancar) y `updateUser`, y luego se cierra la sesión. En el mock, la página muestra el enlace del correo.
- **En el sitio:** con una cuenta de prueba en Mailinator, el correo llegó en 6–7 s, desde `geoclickoficial@gmail.com`
  (servidores de Google), en español, con el enlace de vuelta a `/restablecer-clave`; se eligió la contraseña nueva, se
  ingresó con ella y el mismo enlace, usado otra vez, dijo que venció. La primera vez la página falló: el salto a una
  sección (`ScrollToHash`) usaba el token del enlace (`#access_token=…`) como selector; ahora solo acepta ids de sección,
  con su prueba. En la bandeja el remitente aparece como «Geo click» (el nombre de la cuenta de Google).
- **Verificar el correo al crear la cuenta (CP-01), activado y probado en el sitio:** crear la cuenta muestra «Revisa tu
  correo» (con reenvío); el enlace abre `/confirmar-cuenta` («Correo confirmado», **Ir al pago**: la orden se crea al
  pulsar); Ingresar sin confirmar dice «Confirma tu correo…» con **Reenviar el enlace**; con el correo confirmado y sin
  pagar ofrece **Pagar el paquete x** (antes había que crear la cuenta de nuevo; también sirve tras un pago rechazado);
  un correo ya registrado, que Supabase oculta con la confirmación activa (sin identidades), se detecta y se retoma.
  Contrato: `signUp` devuelve la orden o `{ checkEmail: true }`; `continueSignUp`, `resendConfirmation`,
  `hasLinkSession` (antes `hasRecoverySession`); `AuthFailure` suma `correo_sin_confirmar`. En el sitio, con Mailinator:
  «Revisa tu correo»; ingresar sin confirmar lo pidió (el reenvío inmediato respondió «Espera un minuto», el límite de
  Supabase); el correo llegó en español desde `geoclickoficial@gmail.com` con vuelta a `/confirmar-cuenta`; «Correo
  confirmado» → Ir al pago → aprobado → «Cargamos 100 créditos»; luego ingresó. Pruebas: web 146 unitarias y 92 de
  interfaz (el pago retomado tras un rechazo, el enlace vencido, la página nueva en accesibilidad).
- Pruebas: web 145 unitarias (1 nueva) e interfaz (el recorrido completo, el enlace vencido y las dos páginas en la
  revisión de accesibilidad).

## Preguntas para el autor

1. **CP-12:** ¿la prueba literal (20 consultas a la vez, en 3 tandas) o la del informe con k6 (20 usuarios virtuales
   durante 10 minutos)? La segunda crea cientos de consultas: gasta cuota de Planetary Computer y de Vercel Hobby y deja
   muchos datos que limpiar.
2. **Monitoreo:** UptimeRobot necesita una cuenta gratuita a tu nombre (no hay que compartir claves conmigo: te guío para
   crear el monitor). ¿UptimeRobot más el vigilante propio, o solo el vigilante propio?
3. **CP-01 (correo):** ¿compramos un dominio para Resend (y se reactiva «Confirm email»), o CP-01 queda parcial con la
   cuenta creada y el correo pendiente?
4. **Herramientas:** para OWASP ZAP hace falta Docker o Java, y para k6 su instalador. ¿Instalo k6 y ZAP en este equipo,
   o hago la carga con un script de Python y el escaneo de seguridad con revisiones propias (cabeceras, secretos, RLS)?
