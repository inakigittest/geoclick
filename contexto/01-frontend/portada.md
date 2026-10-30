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
- **Lo único de GeoClick!:** los topes de 25 y 81 km² con el precio que se duplica, y un caso real
  procesado (San José de Maipo).

## Argumento (orden de la página)

| Sección | Afirmación | Prueba |
|---|---|---|
| Inicio | Lo que pasó en tu terreno, sin saber SIG | El área sobre la escena Sentinel-2 real, medida en vivo |
| Precio | El precio se sabe antes de consultar | Selector de servicios real con precios para esa área |
| Capas | Cada capa trae su fecha y su fuente | Cobertura, NDVI y elevación reales, con su fuente |
| Caso real | Ya funcionó en San José de Maipo | Cifras del reporte y mapa de cicatrices |
| Créditos | Los créditos no vencen | Tabla 10 y paquetes |
| Límites | Lo que no hace | No predice, no reemplaza estudios, no ve bajo tierra, solo Chile continental |
| Empezar | Dibuja tu primera área | Crear cuenta |

## Imágenes

Las cinco imágenes son **del propio proyecto**: figuras del reporte real de **San José de Maipo** que generó
el notebook (`reporte_San_José_de_Maipo-2.pdf`, 2019-01-01 a 2026-10-15), recortadas al mapa, en
`web/public/portada/sanjose-*.jpg`: Sentinel-2 color real 2026, NDVI 2019, cobertura (ESA WorldCover 2021),
elevación (Copernicus DEM) y cicatrices por temporada. Reemplazaron a las de Pichiquillaipe a pedido del autor
(31-10-2026): la cordillera se ve mejor y el caso tiene más que mostrar (cicatrices y quemas).
Crédito en la página: «procesamiento de GeoClick! sobre datos Copernicus Sentinel-2 (ESA, 2019–2026),
Copernicus DEM GLO-30 y ESA WorldCover 2021, para San José de Maipo». Quedan públicas al desplegar.

Cifras del caso (resumen y tablas del reporte): elevación 802–2.838 m; pendiente mediana 26,7°; 347 pasadas
de radar sin inundaciones; cicatrices 173,3 ha; áreas quemadas 99,4 ha; lluvia normal 1991–2020 de 686 mm al
año con tendencia de −67 mm por década (Mann-Kendall p = 0,01).

El área del reporte mide **264 km²**, más de tres veces el tope de 81 km² de una cuenta avanzada. La portada
lo dice tal cual («para probar el método en la cordillera»); el medidor de la escena sigue topado en 81 km²,
así que el área dibujada ocupa como máximo un poco más de la mitad del ancho de la escena (16,25 km).

## Revisión (crítica, última ronda)

- Medido: un `h1`; ningún título pasa de dos líneas; sin desborde horizontal; márgenes iguales en 768 y
  390 px; IBM Plex Sans 400/500/600 cargada; 5 imágenes reales.
- Corregido en la crítica: el fragmento de precios no llenaba su columna (hueco de 286 px); Caso real y
  Créditos compartían composición (se invirtió Créditos); un divisor fino en las cifras del caso.
- Descanso deliberado: la sección final queda alineada a la izquierda y la cierra el nombre a ancho
  completo en el pie (permitido una vez por página).
- Movimiento: solo la entrada escalonada por sección, desactivada con «reducir movimiento». La escena
  satelital del inicio es fija: la deriva lenta que tenía se quitó a pedido del autor (parecía que la imagen
  se estaba reajustando).

## Pendiente

- Correr `inspect.mjs` y `lint.mjs` de la skill en el paso 1.10. Para habilitarlos, agregar en
  `.claude/settings.local.json` la regla `"Bash(node ../.claude/skills/design-taste-frontend/scripts/*)"`
  (desde `web/`) en `permissions.allow`, o aprobarla con `/permissions`.
