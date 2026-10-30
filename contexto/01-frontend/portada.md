# Portada pública (paso 1.9)

Hecha con la corrida de páginas de design-taste-frontend. Sus scripts (`draw.mjs`, `assets.mjs`,
`inspect.mjs`) no se pudieron ejecutar: la sesión los bloquea aunque el autor los autorizó en el chat
(falta una regla de permiso; ver más abajo). La dirección se eligió leyendo `library/directions.json` y
la revisión se hizo con capturas propias a 1440, 768 y 390 px y un script que mide las reglas principales.

## Dirección e idea

- **Dirección:** *El producto en acción* (`product-performs`), con la paleta y la tipografía de la app
  (`--keep palette,type`). Se consideraron también *Un solo motivo* y *La frase es la composición*.
- **Idea:** en esta página, **el área que el usuario dibuja** se convierte en **el fragmento que funciona**:
  el medidor de área y los precios reaccionan en vivo al tamaño del área, con los mismos componentes y la
  misma función de créditos de la app (`AreaMeter`, `ServicePicker`, `quoteRequest`).
- **Lo único de GeoClick!:** los topes de 25 y 81 km² con el precio que se duplica, y Pichiquillaipe.

## Argumento (orden de la página)

| Sección | Afirmación | Prueba |
|---|---|---|
| Inicio | Lo que pasó en tu terreno, sin saber SIG | El área sobre la escena Sentinel-2 real, medida en vivo |
| Precio | El precio se sabe antes de consultar | Selector de servicios real con precios para esa área |
| Capas | Cada capa trae su fecha y su fuente | Cobertura, NDVI y elevación reales, con su fuente |
| Caso real | Ya funcionó en Pichiquillaipe | Cifras del notebook (sección 8 del contexto) y mapa de cicatrices |
| Créditos | Los créditos no vencen | Tabla 10 y paquetes |
| Límites | Lo que no hace | No predice, no reemplaza estudios, no ve bajo tierra, solo Chile continental |
| Empezar | Dibuja tu primera área | Crear cuenta |

## Imágenes

Las cinco imágenes son **del propio proyecto**: figuras del reporte real de Pichiquillaipe que generó el
notebook (`reporte_Pichiquillaipe_25_km2.pdf` y `_81_km2.pdf`), recortadas al mapa, en `web/public/portada/`:
Sentinel-2 color real 2026, NDVI 2019, cobertura (ESA WorldCover 2021), elevación (Copernicus DEM) y
cicatrices por temporada. Crédito en la página: «procesamiento de GeoClick! sobre datos Copernicus
Sentinel-2 (ESA, 2019–2026), Copernicus DEM GLO-30 y ESA WorldCover 2021». Quedan públicas al desplegar.

## Revisión (crítica, última ronda)

- Medido: un `h1`; ningún título pasa de dos líneas; sin desborde horizontal; márgenes iguales en 768 y
  390 px; IBM Plex Sans 400/500/600 cargada; 5 imágenes reales.
- Corregido en la crítica: el fragmento de precios no llenaba su columna (hueco de 286 px); Caso real y
  Créditos compartían composición (se invirtió Créditos); un divisor fino en las cifras del caso.
- Descanso deliberado: la sección final queda alineada a la izquierda y la cierra el nombre a ancho
  completo en el pie (permitido una vez por página).
- Movimiento: entrada escalonada por sección y una deriva lenta de la escena satelital, ambas desactivadas
  con «reducir movimiento».

## Pendiente

- Correr `inspect.mjs` y `lint.mjs` de la skill en el paso 1.10. Para habilitarlos, agregar en
  `.claude/settings.local.json` la regla `"Bash(node ../.claude/skills/design-taste-frontend/scripts/*)"`
  (desde `web/`) en `permissions.allow`, o aprobarla con `/permissions`.
