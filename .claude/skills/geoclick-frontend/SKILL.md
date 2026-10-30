---
name: geoclick-frontend
description: >-
  Cómo construir el frontend de GeoClick! (React + Vite + Leaflet + supabase-js): pantallas, rutas,
  mapa y dibujo del área, validación de km² y Chile continental, catálogo y costo en créditos, capas
  ráster con fecha y fuente, estados de consulta, accesibilidad WCAG 2.2 AA y pruebas (Vitest,
  Playwright). Úsala siempre que se cree, cambie o revise cualquier parte de la carpeta web/ o de la
  interfaz de GeoClick!, junto con design-taste-frontend (modo app screens) para el diseño visual.
---

# Frontend de GeoClick!

Antes de escribir código lee `contexto/01-frontend/objetivo.md` (alcance y plan del objetivo) y
`contexto/01-frontend/direccion-visual.md` (estilo, tokens y leyendas). El detalle del negocio y de
los procesos está en `CONTEXTO_PROTOTIPO_GEOCLICK.md`, secciones 1, 2, 4 y 10.

## Reglas que vienen del informe (no cambiar sin avisar al autor)

- Stack de presentación: **React con Vite** (no Next.js), **Leaflet + react-leaflet**, **Esri Leaflet**
  para mapas base y **supabase-js**. Se despliega como sitio estático en la CDN de Vercel.
- **WCAG 2.2 AA** en todas las pantallas.
- **K5:** un usuario nuevo hace su primera consulta en **≤ 2 minutos y ≤ 4 pasos**.
  **K6:** SUS ≥ 68 en la beta. La interfaz es "guiada": el usuario no sabe SIG.
- Cobertura solo **Chile continental**; área máxima **25 km²** (normal) u **81 km²** (avanzado).
- El costo se calcula **después** de verificar disponibilidad; entre 25 y 81 km² cuesta el doble.
- Cada capa se muestra **con su fecha de captura y su fuente** (CP-06). NDVI con leyenda **−1 a 1**
  (CP-07). Comparar períodos usa **la misma escala y leyenda** en ambos (CP-09).
- La API solo devuelve estados y URL firmadas; el frontend nunca recibe rásteres por la API.
- El estado de la consulta llega por **Supabase Realtime**, no por sondeo.
- No mostrar pronósticos ni probabilidades: es una "evaluación preliminar" de lo que ocurrió.

## Stack y versiones (verificadas en npm el 30-10-2026)

| Paquete | Versión | Uso |
|---|---|---|
| react / react-dom | 19.x | react-leaflet 5 exige React 19 |
| vite | 8.x | build y servidor de desarrollo |
| leaflet | 1.9.4 | mapa (react-leaflet 5 pide `^1.9`) |
| react-leaflet | 5.0.0 | componentes de mapa |
| @geoman-io/leaflet-geoman-free | 2.20.x | dibujar y editar el polígono (reemplaza a leaflet-draw, sin mantención) |
| @turf/area, @turf/boolean-within | 7.4.x | km² y "dentro de Chile" en el cliente, como aviso inmediato |
| esri-leaflet (+ esri-leaflet-vector si se usan estilos con API key) | 3.0.x / 4.3.x | mapas base ArcGIS; confirmar en su documentación qué capas exigen API key |
| @supabase/supabase-js | 2.x | Auth, consultas, Realtime, Storage (URL firmadas) |
| react-router-dom | 7.x | rutas (ya en el boceto) |
| tailwindcss + @tailwindcss/vite | 4.x | estilos; los tokens van en `@theme` de `src/index.css` (ya en el boceto) |
| iconoir-react | 7.x | iconos de contorno (ya en el boceto) |
| @tanstack/react-query | 5.x | caché de datos del servidor (saldo, historial, catálogo), cuando haya API |
| vitest / @playwright/test | 5.x / 1.64.x | pruebas unitarias e interfaz |

No agregar otra librería de UI completa (MUI, Chakra, Ant). Los componentes se construyen con Tailwind
sobre los tokens de `direccion-visual.md`; para piezas accesibles complejas (diálogo, menú, combobox) se
permite una librería sin estilos (Radix UI o React Aria), una sola, decidida una vez.

## Arquitectura del código

El código sigue las convenciones del boceto: carpetas e identificadores en inglés, textos de la interfaz
en español; los códigos del modelo de datos (`'IMG'`, `'avanzado'`, `'compra'`) se mantienen tal cual.

```
web/src/
  pages/            # una por ruta
  layouts/          # MainLayout y, más adelante, el shell de la app autenticada
  components/       # layout/, map/, shared/, ui/
  domain/           # lógica pura y probada, sin React ni Leaflet
    types.ts        # espejo del modelo de datos (Anexo A)
    pricing.ts      # TODOS los parámetros de precio: tareas, servicios, paquetes, topes
    effort.ts       # validateRequest, quoteRequest (esfuerzo → créditos), checkBalance
  services/
    contracts.ts    # interfaces de las que dependen las pantallas (Tabla 38 + pagos y créditos)
    mock/           # implementaciones en memoria para trabajar sin backend
                    # (supabase/ irá al lado cuando exista el backend)
  hooks/, data/, utils/
```

- **Interfaces del informe (Tabla 38):** las pantallas solo dependen de `services/contracts.ts`; un
  selector (`VITE_DATOS=mock|api`) elige la implementación. Así el front avanza antes que la API.
- **Créditos:** el precio sale siempre de `quoteRequest` (`domain/effort.ts`), nunca escrito a mano. Es
  una vista previa (`isEstimate`); la API repite el cálculo con el número real de escenas y su
  cotización es la que se reserva. Detalle del modelo en `contexto/01-frontend/creditos-y-pagos.md`.
