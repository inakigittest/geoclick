# Estado y decisiones

Actualizado: 30-10-2026 (semana 11 del cronograma).

## Qué existe

- Informe ES2 entregado, notebook probado y dos reportes PDF de Pichiquillaipe (25 y 81 km²).
- **Repositorio git local** en esta carpeta (rama `main`). Falta crearlo en GitHub como `geoclick` y
  subirlo; con eso se conecta Vercel.
- **Boceto del frontend** (`primera iteración/`, copiado sin cambios a `web/` en el primer commit).
  Ver la evaluación en `01-frontend/objetivo.md`.
- **Proyecto Supabase** creado, vacío.
- **Vercel:** sin proyecto; se crea al tener el repositorio en GitHub.

## Estructura del repositorio

```
web/                   frontend (React + Vite), objetivo 1
supabase/migrations/   SQL, objetivo 2
api/                   FastAPI para Vercel, objetivo 3
procesamiento/         paquete Python del notebook, objetivo 4 (notebooks/ ya versionados)
docs/                  manual de operación
contexto/              este contexto de trabajo
.claude/skills/        habilidades para Claude Code
```

El informe (`.docx`), los PDF y la carpeta `primera iteración/` quedan fuera de git (`.gitignore`).

## Decisiones tomadas

| Fecha | Decisión | Origen |
|---|---|---|
| 30-10-2026 | Un objetivo a la vez; el primero es el frontend | Autor |
| 30-10-2026 | Repositorio `geoclick` en la cuenta de GitHub del autor | Autor |
| 30-10-2026 | Se parte del boceto: se conservan Vite 8, React 19, react-leaflet 5, Tailwind v4, react-router-dom 7, iconoir y la paleta turquesa | Autor (boceto) |
| 30-10-2026 | El frontend usa datos de ejemplo detrás de interfaces (`web/src/services/contracts.ts`) para conectarse después sin rehacer pantallas | Propuesta |
| 30-10-2026 | **Créditos según el esfuerzo de la petición:** por tarea de procesamiento, con factor de área (informe) y factor de período para tareas históricas, calibrado a la Tabla 10. Ver `01-frontend/creditos-y-pagos.md` | Autor (pedido) + propuesta del modelo |
| 30-10-2026 | **Pago simulado** con el mismo recorrido que Flow/Khipu (orden → página de pago → confirmación → retorno), para cambiar a pasarela real sin tocar el front | Autor |
| 30-10-2026 | Dibujo del área con Geoman, polígono y rectángulo | Propuesta |
| 30-10-2026 | Dirección visual: modo app screens de taste-skill, estilo `framed-sheet` con la paleta turquesa del boceto | Propuesta |
| 30-10-2026 | Tres cuentas de ejemplo (usuario, admin de organización, admin) con un selector "ver como", visible solo con datos de ejemplo, para revisar todas las pantallas sin backend | Propuesta |
| 30-10-2026 | Botón principal en tinta oscura (`#264653`); el turquesa queda para los datos | Propuesta (taste-skill) |
| 30-10-2026 | **"Dentro de Chile continental"** = tierra chilena sin Rapa Nui, Salas y Gómez, Juan Fernández ni Desventuradas, más el mar territorial (12 millas), sin Argentina, Bolivia ni Perú; el área debe tocar tierra. Así se aceptan áreas costeras como Pichiquillaipe. Se toleran astillas fuera de hasta 1 % del área por la simplificación del límite | Propuesta |
| 30-10-2026 | Límite de Chile desde **Natural Earth 1:10m (dominio público)**, generado por `procesamiento/limites/chile_continental.py` en `web/src/data/chileContinental.json` (139 KB); el servidor usará el mismo en PostGIS | Propuesta |
| 30-10-2026 | El área del navegador (Turf, esfera) puede diferir ~0,4 % de la de PostGIS (elipsoide); justo en el tope de 25 u 81 km² decide el servidor | Hallazgo |

## Preguntas abiertas para el autor

1. **Modelo de créditos:** ¿se acepta el factor de período en las tareas históricas? Cambia la fórmula
   del informe (los precios de referencia de la Tabla 10 se mantienen).
2. **Productos por servicio:** ¿CLIMA_HIST va en Eventos (propuesta actual) o en Clima?
3. **Entrega parcial:** si un servicio entrega una tarea y otra no, ¿se devuelve solo lo de la tarea que
   falló? (Con el cobro por tarea, eso sale natural.)
4. **Repositorio público o privado:** se recomienda privado mientras el informe no sea público.
5. **Landing pública (geoclick.cl):** el boceto ya tiene una; ¿se mantiene en el objetivo 1?

## Pendientes para otros objetivos

- **Objetivo 2:** tabla `orden_pago` (no está en el modelo del informe); parámetros de precio en la base
  (tabla `producto` o nueva tabla `tarea`) para que la API y el front usen los mismos.
- **Objetivo 3:** endpoint de cotización con el número real de escenas del catálogo STAC.

## Pendientes del frontend

- **Mapas base Esri** (`World_Imagery`, `World_Boundaries_and_Places`, `World_Street_Map`) se usan sin
  API key; confirmar sus condiciones de uso o migrar a ArcGIS Location Platform con key (Tabla 45).
- **Buscador de lugares:** todavía usa la lista local del boceto. Nominatim exige User-Agent propio,
  1 solicitud/s y caché, así que conviene llamarlo desde la API (objetivo 3).
- **Peso de la pantalla del mapa:** 192 KB comprimidos (Leaflet, Geoman, Turf y el límite). Revisar en
  el paso 1.9 (por ejemplo, cargar el límite recién al dibujar).
- **Pasar a usuario avanzado** (CP-04): el mensaje lo ofrece; el flujo para hacerlo va en el paso 1.6.
