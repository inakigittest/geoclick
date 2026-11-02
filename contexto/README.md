# Contexto de trabajo de GeoClick!

Esta carpeta guarda el estado del desarrollo del prototipo, objetivo por objetivo. El resumen del
informe sigue en `../CONTEXTO_PROTOTIPO_GEOCLICK.md`; aquí va lo que se decide y se construye después.

## Archivos

| Archivo | Contenido |
|---|---|
| `retomar.md` | **Dónde quedamos y qué sigue**: leer primero al empezar una sesión |
| `00-estado-y-decisiones.md` | Qué existe, decisiones tomadas y preguntas abiertas para el autor |
| `01-frontend/objetivo.md` | Alcance del objetivo 1, pantallas, pasos y criterios de término |
| `01-frontend/direccion-visual.md` | Estilo, tokens, tipografía, leyendas de las capas |
| `01-frontend/investigacion-repos.md` | Repositorios revisados y qué se tomó de cada uno |
| `01-frontend/creditos-y-pagos.md` | Cálculo de créditos según el esfuerzo y pagos simulados intercambiables |
| `01-frontend/portada.md` | Dirección, idea, argumento, imágenes y crítica de la portada pública |
| `01-frontend/logo.md` | Logo elegido entre las propuestas del autor y cómo se aplicó |
| `01-frontend/revision-final.md` | Revisión final del frontend: accesibilidad, teclado, rendimiento, hallazgos |
| `02-supabase/objetivo.md` | Alcance y pasos del objetivo 2, diferencias del esquema con el Anexo A |
| `03-api/objetivo.md` | API FastAPI en Vercel (objetivo 3) |
| `04-procesamiento/objetivo.md` | Paquete de procesamiento y worker de consulta rápida (objetivo 4) |
| `05-historico/objetivo.md` | Análisis histórico en el plan Hobby (objetivo 5) |
| `06-reporte-admin/objetivo.md` | Reporte PDF, descargas, soporte y panel de administración (objetivo 6) |
| `07-pruebas/objetivo.md` | Pruebas CP-01 a CP-16, carga, seguridad y monitoreo (objetivo 7) |

Las habilidades (skills) están en `../.claude/skills/`, porque ahí las encuentra Claude Code.

## Objetivos, uno a la vez

| N.° | Objetivo | Tareas del informe | Estado |
|---|---|---|---|
| 1 | **Frontend** con datos de ejemplo detrás de las interfaces del informe | T08, parte de T07, T10–T13 (interfaz) | ✅ Terminado (pasos 1.0–1.10) |
| 2 | Supabase: migraciones, RLS, funciones de saldo, datos semilla | T06, T07 | ✅ Terminado (pasos 2.0–2.6) |
| 3 | API FastAPI en Vercel: `POST /consultas`, `GET /consultas/{id}`, `/api/health` | T08, T09 | ✅ Terminado (pasos 3.0–3.4) |
| 4 | Paquete `procesamiento/` extraído del notebook + worker de consulta rápida | T09–T11 | ✅ Terminado (4.0–4.7); K1 cumple (máx. 11,5 s a 25 km²) |
| 5 | Worker de análisis histórico (INUND, ALUV/INCEN, CLIMA_HIST) | T09, T12 | ✅ Terminado (5.0–5.6); K9 y CP-14 cumplen (Informe 81 km² 2019–2026 en 31–112 s) |
| 6 | Reporte PDF, descargas, soporte y panel admin | T13 | ✅ Terminado (6.0–6.6): PDF al pedirlo, GeoTIFF/CSV, incidencias, KPI reales, archivos 24 h |
| 7 | Pruebas CP-01 a CP-16, carga, seguridad y monitoreo | T14, T15 | ✅ Terminado salvo 7.2 (CP-12, pospuesto); 15 de 16 CP en el sitio, informe en `07-pruebas/informe-pruebas.md` |

El orden de 2 a 7 es una propuesta; se confirma al cerrar cada objetivo.
