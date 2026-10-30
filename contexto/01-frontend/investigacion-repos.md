# Repositorios revisados para el frontend (30-10-2026)

| Repositorio | Qué es | Qué se tomó | Dónde quedó |
|---|---|---|---|
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) (MIT) | Skill de diseño "anti-plantilla" con dos modos: páginas y **app screens** (dashboards, paneles, herramientas). Trae reglas medidas, estilos, `app.css`, `charts.js` e inspector en navegador | Completa. Para GeoClick! aplica el modo **app screens**: estilo `framed-sheet`, reglas de tablas, cifras, estados vacíos/carga/error y teléfono | `.claude/skills/design-taste-frontend/` |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) (MIT) | Skills de Vercel. `react-best-practices`: 70 reglas de rendimiento de React. `web-design-guidelines`: revisión de UI contra las Web Interface Guidelines | Las dos. De react-best-practices solo valen las reglas de cliente (no las de servidor/RSC, porque el informe fija Vite y no Next.js) | `.claude/skills/vercel-react-best-practices/`, `.claude/skills/web-design-guidelines/` |
| [anthropics/skills](https://github.com/anthropics/skills) → `frontend-design` (Apache 2.0) | Skill general de dirección estética | No se copió: se superpone con taste-skill y sus reglas son menos concretas para pantallas de trabajo | — |
| [supabase/agent-skills](https://github.com/supabase/agent-skills) (MIT) | Skills `supabase` y `supabase-postgres-best-practices` (RLS, índices, colas, seguridad) | Se dejará para el objetivo 2 (Supabase) | Pendiente |

## Librerías elegidas para el mapa

| Librería | Por qué |
|---|---|
| [react-leaflet 5](https://react-leaflet.js.org/) + Leaflet 1.9.4 | Fijadas por el informe. v5 exige React 19 |
| [geoman-io/leaflet-geoman](https://github.com/geoman-io/leaflet-geoman) (`@geoman-io/leaflet-geoman-free` 2.20) | Dibujo y edición de polígonos y rectángulos, con mantención activa; leaflet-draw está abandonado. Compatibilidad con react-leaflet 5: se integra con `useMap()`; probar en el paso 1.2 |
| `@turf/area`, `@turf/boolean-within` 7.4 | Km² y "dentro de Chile" en el navegador, como aviso inmediato; la validación que vale es la de PostGIS |
| esri-leaflet 3 (+ esri-leaflet-vector 4 si hace falta) | Mapas base fijados por el informe; confirmar qué capas piden API key |

## Pendiente de buscar

- Límite de Chile continental con licencia clara (IDE Chile, BCN o Natural Earth).
- Si existe una skill mantenida específica de react-leaflet: en registros aparece una sin repositorio
  fuente verificable; no se instaló.
