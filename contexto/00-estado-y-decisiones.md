# Estado y decisiones

Actualizado: 30-10-2026 (semana 11 del cronograma).

## Qué existe

- Informe ES2 entregado, notebook probado y dos reportes PDF de Pichiquillaipe (25 y 81 km²).
- El informe no incluye maquetas de interfaz; menciona Figma como herramienta de prototipos.
- **Por confirmar:** si ya hay código de las tareas T06 a T11 (repositorio, proyecto Supabase, Vercel).
  Esta carpeta no es un repositorio git y no contiene código.

## Decisiones tomadas

| Fecha | Decisión | Origen |
|---|---|---|
| 30-10-2026 | Se trabaja un objetivo a la vez; el primero es el frontend | Autor |
| 30-10-2026 | El frontend se construye primero con datos de ejemplo detrás de las interfaces `IConsultaAPI`, `IAuth`, `IEventos` e `IAlmacen` (Tabla 38), para conectarlo a Supabase después sin rehacer pantallas | Propuesta |
| 30-10-2026 | Dibujo del área con Geoman (`@geoman-io/leaflet-geoman-free`); leaflet-draw no tiene mantención | Propuesta |
| 30-10-2026 | Dirección visual: estilo `framed-sheet` de taste-skill, adaptado (ver `01-frontend/direccion-visual.md`) | Propuesta |
| 30-10-2026 | TypeScript en `web/` | Propuesta |

## Preguntas abiertas para el autor

1. **¿Existe ya código o proyecto en Vercel/Supabase?** Si existe, el objetivo 1 parte desde ahí.
2. **¿Dónde vive el código?** Propuesta: un repositorio `geoclick/` con la estructura de la sección 11
   del contexto; esta carpeta queda como contexto.
3. **¿Hay prototipos en Figma** (o una identidad: logo, colores)? Si existen, mandan sobre la
   dirección visual propuesta.
4. **Créditos por servicio o por producto** (sección 2 del contexto). Para mostrar el costo en la
   interfaz se propone agrupar los productos por servicio, como la Tabla 10:

   | Servicio (Tabla 10) | Productos | Hasta 25 km² | 25–81 km² |
   |---|---|---|---|
   | Clima | TEMP, PRECIP | 10 | 20 |
   | Terreno | DEM, COB | 20 | 40 |
   | Imágenes Sentinel-2, NDVI y comparación | IMG, NDVI | 30 | 60 |
   | Eventos | INUND, ALUV, INCEN (+ CLIMA_HIST como contexto) | 50 | 100 |
   | Informe completo | todos + PDF | 80 | 160 |

   Falta decidir: si CLIMA_HIST va en Clima o en Eventos, y qué se devuelve si en un servicio se
   entrega un producto y otro no (¿devolución proporcional?).
5. **Pago:** ¿pasarela simulada en el prototipo o Flow en modo sandbox?
6. **Landing pública (geoclick.cl):** ¿entra en el objetivo 1 o solo la aplicación?

## Fuentes de datos para la interfaz (por definir)

- Límite de Chile continental para la validación en el cliente: buscar una fuente oficial (IDE Chile /
  BCN) o Natural Earth (dominio público), simplificada a < 100 KB. Anotar aquí la elegida y su licencia.
- Mapas base Esri: confirmar si las capas elegidas exigen API key de ArcGIS Location Platform.
