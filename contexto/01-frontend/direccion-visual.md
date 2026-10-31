# Dirección visual del frontend

Estado: **propuesta**, con el logo ya elegido entre las propuestas del autor (ver `logo.md`).

## Por qué este estilo

GeoClick! es una herramienta de trabajo, no una página para leer: la pantalla principal es un mapa donde
se dibuja y se revisa. Por eso se usa el modo **app screens** de taste-skill. De sus siete estilos se
elige **`framed-sheet`** ("B2B analytics, developer platforms, builders"; claro, densidad media):

- un marco tintado (barra lateral y superior) y la hoja de trabajo en blanco: el mapa ocupa la hoja;
- el único color fuerte es el turquesa del boceto (`#1f7d72`, 5:1 sobre blanco), que va en los datos (el
  área, el medidor, la capa activa) y no en el cromo; armoniza con imágenes satelitales sin competir con
  ellas. El tinta del boceto (`#264653`, 10:1) queda como color de texto. Ocre, arena y siena del boceto
  no se usan en el cromo; a lo más como colores de capas (cicatrices, quemas). Los tokens de abajo usan
  el petróleo de `framed-sheet` y se reemplazan por estos dos en el paso 1.1;
- claro y sobrio, coherente con el reporte PDF que se descarga.

Se descartan los estilos oscuros (`data-terminal`, `true-black-flat`): pensados para monitoreo y medios;
el público de la ES1 (municipios, consultoras, academia, personas) trabaja de día y en oficina.

## Tokens (de `framed-sheet`, con los grises de `app-screens.md` §9.5)

```css
:root {
  --ground: #f9fbfc;  --surface: #ffffff;  --raised: #f4f6f8;  --active: #ebedee;
  --border: #e8eaec;  --rule: #f0f1f2;     --control: #cdced1;
  --text: #131416;    --muted: #5d5f60;    --faint: #6b6b6b;
  --primary: #131416;                      /* botón principal casi negro */
  --accent: #1b6c80;                       /* datos: área, medidor, capa activa (6:1 sobre blanco) */
  --positive: #1e7b4f;  --negative: #c4242a;  --warning: #92400e;
  --pill-positive-bg: #dcfae5; --pill-positive-ink: #04250e;
  --pill-negative-bg: #ffedea; --pill-negative-ink: #831c1e;
  --pill-warning-bg:  #fffbeb; --pill-warning-ink:  #92400e;
  --radius-card: 8px; --radius-control: 6px; --radius-sheet: 16px; --sheet-inset: 8px;
  --gap: 24px; --pad: 24px; --control-height: 32px; --row-height: 48px; --sidebar: 228px;
  --font: "IBM Plex Sans", system-ui, sans-serif;   /* IBM Plex Mono solo para ID de consulta */
  --fs-title: 22px; --fs-section: 16px; --fs-kpi: 28px; --fs-body: 14px; --fs-small: 12px;
}
```

IBM Plex Sans (licencia OFL) trae tildes, ñ y cifras tabulares; se sirve desde el propio sitio.

## Identidad de GeoClick! (lo que lo distingue de una plantilla)

- **Marca:** monograma simple en petróleo arriba de la barra lateral, con el nombre y el saldo del usuario
  u organización como alcance ("Municipalidad de Calbuco · 340 créditos").
- **Elemento propio: el medidor de área.** Barra con los km² dibujados contra el tope (25 u 81), con la
  marca de 25 km² donde el costo se duplica y el exceso en rojo. Es lo primero que se lee al dibujar.
- **Palabras del oficio**, no genéricas: "Área dibujada", "Sin imágenes despejadas", "Desde la caché",
  "No se cobró", "Fecha de captura".

## Fondo de relieve (31-10-2026, autor)

El sitio público y el marco de la app (alrededor de la hoja blanca) llevan de fondo las curvas de nivel del
autor (`referencias/patrones_relieve.zip`, fuera de git): el mosaico claro de 1200 px, sin costuras, en WebP
calidad 80 (`web/public/fondos/relieve-claro.webp`, 50 KB), con la utilidad `bg-relief` de `index.css` y el
color de respaldo `--color-relief: #edf1f3`.

- Sobre el relieve solo va texto `ink` (8,9:1) o `muted` (5,5:1). `faint`, `accent` y el naranja de marca
  bajan a 4,3:1: no se usan como texto directo sobre el relieve (el «Click!» del logo es logotipo, exento).
- Mapa, tablas, formularios y tarjetas siguen sobre blanco: el relieve es marco, no fondo de datos.
- El ítem activo de la barra lateral es blanco con borde (el gris `active` no se distinguía del relieve).
- Las versiones oscuras del patrón quedan disponibles si algún día hay modo oscuro.

## El área sobre el mapa

Contorno doble para leerse sobre cualquier fondo (≥ 3:1): trazo blanco de 4 px debajo y petróleo de
2 px encima; relleno petróleo al 12 %. Vértices de 10 px, blancos con borde petróleo. Fuera de límite:
el contorno pasa a `--negative`.

## Leyendas de las capas

Escalas fijas para todo el sitio (CP-09: misma escala y leyenda al comparar):

| Capa | Escala | Notas |
|---|---|---|
| NDVI | Divergente café → blanco → verde (ColorBrewer BrBG), −1 a 1, marcas en −1, −0,5, 0, 0,5, 1 | BrBG es apta para daltonismo; RdYlGn no |
| Elevación | Secuencial perceptual (Crameri *batlow* o *viridis*), rango del área, en m | Rango mostrado con números en la leyenda |
| Pendiente | 5 clases: 0–5, 5–15, 15–25, 25–35, > 35° (rampa secuencial de un tono) | Mismas clases que el notebook |
| Cobertura | Colores oficiales de ESA WorldCover v200, con el nombre de cada clase | Verificar los hex contra la leyenda oficial de ESA antes de fijarlos |
| Inundaciones (n.° de eventos) | Secuencial azul, enteros | |
| Cicatrices / quemas | Un color plano cada una, sin rampa | |
| Temperatura y precipitación | Gráficos: precipitación en barras petróleo, temperatura en línea tinta; sin leyenda si hay una sola serie | Reglas de `app-screens.md` §6 |

Cada leyenda dice: producto, fecha del dato, fuente y resolución.

## Qué no va (reglas de la skill que más se rompen en apps de mapas)

Barra lateral oscura o de color; tarjetas KPI con iconos en círculos; degradados y sombras en
paneles en reposo; leyendas con más de un tono por escala sin justificación; violeta o índigo;
"Bienvenido de nuevo 👋"; paginación en listas cortas; números alineados a la izquierda.
