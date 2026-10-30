# Objetivo 1 — Frontend

## Qué se entrega

La aplicación web de GeoClick! (`web/`, React + Vite + Leaflet) con todas las pantallas de los casos de
uso, funcionando con datos de ejemplo detrás de las interfaces del informe. Cuando existan Supabase y la
API (objetivos 2 y 3), se cambia la implementación de los servicios y las pantallas no se tocan.

**Guía de construcción:** skill `geoclick-frontend`. **Diseño:** `direccion-visual.md`.

## Pantallas

| Pantalla | Ruta | Casos de uso | Pruebas | Prioridad |
|---|---|---|---|---|
| Nueva consulta (mapa, área, productos, fechas, costo) | `/consultar` | CU-03, CU-04, CU-11, CU-17, CU-18 | CP-03, CP-04, CP-05, CP-15 | Alta |
| Resultado de la consulta (estado, capas, leyendas, descargas) | `/consultas/:id` | CU-04, CU-06 | CP-06, CP-07, CP-10 | Alta |
| Crear cuenta (tipo de cuenta y usuario, datos, RUT, pago del paquete x) | `/crear-cuenta` | CU-01, CU-12, CU-13, CU-14 | CP-01 | Alta |
| Ingresar | `/ingresar` | CU-02 | CP-02 | Alta |
| Historial de consultas | `/historial` | CU-07 | — | Media |
| Créditos: saldo, movimientos y recarga | `/creditos` | CU-15, CU-16 | — | Media |
| Comparar períodos | `/consultas/:id/comparar` | CU-05 | CP-09 | Media (HU-07, se recorta segundo) |
| Organización: usuarios, asignación y topes | `/organizacion` | CU-19 | CP-16 | Media |
| Soporte: reportar incidencia | `/soporte` | CU-08 | — | Baja |
| Admin: catálogo de productos y proveedores | `/admin/catalogo` | CU-09 | CP-11 | Baja |
| Admin: estadísticas | `/admin/estadisticas` | CU-10 | — | Baja (HU-10, se recorta primero) |
| Portada pública | `/` | — | — | Paso 1.9 (confirmada por el autor) |

## La primera consulta en 4 pasos (K5)

1. **Ubicar y dibujar el área** (buscar lugar o coordenadas; dibujar o "lugar + radio").
2. **Elegir qué saber** (servicios con su costo ya calculado para esa área).
3. **Fechas** (con un período por defecto razonable, p. ej. último año; editable).
4. **Confirmar** (resumen: km², servicios, créditos, saldo después) → la consulta queda `pendiente`.

Cada paso muestra el estado del siguiente para que el usuario sepa cuánto falta, sin numeración tipo
"Paso 2 de 4" decorativa: el panel lateral va acumulando el resumen.

## Punto de partida: el boceto (`primera iteración/`, ahora `web/`)

| Se conserva | Se cambia |
|---|---|
| Stack: Vite 8, React 19, TS 6, react-leaflet 5, Tailwind v4, react-router-dom 7, iconoir, oxlint | Tope de **1 ha** "recomendado" → validación real de **25 / 81 km²** por tipo de usuario |
| Servicios mock detrás de funciones (`services/`) y tipos espejo del backend | Solo rectángulo dibujado a mano → Geoman con polígono y rectángulo |
| Mapa base Esri, búsqueda de lugar, ingreso por coordenadas, `ResizeObserver` del mapa | Métrica "Humedad" (no está en el catálogo) → productos del informe con fecha y fuente |
| Aviso explícito de "Datos simulados" en resultados | Sin cuenta, créditos ni costo → flujo P1/P2 completo |
| Paleta turquesa (`#264653`, `#1f7d72`) | Landing: pill sobre el título, numeración 01/02/03 y tarjetas con icono → composición de la skill |
| Páginas FAQ y Políticas de uso | Resultados guardados en memoria → consulta con id y estado (`/consultas/:id`) |

