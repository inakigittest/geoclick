# Logo

El autor entregó seis propuestas en dos zips («Seis direcciones · fondo claro» y «· fondo oscuro»), fuera
del repositorio. Se eligió la **02 · Clic sobre el terreno**: un cursor que hace clic sobre curvas de nivel.

## Por qué esta

- Es la única que dibuja **la acción del producto**: el usuario hace clic y dibuja un área sobre el terreno.
  Las demás muestran un objeto (pin, planeta, gota, píxeles) que podría ser de cualquier servicio de mapas.
- Dice el nombre: curvas de nivel (*Geo*) y cursor (*Click*).
- Se lee a 28 px y en el favicon de 16 px: el cursor es una silueta que se reconoce sola.
- Descartadas: 01 pin topográfico (el pin con curvas es el lugar común de los mapas), 03 monograma (bien
  a tamaño grande, pero la G de curvas se pierde a 16 px), 04 órbita y 05 píxel (hablan del satélite, no
  del usuario), 06 gota y cordillera (sugiere solo agua; el producto cubre más).

## Cómo quedó en la app

- `web/src/components/layout/BrandMark.tsx` (símbolo + palabra) y `web/public/favicon.svg`.
- **Colores:** las curvas en la tinta de la app (`ink`, #264653, casi igual al #0F4C5C de la propuesta) y el
  cursor y «Click!» en el naranja de la propuesta, un poco más oscuro (`--color-brand-click`, #C04B26 en vez de
  #D2552E) para llegar a 4,6:1 sobre el fondo de la app (paso 1.10). El naranja es solo de la
  marca: los datos siguen en turquesa y los botones en tinta. Viene de la misma familia que el siena del boceto.
- **Palabra:** Sora 700 (la de la propuesta), solo para el nombre; el resto de la interfaz sigue en IBM Plex
  Sans. Se carga un único peso latino (`@fontsource/sora/latin-700.css`).
- **Nombre:** se mantiene «GeoClick!» con el signo, como en el informe; las propuestas lo omitían.
- **A tamaño chico** se quitó la curva interior (quedaba tapada por el cursor) y se engrosaron los trazos.
- **Favicon:** sobre un cuadrado en tinta, con las curvas y el cursor en los tonos de la variante oscura
  (#7CC6D2 y #F0784A), para que se vea en pestañas claras y oscuras.
- El pie de la portada repite el nombre a ancho completo con la misma partición de colores.
