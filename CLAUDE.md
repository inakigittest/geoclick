# GeoClick! — instrucciones para Claude

Proyecto de Título de Iñaki Azúa Contreras (INACAP). Responder siempre en español.

## Dónde está el contexto

**Al empezar una sesión, leer primero `contexto/retomar.md`**: dice en qué paso vamos y qué sigue.

- `CONTEXTO_PROTOTIPO_GEOCLICK.md`: resumen del informe ES2 y del notebook. Es la fuente principal.
  Lo marcado **[Informe]** no se cambia sin avisar al autor; **[Propuesta]** sí se puede cambiar.
- `contexto/`: estado del trabajo, decisiones y un documento por objetivo. Empezar por `contexto/README.md`.
- Fuentes originales en esta carpeta: `AzúaES2.docx`, los dos notebooks y los dos reportes PDF.

## Cómo se trabaja

- **Un objetivo a la vez**, en el orden de `contexto/README.md`. No adelantar trabajo de otro objetivo.
- Cada objetivo se divide en pasos; al terminar un paso se actualiza su documento en `contexto/` y se
  confirma con el autor antes de seguir.
- Cerrar cada paso con pruebas en verde, capturas revisadas a 1440/768/390, `contexto/retomar.md` al
  día, y commit + push a `main`.
- Toda decisión nueva o pregunta abierta se anota en `contexto/00-estado-y-decisiones.md`.

## Habilidades (`.claude/skills/`)

| Skill | Cuándo |
|---|---|
| `geoclick-frontend` | Cualquier trabajo en la interfaz (carpeta `web/`). Es la guía principal del objetivo 1. |
| `design-taste-frontend` | Diseño visual; para la app usar su modo **app screens** (`references/app-screens.md`). |
| `vercel-react-best-practices` | Rendimiento de React; solo reglas de cliente (es un SPA con Vite, no Next.js). |
| `web-design-guidelines` | Revisar la interfaz terminada (accesibilidad y UX). |