- **Pagos:** el front solo crea la orden, va a `paymentUrl` y luego lee la orden en
  `/pago/retorno?orden=<id>`. Nunca marca una orden como pagada. En modo `simulado`, `paymentUrl` es una
  página interna que hace de pasarela (`SimulatedGatewayApi`).
- **Los datos mock son verosímiles y cuadran:** Pichiquillaipe (centro −41.540799, −72.762291) con las
  cifras de la sección 8 del contexto; saldo = suma de movimientos.
- **El servidor manda.** La validación del cliente (turf) solo avisa al instante; la API valida con
  PostGIS y su respuesta es la que vale. Si difieren, se muestra la del servidor.

## El mapa

- Mapa base por defecto: imagen satelital o topográfico claro de Esri; selector de 2–3 mapas base, no más.
- Vista inicial: Chile continental completo; buscador de lugar (Nominatim: **1 solicitud/s, User-Agent
  propio, caché**; con debounce ≥ 1 s y solo al confirmar) y entrada de coordenadas como alternativa.
- **Dibujo:** Geoman en modo polígono y rectángulo; un solo polígono por consulta (al dibujar otro, se
  reemplaza). Editable con vértices. Teclado: el área también se puede crear desde "lugar + radio"
  (como el notebook) para quien no puede dibujar con puntero (WCAG 2.5.7 Movimientos de arrastre).
- **Medidor de área (elemento propio de GeoClick!):** barra con los km² dibujados contra el tope del
  usuario; para avanzado, marca en 25 km² donde el costo pasa a ×2; si se pasa, el exceso en color
  negativo y el mensaje "Reduce el área o pasa a usuario avanzado" (CP-04). Fuera de Chile: CP-05.
- **Capas ráster:** el worker entrega PNG en EPSG:4326 + límites → `ImageOverlay` con opacidad
  ajustable; el GeoTIFF va como descarga. Cada capa lleva en la leyenda: nombre, fecha del dato, fuente
  y resolución ("Sentinel-2 L2A · 12-10-2026 · 10 m").
- **Leyendas** con escalas científicas fijas (ver `direccion-visual.md`), no inventadas por pantalla.
- El GeoJSON del área cumple RFC 7946 (lon, lat; anillo exterior antihorario) y pesa < 10 KB:
  simplificar si el usuario dibuja demasiados vértices.
- Chile continental en el cliente: polígono simplificado en `public/` (excluye Isla de Pascua, Juan
  Fernández, Desventuradas y Salas y Gómez; Chiloé sí cuenta). La fuente y la licencia del límite se
  anotan en `contexto/00-estado-y-decisiones.md`.

## Diseño visual

Usa la skill **design-taste-frontend** en su modo **app screens** (`references/app-screens.md`): son
pantallas de trabajo, no una landing. La dirección ya elegida está en `direccion-visual.md`; no se
vuelve a sortear salvo que el autor lo pida. Reglas que más importan aquí:

- Color en los datos (capas, medidor, estado), no en el cromo. Un solo primario por pantalla.
- Títulos sustantivos ("Nueva consulta", "Historial", "Créditos"), sin saludos ni emoji.
- Cifras en `tabular-nums`, alineadas a la derecha, con unidades en gris: "18,4 km²", "60 créditos",
  "$13.000". Formato chileno: coma decimal, punto de miles, fechas DD-MM-AAAA en texto.
- Estados honestos: cargando con barras grises del tamaño real, error dentro del bloque con "Reintentar",
  producto `no_disponible` explicado ("Sin imágenes despejadas en esas fechas; no se cobró").

La landing pública (geoclick.cl), si se hace, sigue la **corrida de página** de la misma skill y comparte
paleta y tipografía con la app.

## Accesibilidad (WCAG 2.2 AA)

- Contraste ≥ 4,5:1 en texto (incluidos placeholders) y ≥ 3:1 en controles y en el contorno del área.
- Todo el flujo de consulta se completa con teclado; foco visible; orden de foco = orden visual.
- El mapa tiene alternativa textual: lista de capas, resumen del área (km², centro, comuna si se conoce)
  y tablas de datos (resumen de terreno, cobertura por clase) junto a cada capa.
- Las leyendas no dependen solo del color: rangos con números y, en cobertura, nombre de cada clase.
- Mensajes de estado de la consulta en una región `aria-live="polite"`.
- Objetivos táctiles ≥ 24×24 px (2.5.8); en teléfono, ≥ 44 px.

## Rendimiento

Aplica **vercel-react-best-practices** solo en sus reglas de cliente (`bundle-*`, `rerender-*`,
`rendering-*`, `client-*`, `js-*`, `async-parallel`); las reglas `server-*` y de RSC no aplican a un SPA
de Vite. En particular: Leaflet, Geoman y las pantallas de admin se cargan con `import()` diferido; nada
de barrel imports de turf (importar `@turf/area`, no `@turf/turf`).

## Verificación antes de dar algo por terminado

1. `npm run build` sin errores y `vitest run` en verde.
2. Playwright cubre los casos de interfaz que toque el cambio (CP-03 a CP-07, CP-09, CP-10).
3. Revisión con **web-design-guidelines** sobre los archivos cambiados.
4. Capturas a 1440, 768 y 390 px y crítica según `app-screens.md` §2.7. Los scripts `inspect.mjs` y
   `lint.mjs` de design-taste-frontend necesitan Node 22+ y Chrome; pedir permiso al autor antes de
   ejecutarlos la primera vez.
5. Contar los pasos de la primera consulta: deben ser ≤ 4.