## Pasos de trabajo (uno a la vez, se confirma cada uno)

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 1.0 ✅ | Repositorio, boceto en `web/`, Vitest, **cálculo de créditos por esfuerzo** y **pagos simulados** (`domain/`, `services/`) | 26 pruebas en verde; build sin errores |
| 1.1 ✅ | Tokens en `@theme`, IBM Plex Sans, shell de la app (marca, alcance, saldo, tope mensual, navegación por rol, menú de teléfono), rutas de todas las pantallas, `VITE_DATOS=mock\|api`, cuentas de ejemplo por rol, mapa con carga diferida | 31 pruebas en verde; build sin errores; capturas a 1440/768/390 sin errores de consola |
| 1.2 ✅ | Mapa: satélite con nombres y calles, dibujo de polígono y rectángulo con Geoman (vértices editables, Escape cancela), ingreso por coordenadas, medidor de área, validación (km², Chile continental, tope por tipo) | 45 pruebas unitarias y 5 de interfaz (CP-03, CP-04, CP-05, dibujo con mouse, Escape) en verde |
| 1.3 ✅ | Servicios con su precio para el área, período (último año, 3 u 8 años, otro), costo con desglose, saldo después, confirmación que reserva los créditos y crea la consulta `pendiente`; saldo insuficiente → recargar; tope mensual | 52 pruebas unitarias y 10 de interfaz (CP-03 completo, CP-15, saldo, informe completo, período corto) |
| 1.4 ✅ | Resultado: estado en vivo (Realtime simulado), producto por producto; capas PNG con fecha, fuente y resolución; leyendas fijas (NDVI −1 a 1, WorldCover oficial); opacidad; tablas de terreno, cobertura, clima y eventos; gráficos mensuales; liquidación con devolución por tarea; caché; reporte PDF y tablas CSV | 70 pruebas unitarias y 16 de interfaz (CP-06, CP-07, CP-10, avance en vivo, entrega parcial, caché) |
| 1.5 ✅ | Crear cuenta (persona u organización, normal o avanzado, RUT con módulo 11), pasarela de pago simulada, retorno del pago, ingresar y cerrar sesión; la app exige sesión; cuentas de ejemplo con contraseña común | 90 pruebas unitarias y 22 de interfaz (CP-01, CP-02, CU-14, pago rechazado, cierre de sesión, CP-13 en el mock) |
| 1.6 ✅ | Historial (consultas de la cuenta con estado y créditos), créditos (saldo, tope mensual, movimientos con saldo después de cada uno), recarga de paquetes y planes por la pasarela simulada, cambio de tipo de usuario (oferta de CP-04); historial de ejemplo coherente con los movimientos | 95 pruebas unitarias y 28 de interfaz (CU-07, CU-15, CU-16, recorrido completo de CP-04) |
| 1.7 ✅ | Comparar períodos: casilla junto a Imágenes (1, 3 o 5 años antes, u otra fecha; ventana de 60 días; sin costo extra), dos mapas sincronizados con fecha y fuente de cada escena, una sola leyenda, hallazgo de NDVI en tierra, CSV y línea en el PDF | 105 pruebas unitarias y 31 de interfaz (CP-09, oferta solo con Imágenes, consulta sin comparación) |
| 1.8 ✅ | Organización (bolsa común, integrantes, asignar, topes, compra para la bolsa, movimientos), soporte (reportar, seguir, confirmar cierre), catálogo (ofrecer o no cada producto, respaldo, estado de proveedores; Nueva consulta lo respeta), estadísticas (K1–K9 contra su meta) | 123 pruebas unitarias y 38 de interfaz (CP-16 de punta a punta, CP-11, catálogo, soporte, KPI) |
| 1.9 ✅ | Portada rehecha (dirección *El producto en acción*: el medidor de área y los precios reales funcionando sobre la escena Sentinel-2 de San José de Maipo; capas, caso real, créditos, límites), pie con el nombre a ancho completo, FAQ y políticas al día con el informe. Detalle en `portada.md` | 123 pruebas unitarias y 42 de interfaz; medición propia sin fallas a 1440/768/390 (el inspector de la skill queda para 1.10) |
| 1.10 ✅ | Revisión final: web-design-guidelines, accesibilidad (axe en todas las pantallas, teclado), rendimiento, crítica visual; logo elegido. Detalle en `revision-final.md` | 123 pruebas unitarias y 79 de interfaz (35 de accesibilidad, K5 solo con teclado); sin hallazgos de severidad alta |

## Fuera de este objetivo

Migraciones, RLS, API, workers y procesamiento real: objetivos 2 a 5. Las capas del mock son PNG de
ejemplo generados a partir de los reportes de Pichiquillaipe o dibujados, marcados como ejemplo.
