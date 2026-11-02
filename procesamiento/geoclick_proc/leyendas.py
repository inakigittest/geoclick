"""The map colours, the same as web/src/domain/legends.ts (a test keeps them equal): every PNG the
worker paints must read with the legend the frontend draws next to it (CP-07, CP-09)."""

# Elevation: viridis, stretched over the area's own range.
VIRIDIS = ("#440154", "#3b528b", "#21918c", "#5ec962", "#fde725")

# NDVI: ColorBrewer BrBG, fixed from -1 to 1.
BRBG = ("#543005", "#8c510a", "#bf812d", "#dfc27d", "#f6e8c3", "#f5f5f5", "#c7eae5", "#80cdc1", "#35978f", "#01665e", "#003c30")

# ESA WorldCover v200, official colours.
COBERTURA = {
    10: "#006400",
    20: "#ffbb22",
    30: "#ffff4c",
    40: "#f096ff",
    50: "#fa0000",
    60: "#b4b4b4",
    70: "#f0f0f0",
    80: "#0064c8",
    90: "#0096a0",
    95: "#00cf75",
    100: "#fae6a0",
}

# The notebook's slope classes: [0, 5), [5, 15), [15, 25), [25, 35), 35 and over.
PENDIENTE_CORTES = (5, 15, 25, 35)
PENDIENTE_ETIQUETAS = ("0–5°", "5–15°", "15–25°", "25–35°", "Más de 35°")
PENDIENTE = ("#fff7bc", "#fec44f", "#fe9929", "#d95f0e", "#993404")

# Floods per cell: 1, 2, and 3 or more events.
INUNDACIONES = {1: "#9ecae1", 2: "#4292c6", 3: "#08519c"}

# «Cauces, quebradas y masas de agua», the notebook's colours (cell 11): rivers (JRC), water seen at some time
# 1984–2021, the drainage network (its legend colour; the map shades it in Blues by basin) and the sea.
HIDROGRAFIA = {1: "#2a78d6", 2: "#1baf7a", 3: "#6da7ec", 4: "#0d366b"}
HIDROGRAFIA_ETIQUETAS = {1: "Ríos / esteros (JRC)", 2: "Agua registrada alguna vez 1984–2021", 3: "Red de drenaje (más oscuro = cuenca mayor)", 4: "Mar"}
# matplotlib's Blues (ColorBrewer, 9 classes).
BLUES = ("#f7fbff", "#deebf7", "#c6dbef", "#9ecae1", "#6baed6", "#4292c6", "#2171b5", "#08519c", "#08306b")

# Debris-flow or landslide scars, and burnt areas.
CICATRICES = "#d95f0e"
QUEMAS = "#67000d"


def rgb(hex_colour: str) -> tuple[int, int, int]:
    value = int(hex_colour[1:], 16)
    return (value >> 16) & 255, (value >> 8) & 255, value & 255
