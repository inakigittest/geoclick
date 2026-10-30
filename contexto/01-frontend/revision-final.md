# Revisión final del frontend (paso 1.10)

Criterio de término: **sin hallazgos de severidad alta** y **primera consulta en ≤ 4 pasos** (K5). Cumplido.

## Cómo se revisó

| Revisión | Herramienta | Queda en el repo |
|---|---|---|
| Accesibilidad automática (WCAG 2.0/2.1/2.2 A y AA + buenas prácticas) en las 16 pantallas, escritorio y teléfono, y en los estados que no son una ruta (área dibujada con precio, consulta con comparación, pasarela, retorno del pago, menú del teléfono) | axe-core vía Playwright | `web/e2e/accesibilidad.spec.ts` (35 pruebas) |
| Teclado: todas las paradas de tabulador de 12 pantallas con foco visible; primera consulta completa solo con teclado; enlace «Saltar al contenido» | Playwright | `web/e2e/teclado.spec.ts` (K5 y salto) |
| Reglas de interfaz (accesibilidad, foco, formularios, animación, tipografía, imágenes, rendimiento, navegación, táctil) | web-design-guidelines (Vercel) | — |
| Crítica visual de las 14 pantallas a 1440, 768 y 390 px, sin errores de consola ni desborde | capturas propias | — |
| Rendimiento: tamaño de paquetes e imágenes | `vite build` | — |

El inspector de design-taste-frontend (`inspect.mjs`, `lint.mjs`) **no se corrió**: sigue sin regla de permiso
en `.claude/settings.local.json` (ver `portada.md`). Lo reemplazaron axe y la revisión con capturas.

## Hallazgos y lo que se hizo

| Severidad | Hallazgo | Arreglo |
|---|---|---|
| Alta | Los 8 vértices del área (Geoman) eran botones sin nombre en el orden del tabulador: 8 paradas que con teclado no hacen nada | Salen del tabulador y del árbol de accesibilidad; con teclado el área se edita por coordenadas (WCAG 2.5.7) |
| Alta | En Estadísticas (teléfono) la hoja con scroll no tenía nada enfocable: sin mouse no se podía desplazar | La hoja (`main#contenido`) es enfocable; el enlace de salto llega ahí |
| Media | «Click!» del logo con contraste 3,9:1 | Naranja de marca #D2552E → #C04B26 (4,6:1); los logotipos están exentos, pero a 17 px conviene leerlo |
| Media | Resultado: título `h3` sin `h2` antes (leyenda de la capa) | La leyenda usa `h2` |
| Media | Nueva consulta: dos regiones `aside` sin nombre | «Menú y cuenta» y «Datos de la consulta» |
| Media | Organización (teléfono): correos largos cortados a mitad de palabra | Una línea con «…» y el correo completo al pasar el puntero |
| Baja | Fechas de movimientos partidas en dos líneas a 390 px | `whitespace-nowrap` |
| Baja | El indicador de carga giraba con «reducir movimiento» activo | Solo gira sin esa preferencia |
| Baja | Faltaba `theme-color` | `#f6f9f9`, el fondo de la app |
| Baja | La escena del inicio se movía (deriva lenta) | Quitada a pedido del autor: la imagen es fija |
| Baja, se deja | Barra del mapa (teléfono): «Coordenadas» queda cortado | La barra se desplaza en horizontal y el borde cortado lo indica; con tabulador se llega igual |
| Baja, se deja | Catálogo (teléfono): tabla con desplazamiento horizontal | Pantalla de administración; la tabla mantiene sus 5 columnas |
| Baja, se deja | 4 avisos de oxlint heredados del boceto | No afectan el funcionamiento |

## Rendimiento

- Las pantallas de la app (historial, créditos, organización, soporte, catálogo, estadísticas) se cargan al
  entrar a ellas, como ya lo hacían las del mapa. El paquete de la portada baja de 126,9 a 120,5 KB comprimidos;
  el resto es React, el enrutador y el backend de ejemplo, que el objetivo 2 reemplaza por supabase-js.
- Imágenes de la portada en WebP desde los PNG del reporte: 944 → 783 KB (−17 %). La escena del inicio se
  pide con prioridad alta; las demás, en diferido.
- Mapa: Leaflet + Geoman 83 KB y límite de Chile 67 KB comprimidos, solo en Nueva consulta y Resultado.

## K5: primera consulta en 4 pasos

`teclado.spec.ts` la hace solo con teclado: (1) área por coordenadas, (2) servicio con su precio ya
calculado, (3) período por defecto sin tocar, (4) «Consultar por N créditos». Con mouse es igual, dibujando
el rectángulo en el paso 1. El tiempo (≤ 2 minutos) se mide con personas en la beta (objetivo 7).
