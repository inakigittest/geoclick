# Objetivo 5: análisis histórico en partes de menos de 300 s

Tareas del informe: **T09** (cola y workers) y **T12** (productos históricos).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §3 (riesgo 2), §6.2 (hidrología), §6.4 (INUND), §6.5 (ALUV, INCEN),
§6.6 (CLIMA_HIST), §7 (parámetros), §8 (resultados de referencia) y §10 (K9, CP-14).

## Alcance

Las tareas `radarHistory` (INUND), `opticalSeasons` (ALUV, INCEN) y `climateHistory` (CLIMA_HIST), hoy en espera
en `consultas_historicas`, se procesan en el plan **Hobby** de Vercel: ninguna invocación pasa de ~240 s (límite
300 s), el análisis completo cumple **K9** (P95 ≤ 10 min) y **CP-14** (81 km², 2019–2026), y se reproducen las
cifras del notebook (§8).

Fuera de este objetivo: el contraste de quemas con incendios registrados (CONAF y cicatrices de «Datos para
Resiliencia»; autor, 31-10-2026: para después) y el reporte PDF (objetivo 6).

## Decisiones (31-10-2026, autor)

- **Plan Hobby, trabajo en partes.** El informe supone Vercel **Pro** (800 s por función); el autor prefiere
  adaptar las consultas a 300 s. Cada tarea histórica se divide en partes que corren en paralelo, cada una en
  su invocación, y una parte de cierre junta los resultados. K9 mide el total, no cada invocación.
- **Hidrología propia con numpy y scipy**, sin pysheds: pysheds arrastra numba y llvmlite (~165 MB) y el worker
  pasaría los 500 MB de Vercel. Se valida contra las cifras de los reportes.
- **Contraste con incendios registrados: para después.**
- **Clima histórico con caché por celda** del modelo (ERA5): la serie de una celda sirve a cualquier área dentro
  de ella y se actualiza solo lo nuevo; así se respeta la cuota gratuita de Open-Meteo.
- **Radar con menos imágenes (idea del autor):** hasta ~100 pasadas en vez de ~316, si la medición lo justifica
  y sin perder eventos: se conservarían todas las de los meses lluviosos (mayo a agosto) y se espaciarían las de
  los meses secos. Se decide con números en 5.0 y se valida en 5.3 (el evento del 29-05-2026 debe seguir).

## Pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 5.0 | Medir: costo de una fecha de radar, de una temporada óptica y de la hidrología, en local y en Vercel; tamaño del paquete con scipy en Linux | Tamaño de las partes (y la reducción del radar) decidido con números |
| 5.1 | Base hidrológica: agua JRC, mar, ríos, relleno de depresiones, D8, acumulación, HAND, quebradas, dominio de aluvión, zona inundable | Tabla de terreno de los reportes: agua, ríos, mar, largo de quebradas |
| 5.2 | Partes y cierre: tabla de partes, funciones SQL, cola histórica con pg_net y barrido, datos intermedios en Storage | Pruebas: la última parte encola el cierre; una parte caída se reintenta |
| 5.3 | Inundaciones por tramos de fechas | Pichiquillaipe 81 km²: 1 evento, 0,32 km² el 29-05-2026; 25 km²: ninguno |
| 5.4 | Aluviones e incendios por temporada seca | Pichiquillaipe: 18,5 y 6,5 ha (25 km²); 135,9 y 71,6 ha (81 km²) |
| 5.5 | Clima histórico con caché por celda | Máxima 133 mm (08-04-1990, 26 años), −107 mm por década (p = 0,03), +0,12 °C por década, 2,1 heladas al año |
| 5.6 | En el sitio: resultados en Resultado, K9 y CP-14 | 81 km² 2019–2026 en ≤ 10 min, ninguna invocación sobre 300 s; capturas |
