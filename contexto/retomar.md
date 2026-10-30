# Para retomar

Última sesión: 31-10-2026. Último paso cerrado: 1.6, en `origin/main`.

## Dónde estamos

**Objetivo 1 (frontend), pasos 1.0 a 1.6 terminados.** Sigue el **paso 1.7**.

| Paso | Estado |
|---|---|
| 1.0 Repo, créditos por esfuerzo, pagos simulados | ✅ |
| 1.1 Tokens, barra lateral, rutas, cuentas de ejemplo | ✅ |
| 1.2 Mapa: dibujo, medidor de área, validación de Chile continental | ✅ |
| 1.3 Servicios, período, costo con desglose, reserva de créditos | ✅ |
| 1.4 Resultado: avance en vivo, capas, leyendas, liquidación, caché, PDF y CSV | ✅ |
| 1.5 Crear cuenta, pasarela simulada, retorno, ingresar, cerrar sesión | ✅ |
| 1.6 Historial y créditos (saldo, movimientos, recarga, tipo de usuario) | ✅ |
| **1.7 Comparar períodos (CP-09)** | **Siguiente** |
| 1.8 Organización (CP-16), soporte, admin: catálogo (CP-11) y estadísticas | Pendiente |
| 1.9 Portada pública rehecha con design-taste-frontend (corrida de páginas) | Pendiente |
| 1.10 Revisión final: accesibilidad, rendimiento (mapa 192 KB), crítica visual | Pendiente |

Pruebas al cierre: 95 unitarias (Vitest) y 28 de interfaz (Playwright) en verde; build sin errores;
4 avisos de oxlint heredados del boceto.

## Paso 1.7, lo que hay que hacer

- `/consultas/:id/comparar` (CU-05, HU-07; es lo segundo que se recorta si hay atraso): la misma área en
  dos períodos, con **la misma escala y leyenda** (CP-09). Las leyendas ya son fijas (`domain/legends.ts`);
  la elevación usa el rango de los datos, así que al comparar hay que fijar un rango común.
- Decidir cómo se pide la comparación: el informe tiene `consulta.comparar_desde/comparar_hasta` y el
  servicio Imágenes incluye "comparación" en su precio (Tabla 10). Probable: en Nueva consulta, una casilla
  "Comparar con otro período" bajo Imágenes, sin costo extra.
- Vista: dos mapas sincronizados lado a lado (o cortina) con NDVI e imagen, fecha y fuente de cada uno.

## Decisiones vigentes (detalle en `00-estado-y-decisiones.md`)

- Créditos por esfuerzo, por tarea: factor de área (×2 sobre 25 km²) y factor de período en tareas
  históricas (referencia 8 años, mínimo 0,5, máximo 1,5). Clima histórico va en Clima. Calibrado a la
  Tabla 10. Ver `01-frontend/creditos-y-pagos.md`.
- Entrega parcial: se devuelven los créditos de cada tarea que falla.
- Chile continental = tierra + 12 millas de mar, sin islas oceánicas ni países vecinos (Natural Earth).
- Pagos simulados con el mismo recorrido que Flow/Khipu; la cuenta nueva se activa al confirmar el pago.
- Cambio a usuario avanzado inmediato y sin costo, desde Créditos.
- Dirección visual: taste-skill, modo app screens, estilo `framed-sheet` con la paleta turquesa del boceto.

## Cómo trabajar

- Un paso a la vez; al cerrar cada uno: pruebas en verde, capturas a 1440/768/390 revisadas, contexto
  actualizado, commit y push a `main` (Vercel despliega desde ahí).
- Comandos en `web/`: `npm run dev`, `npm test`, `npm run test:e2e`, `npm run build`, `npm run lint`.
- Capturas: build + `npx vite preview --port 4173` y un script de Playwright con `channel: 'chrome'`
  fuera del repo (carpeta temporal de la sesión).
- Para entrar a la app con datos de ejemplo: botones "Entrar como…" en `/ingresar` (clave `geoclick2026`).

## Pendientes fuera del frontend (anotados para el objetivo 2 en adelante)

- Tablas nuevas o campos: `orden_pago` (con `proposito`), estado de la cuenta, RUT único, parámetros de
  precio en la base, límite de Chile en PostGIS (`procesamiento/limites/chile_continental.py`).
- Bolsa común de la organización (`organizacion.saldo_creditos`): hoy el administrador de organización
  compra para su propio saldo; la bolsa y la asignación llegan en el paso 1.8.
- API: cotización con el número real de escenas; buscador de lugares vía Nominatim desde el servidor.
- Confirmar condiciones de uso de los mapas base de Esri sin clave.
- La carpeta `primera iteración/` ya está copiada en `web/` y fuera de git; se puede borrar.
