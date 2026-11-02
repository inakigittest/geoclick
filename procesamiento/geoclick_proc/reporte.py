"""The query's PDF report (CU-06, CP-10), the notebook's cell 25 in the app's style (step 6.0, approved by the
author on 01-11-2026): one section per group of products the query has, from what the worker left in Storage
(each product's `producto.json`, its PNG layers and its CSV files). ReportLab only, no matplotlib: the worker
stays far from Vercel's 500 MB.
"""

import csv
import io
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from functools import lru_cache
from math import ceil, cos, floor, log10, radians
from pathlib import Path

from PIL import Image as PILImage
from PIL import ImageFilter
from reportlab import rl_config
from reportlab.graphics.charts.barcharts import VerticalBarChart
from reportlab.graphics.charts.linecharts import HorizontalLineChart
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import CondPageBreak, Flowable, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from .leyendas import (
    BRBG,
    CICATRICES,
    COBERTURA,
    HIDROGRAFIA,
    HIDROGRAFIA_ETIQUETAS,
    INUNDACIONES,
    PENDIENTE,
    PENDIENTE_ETIQUETAS,
    QUEMAS,
    VIRIDIS,
)

FUENTES = Path(__file__).parent / "fuentes"
# Binary streams, not ASCII85: a quarter smaller.
rl_config.useA85 = 0
TITULO = "Caracterización preliminar del área"
ANCHO = 17 * cm
MEDIO = 8.3 * cm
# A map takes the page's width up to this height, so two fit on a page with their legends.
MAPA_ALTO = 10 * cm
# The background image goes in as JPEG, at about 200 dpi over half a page: the PNG would weigh 1 MB a map.
FONDO_MAX_PX = 900

# The app's tokens (web/src/index.css).
INK, INK_STRONG, MUTED, FAINT = (colors.HexColor(c) for c in ("#264653", "#1b3540", "#55636a", "#66727a"))
ACCENT, LINE, RAISED = colors.HexColor("#1f7d72"), colors.HexColor("#e3e8e8"), colors.HexColor("#f2f5f5")
# Table borders, darker than LINE so they hold up in print.
BORDER = colors.HexColor("#c5cfd0")
CLICK, SANDY = colors.HexColor("#c04b26"), colors.HexColor("#f4a261")

NOMBRES = {
    "IMG": "Imagen satelital", "NDVI": "NDVI", "DEM": "Elevación y pendiente", "COB": "Cobertura de suelo",
    "TEMP": "Temperatura del período", "PRECIP": "Precipitación del período", "CLIMA_HIST": "Clima histórico",
    "INUND": "Inundaciones", "ALUV": "Aluviones y remociones", "INCEN": "Áreas quemadas",
}
ORDEN = ("IMG", "NDVI", "DEM", "COB", "TEMP", "PRECIP", "CLIMA_HIST", "INUND", "ALUV", "INCEN")
# web/src/domain/legends.ts, COVER_CLASSES.
COBERTURA_NOMBRES = {
    10: "Bosque", 20: "Matorral", 30: "Pastizal", 40: "Cultivos", 50: "Urbano", 60: "Suelo desnudo", 70: "Nieve o hielo",
    80: "Agua", 90: "Humedal", 95: "Manglar", 100: "Musgo o liquen",
}
MESES = ("Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic")

LIMITACIONES = {
    "INUND": "Radar: la nieve húmeda y el suelo saturado pueden imitar agua; se filtran por altura sobre el río y un criterio "
             "de nieve, pero conviene validar las fechas con caudales de la DGA o prensa.",
    "ALUV": "Óptico: loteos, caminos o canteras pueden parecer cicatrices, y la cosecha forestal (tala rasa) o agrícola puede "
            "parecer quema; la resolución temporal es anual (entre temporadas secas). El mar, los estuarios y las planicies "
            "de marea se excluyen de la detección.",
    "CLIMA_HIST": "Precipitación de reanálisis (~10 km): subestima los extremos locales y convectivos, y en la cordillera puede "
                  "diferir bastante de las estaciones; para diseño usar estaciones DGA/DMC o CR2MET. Los períodos de retorno "
                  "con registros cortos (< 30 años) son extrapolaciones con gran incertidumbre.",
    "TEMP": "Temperatura de reanálisis: representa una celda de 10–25 km; en relieve abrupto la de un punto puede diferir "
            "varios grados (≈ −6,5 °C por cada 1.000 m de altura).",
}
LIMITACION_GENERAL = "No incluye geología, suelos ni obras de defensa. Análisis preliminar y descriptivo: no estima probabilidades de eventos futuros."
REFERENCIAS = [
    ({"IMG", "NDVI", "DEM", "INUND", "ALUV", "INCEN"}, "European Space Agency / Copernicus. Sentinel-1 RTC, Sentinel-2 L2A y "
     "Copernicus DEM GLO-30, vía Microsoft Planetary Computer. planetarycomputer.microsoft.com"),
    ({"COB", "ALUV", "INCEN", "INUND"}, "Zanaga, D. et al. (2022). ESA WorldCover 10 m 2021 v200."),
    ({"INUND", "ALUV", "INCEN"}, "Pekel, J.-F. et al. (2016). High-resolution mapping of global surface water and its long-term "
     "changes. Nature 540, 418–422."),
    ({"INUND"}, "Rennó, C. D. et al. (2008). HAND, a new terrain descriptor using SRTM-DEM. Remote Sensing of Environment 112, 3469–3481."),
    ({"INUND", "ALUV"}, "Beven, K. J. y Kirkby, M. J. (1979). A physically based, variable contributing area model of basin "
     "hydrology. Hydrological Sciences Bulletin 24, 43–69."),
    ({"ALUV"}, "Melton, M. A. (1965). The geomorphic and paleoclimatic significance of alluvial deposits in southern Arizona. "
     "Journal of Geology 73, 1–38."),
    ({"INCEN"}, "Key, C. H. y Benson, N. C. (2006). Landscape Assessment (Normalized Burn Ratio). USDA Forest Service, RMRS-GTR-164-CD."),
    ({"TEMP", "PRECIP", "CLIMA_HIST"}, "Muñoz-Sabater, J. et al. (2021). ERA5-Land: a state-of-the-art global reanalysis dataset "
     "for land applications. Earth System Science Data 13, 4349–4383."),
    ({"TEMP", "PRECIP", "CLIMA_HIST"}, "Zippenfenig, P. (2023). Open-Meteo.com Weather API. Zenodo. doi:10.5281/ZENODO.7970649. "
     "Generado con información del Copernicus Climate Change Service. open-meteo.com"),
    ({"CLIMA_HIST"}, "Sen, P. K. (1968). Estimates of the regression coefficient based on Kendall's tau. Journal of the American "
     "Statistical Association 63, 1379–1389."),
    ({"CLIMA_HIST"}, "Gumbel, E. J. (1958). Statistics of Extremes. Columbia University Press."),
    ({"TEMP", "PRECIP", "CLIMA_HIST"}, "NASA Langley Research Center. POWER Project – Prediction Of Worldwide Energy Resources "
     "(respaldo de precipitación, MERRA-2). power.larc.nasa.gov"),
]


@dataclass
class DatosReporte:
    """What the report needs of a query: its request, each product's state, and the delivered products'
    `producto.json`."""

    id: str
    polygon: list[tuple[float, float]]
    area_km2: float
    date_from: str
    date_to: str
    created_at: str
    states: dict[str, dict]  # code -> {"status": ..., "message": ...}
    manifests: dict[str, dict] = field(default_factory=dict)
    compare: tuple[str, str] | None = None
    charged_credits: int | None = None

    @property
    def short_id(self) -> str:
        return self.id[:8]


# --- formatting ---------------------------------------------------------------------------------------


def num(x: float, d: int = 0) -> str:
    """es-CL: dot for thousands, comma for decimals."""
    return f"{x:,.{d}f}".replace(",", "§").replace(".", ",").replace("§", ".")


def fdate(iso: str) -> str:
    y, m, d = iso[:10].split("-")
    return f"{d}-{m}-{y}"


def years_text(years: int) -> str:
    """The notebook's return period: beyond the fitted 2 to 100 years it gives no figure."""
    return "más de 100 años" if years > 100 else "menos de 2 años" if years < 2 else f"{years} años"


@lru_cache(maxsize=1)
def styles() -> dict[str, ParagraphStyle]:
    for name, file in (("Plex", "Regular"), ("Plex-Medium", "Medium"), ("Plex-SemiBold", "SemiBold"), ("Plex-Italic", "Italic")):
        pdfmetrics.registerFont(TTFont(name, str(FUENTES / f"IBMPlexSans-{file}.ttf")))
    return {
        "title": ParagraphStyle("title", fontName="Plex-SemiBold", fontSize=24, leading=29, textColor=INK_STRONG, spaceAfter=6),
        "h1": ParagraphStyle("h1", fontName="Plex-SemiBold", fontSize=17, leading=21, textColor=INK_STRONG, spaceBefore=16, spaceAfter=8),
        "h2": ParagraphStyle("h2", fontName="Plex-SemiBold", fontSize=11.5, leading=15, textColor=INK_STRONG, spaceBefore=10, spaceAfter=5),
        "p": ParagraphStyle("p", fontName="Plex", fontSize=9.5, leading=13.5, textColor=INK, spaceAfter=4),
        "bullet": ParagraphStyle("bullet", fontName="Plex", fontSize=9.5, leading=13.5, textColor=INK, leftIndent=9, firstLineIndent=-9, spaceAfter=3),
        "small": ParagraphStyle("small", fontName="Plex", fontSize=8, leading=10.5, textColor=MUTED),
        "source": ParagraphStyle("source", fontName="Plex", fontSize=8, leading=10.5, textColor=MUTED, leftIndent=Mapa.LEFT),
        "caption": ParagraphStyle("caption", fontName="Plex-Italic", fontSize=8, leading=10.5, textColor=MUTED, spaceBefore=3, spaceAfter=6),
        "cell": ParagraphStyle("cell", fontName="Plex", fontSize=8.5, leading=11, textColor=INK),
        "cellr": ParagraphStyle("cellr", fontName="Plex", fontSize=8.5, leading=11, textColor=INK, alignment=2),
        "label": ParagraphStyle("label", fontName="Plex", fontSize=7.5, leading=9.5, textColor=MUTED),
        "labelr": ParagraphStyle("labelr", fontName="Plex", fontSize=7.5, leading=9.5, textColor=MUTED, alignment=2),
        "big": ParagraphStyle("big", fontName="Plex-Medium", fontSize=15, leading=18, textColor=INK_STRONG),
    }


# --- building blocks ----------------------------------------------------------------------------------


def table(rows: list[list], widths: list[float], numeric: tuple[int, ...] = ()) -> Table:
    S = styles()
    data = []
    for i, row in enumerate(rows):
        head = i == 0
        data.append([Paragraph(str(cell), S[("labelr" if head else "cellr") if j in numeric else ("label" if head else "cell")])
                     for j, cell in enumerate(row)])
    t = Table(data, colWidths=widths, repeatRows=1, hAlign="LEFT")
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("GRID", (0, 0), (-1, -1), 0.5, BORDER), ("BACKGROUND", (0, 0), (-1, 0), RAISED),
        ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
        ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def side_by_side(left, right, widths=(8.5 * cm, 8.5 * cm)) -> Table:
    t = Table([[left, right]], colWidths=list(widths))
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    return t


def stack(*items) -> Table:
    t = Table([[item] for item in items])
    t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 1), ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
    return t


def figures(items: list[tuple[str, str, str]], cols: int = 3) -> Table:
    """Key figures as the app's Figures: a label, a large value, a note."""
    S = styles()
    cells = [stack(Paragraph(label, S["label"]), Paragraph(value, S["big"]), Paragraph(note, S["small"])) for label, value, note in items]
    rows = [cells[i:i + cols] for i in range(0, len(cells), cols)]
    rows[-1] += [""] * (cols - len(rows[-1]))
    t = Table(rows, colWidths=[ANCHO / cols] * cols)
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 6),
                           ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LINEABOVE", (0, 0), (-1, -1), 0.6, LINE)]))
    return t


class Leyenda(Flowable):
    """A legend: coloured squares with their labels, in as many lines as the width needs."""

    LINE_HEIGHT = 12

    def __init__(self, items: list[tuple[str, str]], width: float = ANCHO, indent: float = 0):
        super().__init__()
        self.items, self.max_width, self.indent = items, width, indent

    def wrap(self, avail_width, _):
        styles()
        self.width = min(avail_width, self.max_width + self.indent)
        self.lines: list[list[tuple[float, str, str]]] = [[]]
        x = 0.0
        for colour, label in self.items:
            item = 11 + pdfmetrics.stringWidth(label, "Plex", 8) + 12
            if self.lines[-1] and self.indent + x + item > self.width:
                self.lines.append([])
                x = 0.0
            self.lines[-1].append((x, colour, label))
            x += item
        self.height = len(self.lines) * self.LINE_HEIGHT + 2
        return self.width, self.height

    def draw(self):
        c = self.canv
        c.setFont("Plex", 8)
        for i, line in enumerate(self.lines):
            y = self.height - (i + 1) * self.LINE_HEIGHT
            for x, colour, label in line:
                c.setFillColor(colors.HexColor(colour))
                c.rect(self.indent + x, y + 1, 8, 8, stroke=0, fill=1)
                c.setFillColor(MUTED)
                c.drawString(self.indent + x + 11, y + 1.8, label)


def ramp_bar(stops: tuple[str, ...], low: str, high: str, width: float = MEDIO, indent: float = 0) -> Drawing:
    """A continuous legend: the ramp with its two ends."""
    styles()
    d = Drawing(indent + width, 20)
    n = 60
    for i in range(n):
        t = i / (n - 1) * (len(stops) - 1)
        j = min(int(t), len(stops) - 2)
        a, b = colors.HexColor(stops[j]), colors.HexColor(stops[j + 1])
        f = t - j
        c = colors.Color(a.red + (b.red - a.red) * f, a.green + (b.green - a.green) * f, a.blue + (b.blue - a.blue) * f)
        d.add(Rect(indent + i * width / n, 10, width / n + 0.5, 7, fillColor=c, strokeColor=None))
    d.add(String(indent, 0, low, fontName="Plex", fontSize=7, fillColor=MUTED))
    d.add(String(indent + width, 0, high, fontName="Plex", fontSize=7, fillColor=MUTED, textAnchor="end"))
    return d


def caption(n: int, text: str) -> Paragraph:
    return Paragraph(f"<font name='Plex-SemiBold'>Figura {n}.</font> {text}", styles()["caption"])


def jpeg(image: PILImage.Image) -> ImageReader:
    """An image flattened on the map's grey (transparent outside the polygon) and saved as JPEG, at most
    FONDO_MAX_PX on its longer side."""
    scale = min(1.0, FONDO_MAX_PX / max(image.size))
    small = image.resize((round(image.width * scale), round(image.height * scale))) if scale < 1 else image
    flat = PILImage.new("RGB", small.size, (242, 245, 245))
    flat.paste(small, mask=small.getchannel("A"))
    out = io.BytesIO()
    flat.save(out, "JPEG", quality=82)
    return ImageReader(io.BytesIO(out.getvalue()))


class Capa:
    """A layer ready to draw: an image and its [[south, west], [north, east]] bounds."""

    def __init__(self, image: ImageReader, bounds: list[list[float]]):
        self.image, self.bounds = image, bounds


# Steps of the coordinates on a map's frame, in degrees; each label needs about 42 pt.
PASOS_GRADOS = (0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1.0)
PASOS_KM = (0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50)


def graticule(lo: float, hi: float, length: float, positive: str, negative: str, gap: float = 42) -> list[tuple[float, str]]:
    """Round coordinates between lo and hi with at least `gap` points between them, labelled as «33,42° S»."""
    step = next((s for s in PASOS_GRADOS if s / (hi - lo) * length >= gap), PASOS_GRADOS[-1])
    decimals = max(0, -floor(log10(step) + 1e-9))
    out, i = [], ceil(lo / step - 1e-9)
    while i * step <= hi + 1e-12:
        v = i * step
        out.append((v, f"{num(abs(v), decimals)}° {negative if v < 0 else positive}"))
        i += 1
    return out


class Mapa(Flowable):
    """Layers in one lon/lat frame with the ground's aspect and the polygon on top; the coordinates on the frame,
    and north and a scale bar inside it, on white so they read over any layer."""

    # Room for the latitudes (turned) on the left and the longitudes below.
    LEFT, BOTTOM, PAD = 13, 12, 3

    def __init__(self, layers: list[Capa], width: float, polygon: list[tuple[float, float]], max_height: float = MAPA_ALTO):
        super().__init__()
        self.layers, self.polygon = layers, polygon
        lons, lats = [p[0] for p in polygon], [p[1] for p in polygon]
        pad_lon, pad_lat = (max(lons) - min(lons)) * 0.04, (max(lats) - min(lats)) * 0.04
        self.w, self.e, self.s, self.n = min(lons) - pad_lon, max(lons) + pad_lon, min(lats) - pad_lat, max(lats) + pad_lat
        self.k = cos(radians((self.s + self.n) / 2))
        aspect = (self.n - self.s) / ((self.e - self.w) * self.k)
        self.fw = width - self.LEFT - self.PAD
        self.fh = self.fw * aspect
        if self.fh > max_height:
            self.fh, self.fw = max_height, max_height / aspect
        self.width, self.height = self.fw + self.LEFT + self.PAD, self.fh + self.BOTTOM + self.PAD

    def wrap(self, *_):
        return self.width, self.height

    def xy(self, lon: float, lat: float) -> tuple[float, float]:
        return (self.LEFT + (lon - self.w) / (self.e - self.w) * self.fw,
                self.BOTTOM + (lat - self.s) / (self.n - self.s) * self.fh)

    def draw(self):
        c = self.canv
        x0, y0 = self.LEFT, self.BOTTOM
        c.saveState()
        c.setFillColor(RAISED)
        c.rect(x0, y0, self.fw, self.fh, stroke=0, fill=1)
        clip = c.beginPath()
        clip.rect(x0, y0, self.fw, self.fh)
        c.clipPath(clip, stroke=0, fill=0)
        for layer in self.layers:
            (s, w), (n, e) = layer.bounds
            lx0, ly0 = self.xy(w, s)
            lx1, ly1 = self.xy(e, n)
            c.drawImage(layer.image, lx0, ly0, lx1 - lx0, ly1 - ly0, mask="auto")
        outline = c.beginPath()
        for i, (lon, lat) in enumerate(self.polygon):
            x, y = self.xy(lon, lat)
            (outline.moveTo if i == 0 else outline.lineTo)(x, y)
        outline.close()
        for colour, width in ((colors.white, 2.2), (INK_STRONG, 0.8)):
            c.setStrokeColor(colour)
            c.setLineWidth(width)
            c.drawPath(outline, stroke=1, fill=0)
        self.north(c)
        self.scale(c)
        c.restoreState()
        self.frame(c)

    @staticmethod
    def badge(c, x: float, y: float, w: float, h: float) -> None:
        c.saveState()
        c.setFillColor(colors.white)
        c.setFillAlpha(0.88)
        c.roundRect(x, y, w, h, 2, stroke=0, fill=1)
        c.restoreState()

    def north(self, c) -> None:
        w, h = 14, 23
        x, y = self.LEFT + self.fw - 5 - w, self.BOTTOM + self.fh - 5 - h
        self.badge(c, x, y, w, h)
        cx = x + w / 2
        c.setFillColor(INK_STRONG)
        c.setFont("Plex-SemiBold", 7.5)
        c.drawCentredString(cx, y + h - 8.5, "N")
        arrow = c.beginPath()
        arrow.moveTo(cx, y + 12)
        arrow.lineTo(cx - 3.5, y + 3)
        arrow.lineTo(cx, y + 5.5)
        arrow.lineTo(cx + 3.5, y + 3)
        arrow.close()
        c.drawPath(arrow, stroke=0, fill=1)

    def scale(self, c) -> None:
        """A round distance up to 30 % of the width, in two halves, with 0 and its length above."""
        per_km = self.fw / ((self.e - self.w) * 111.32 * self.k)
        km = max((k for k in PASOS_KM if k * per_km <= 0.3 * self.fw), default=PASOS_KM[0])
        bar = km * per_km
        label = f"{num(km * 1000)} m" if km < 1 else f"{num(km)} km"
        size = 6.5
        end = max(6, pdfmetrics.stringWidth(label, "Plex-Medium", size) / 2 + 4)
        x, y = self.LEFT + 5, self.BOTTOM + 5
        self.badge(c, x, y, 6 + bar + end, 17)
        bx, by = x + 6, y + 4
        c.setLineWidth(0.4)
        c.setStrokeColor(INK_STRONG)
        for i, fill in enumerate((INK_STRONG, colors.white)):
            c.setFillColor(fill)
            c.rect(bx + i * bar / 2, by, bar / 2, 2.6, stroke=1, fill=1)
        c.setFillColor(INK_STRONG)
        c.setFont("Plex-Medium", size)
        c.drawCentredString(bx, by + 5, "0")
        c.drawCentredString(bx + bar, by + 5, label)

    def frame(self, c) -> None:
        x0, y0, x1, y1 = self.LEFT, self.BOTTOM, self.LEFT + self.fw, self.BOTTOM + self.fh
        c.saveState()
        c.setStrokeColor(INK_STRONG)
        c.setLineWidth(0.6)
        c.rect(x0, y0, self.fw, self.fh, stroke=1, fill=0)
        size = 6.5
        c.setFont("Plex", size)
        c.setFillColor(MUTED)
        for lon, text in graticule(self.w, self.e, self.fw, "E", "O"):
            x = self.xy(lon, self.s)[0]
            c.line(x, y0, x, y0 - 3)
            half = pdfmetrics.stringWidth(text, "Plex", size) / 2
            if x - half >= x0 - 2 and x + half <= x1 + self.PAD:
                c.drawCentredString(x, y0 - 9.5, text)
        for lat, text in graticule(self.s, self.n, self.fh, "N", "S"):
            y = self.xy(self.w, lat)[1]
            c.line(x0, y, x0 - 3, y)
            half = pdfmetrics.stringWidth(text, "Plex", size) / 2
            if y - half >= y0 - 2 and y + half <= y1 + self.PAD:
                c.saveState()
                c.translate(x0 - 5, y)
                c.rotate(90)
                c.drawCentredString(0, 0, text)
                c.restoreState()
        c.restoreState()


def spaced(labels: list[str], width: float, size: float = 7) -> list[str]:
    """The axis labels that fit: of two that would touch, the later one stays (a whole year's start beats the
    period's first, partial year)."""
    slot = width / max(len(labels), 1)
    out, last = list(labels), None
    for i, label in enumerate(labels):
        if not label:
            continue
        if last is not None and (i - last) * slot < (pdfmetrics.stringWidth(labels[last], "Plex", size)
                                                     + pdfmetrics.stringWidth(label, "Plex", size)) / 2 + 3:
            out[last] = ""
        last = i
    return out


def value_axis(top: float) -> tuple[float, float, int]:
    """From 0 to a round top in at most five steps, and the decimals the step needs; all zeros go up to 1."""
    raw = (top if top > 0 else 1) / 5
    magnitude = 10 ** floor(log10(raw))
    step = next(m * magnitude for m in (1, 2, 5, 10) if m * magnitude >= raw * (1 - 1e-9))
    return ceil((top if top > 0 else 1) / step - 1e-9) * step, step, max(0, -floor(log10(step) + 1e-9))


def bar_chart(values: list[float], labels: list[str], fills: list, unit: str, width: float = ANCHO, height: float = 6 * cm) -> Drawing:
    styles()
    d = Drawing(width, height)
    bc = VerticalBarChart()
    bc.x, bc.y, bc.width, bc.height = 34, 18, width - 40, height - 32
    bc.data = [values]
    bc.categoryAxis.categoryNames = spaced(labels, bc.width)
    for axis in (bc.categoryAxis, bc.valueAxis):
        axis.labels.fontName, axis.labels.fontSize, axis.labels.fillColor, axis.strokeColor = "Plex", 7, MUTED, LINE
    bc.categoryAxis.tickDown = 0
    top, step, decimals = value_axis(max(values or [0]))
    bc.valueAxis.valueMin, bc.valueAxis.valueMax, bc.valueAxis.valueStep = 0, top, step
    bc.valueAxis.visibleGrid, bc.valueAxis.gridStrokeColor = True, LINE
    bc.valueAxis.labelTextFormat = lambda v: num(v, decimals)
    bc.barSpacing = 0.6 if len(values) < 80 else 0
    bc.groupSpacing = 2 if len(values) < 80 else 0.3
    bc.bars[0].strokeColor = None
    for i, fill in enumerate(fills):
        bc.bars[(0, i)].fillColor = fill
    d.add(bc)
    d.add(String(34, height - 8, unit, fontName="Plex", fontSize=7, fillColor=MUTED))
    return d


def line_chart(values: list[float], labels: list[str], unit: str, width: float = ANCHO, height: float = 5 * cm) -> Drawing:
    styles()
    d = Drawing(width, height)
    lc = HorizontalLineChart()
    lc.x, lc.y, lc.width, lc.height = 30, 18, width - 36, height - 32
    lc.data = [values]
    lc.categoryAxis.categoryNames = spaced(labels, lc.width)
    for axis in (lc.categoryAxis, lc.valueAxis):
        axis.labels.fontName, axis.labels.fontSize, axis.labels.fillColor, axis.strokeColor = "Plex", 7, MUTED, LINE
    lc.categoryAxis.tickDown = 0
    lc.valueAxis.visibleGrid, lc.valueAxis.gridStrokeColor = True, LINE
    lc.valueAxis.labelTextFormat = lambda v: num(v, 1 if max(values) - min(values) < 5 else 0)
    lc.lines[0].strokeColor, lc.lines[0].strokeWidth = INK, 1.4
    d.add(lc)
    d.add(String(30, height - 8, unit, fontName="Plex", fontSize=7, fillColor=MUTED))
    return d


# --- the report ---------------------------------------------------------------------------------------


class Reporte:
    def __init__(self, datos: DatosReporte, read: Callable[[str], bytes], generated: date):
        self.d, self.read, self.generated = datos, read, generated
        self.M = datos.manifests
        self.S = styles()
        self.n_figure = 0
        self.story: list = []
        self.images: dict[str, PILImage.Image] = {}
        self._background: list[Capa] | None = None

    # layers

    def layer(self, code: str, layer_id: str | None = None, comparison: bool = False) -> dict | None:
        manifest = self.M.get(code)
        if not manifest:
            return None
        layers = ((manifest.get("comparison") or {}).get("layers") or []) if comparison else manifest.get("layers") or []
        return next((layer for layer in layers if layer_id is None or layer["id"] == layer_id), None)

    def pil(self, entry: dict) -> PILImage.Image:
        if entry["path"] not in self.images:
            self.images[entry["path"]] = PILImage.open(io.BytesIO(self.read(entry["path"]))).convert("RGBA")
        return self.images[entry["path"]]

    def capa(self, entry: dict, thicken: int = 0, photo: bool = False) -> Capa:
        image = self.pil(entry)
        if thicken:
            # Patches of a few pixels vanish in print: thickened, as the notebook did with the scars.
            image = image.filter(ImageFilter.MaxFilter(thicken))
        if photo:
            # A continuous ramp (NDVI, elevation) prints as well in JPEG at a tenth of the size.
            return Capa(jpeg(image), entry["bounds"])
        return Capa(ImageReader(image), entry["bounds"])

    def background(self) -> list[Capa]:
        """The Sentinel-2 true colour under the event maps, as JPEG (opaque, smaller), embedded once."""
        if self._background is not None:
            return self._background
        entry = self.layer("IMG", "color_real")
        if entry is None:
            self._background = []
            return []
        self._background = [Capa(jpeg(self.pil(entry)), entry["bounds"])]
        return self._background

    def hydrography(self, code: str) -> KeepTogether | None:
        """The map of channels, ravines and water bodies that INUND and ALUV deliver, events or not."""
        layer = self.layer(code, "hidrografia")
        if layer is None:
            return None
        h = self.M[code]["data"].get("hydrography") or {}
        keys = [(HIDROGRAFIA[c], HIDROGRAFIA_ETIQUETAS[c]) for c in (layer.get("classes") or HIDROGRAFIA)]
        figures_text = (f" Dentro del área: {num(h['networkKm'], 1)} km de red de drenaje, {num(h['riverKm2'], 2)} km² de ríos y esteros y "
                        f"{num(h['waterKm2'], 2)} km² con agua alguna vez." if h else "")
        return self.map_figure([self.capa(layer, photo=True)],
                               "Cauces, quebradas y masas de agua sobre el relieve sombreado. La red de drenaje sale del DEM: celdas a las que "
                               "drenan al menos 0,1 km², más oscuras cuanto mayor es su cuenca (medida dentro del área analizada); ríos, "
                               "esteros y agua, del registro JRC 1984–2021." + figures_text,
                               keys=keys, source_text=f"JRC Global Surface Water y Copernicus DEM GLO-30 · {num(self.M[code]['resolutionM'])} m")

    def mapa(self, layers: list[Capa], width: float = ANCHO, max_height: float = MAPA_ALTO) -> Mapa:
        return Mapa(layers, width, self.d.polygon, max_height)

    def map_figure(self, layers: list[Capa], text: str, code: str | None = None, ramp: tuple[tuple[str, ...], str, str] | None = None,
                   keys: list[tuple[str, str]] | None = None, source_text: str | None = None) -> KeepTogether:
        """A map at the page's width with its legend (a ramp or coloured keys), its source and its caption, never split."""
        m = self.mapa(layers)
        items: list = [m]
        if ramp:
            items.append(ramp_bar(*ramp, width=m.fw, indent=Mapa.LEFT))
        if keys:
            items.append(Leyenda(keys, m.fw, Mapa.LEFT))
        if code:
            items.append(self.source(code))
        elif source_text:
            items.append(Paragraph(source_text, self.S["source"]))
        return KeepTogether(items + [self.figure(text)])

    def figure(self, text: str) -> Paragraph:
        self.n_figure += 1
        return caption(self.n_figure, text)

    def source(self, code: str, style: str = "source") -> Paragraph:
        m = self.M[code]
        res = f" · {num(m['resolutionM'])} m" if m.get("resolutionM") else ""
        return Paragraph(f"{m['source']} · dato del {fdate(m['dataDate'])}{res}", self.S[style])

    def has(self, *codes: str) -> bool:
        return any(code in self.M for code in codes)

    def csv_rows(self, code: str, name: str) -> list[dict]:
        entry = next((f for f in self.M[code].get("files") or [] if f["name"] == name), None)
        if entry is None:
            return []
        return list(csv.DictReader(io.StringIO(self.read(entry["path"]).decode("utf-8-sig"))))

    def section(self, title: str, need: float = 9 * cm) -> None:
        """A section goes on with the page while its title and first figure (`need`) fit on what is left."""
        self.story += [CondPageBreak(need), Paragraph(title, self.S["h1"])]

    # sections

    def cover(self) -> None:
        S, d = self.S, self.d
        brand = Paragraph("<font color='#264653'>Geo</font><font color='#c04b26'>Click!</font>",
                          ParagraphStyle("brand", fontName="Plex-SemiBold", fontSize=20, leading=24))
        compare = f" · comparado con {fdate(d.compare[0])} a {fdate(d.compare[1])}" if d.compare else ""
        self.story += [brand, Spacer(1, 0.5 * cm), Paragraph(TITULO, S["title"]),
                       Paragraph(f"Consulta {d.short_id} · {num(d.area_km2, 1)} km² · período {fdate(d.date_from)} a "
                                 f"{fdate(d.date_to)}{compare} · creada el {fdate(d.created_at)} · generado el "
                                 f"{self.generated:%d-%m-%Y}", S["small"]), Spacer(1, 0.5 * cm)]
        bullets = [Paragraph("Resumen", S["h2"])] + [Paragraph(f"• {text}", S["bullet"]) for text in self.summary()]
        layers = self.background() or ([self.capa(self.layer("DEM", "elevacion"), photo=True)] if self.layer("DEM", "elevacion") else [])
        what = (f"sobre la imagen Sentinel-2 del {fdate(self.M['IMG']['dataDate'])}" if "IMG" in self.M
                else "sobre la elevación" if layers else "")
        self.story += [side_by_side(self.mapa(layers, 7.6 * cm, 9 * cm), bullets, (7.9 * cm, 9.1 * cm)),
                       self.figure(f"Área consultada {what}.".replace("  ", " ").replace(" .", ".")
                                   + " Coordenadas geográficas en grados (WGS 84).")]
        key = self.key_figures()
        if key:
            self.story += [Spacer(1, 0.2 * cm), figures(key)]
        rows = [["Producto", "Fuente", "Fecha del dato", "Resolución"]]
        missing = []
        for code in ORDEN:
            state = d.states.get(code)
            if state is None:
                continue
            m = self.M.get(code)
            if m:
                res = f"{num(m['resolutionM'])} m" if m.get("resolutionM") else "punto central"
                rows.append([NOMBRES[code], m["source"], fdate(m["dataDate"]), res])
            else:
                rows.append([NOMBRES[code], "no disponible", "—", "—"])
                missing.append(f"{NOMBRES[code]}: {state.get('message') or 'no disponible'}")
        self.story += [Paragraph("Productos de la consulta", S["h2"]), table(rows, [4.2 * cm, 6.6 * cm, 3 * cm, 3.2 * cm])]
        for text in missing:
            self.story.append(Paragraph(text, S["small"]))
        credits = f" Se cobraron {num(d.charged_credits)} créditos." if d.charged_credits is not None else ""
        self.story.append(Paragraph(f"Análisis preliminar y descriptivo: identifica lo que ocurrió en el área y sus condiciones; "
                                    f"no estima probabilidades de eventos futuros.{credits}", S["caption"]))

    def summary(self) -> list[str]:
        out, M = [], self.M
        if "DEM" in M:
            t = M["DEM"]["data"]
            water = next((c["km2"] for c in (M.get("COB", {}).get("data") or {}).get("classes", []) if c["code"] == 80), None)
            out.append(f"Área de {num(t['areaKm2'], 1)} km², elevación de {num(t['elevationM']['min'])} a {num(t['elevationM']['max'])} m"
                       + (f"; {num(water, 1)} km² de agua." if water and water >= 0.05 else "."))
        if "INUND" in M:
            f = M["INUND"]["data"]
            largest = max(f["events"], key=lambda e: e["km2"]) if f["events"] else None
            out.append(f"Inundaciones: {len(f['events'])} en {num(f['radarPasses'])} pasadas de radar"
                       + (f"; la mayor, {num(largest['km2'], 2)} km² el {fdate(largest['date'])}." if largest else "."))
        if "ALUV" in M or "INCEN" in M:
            parts = []
            if "ALUV" in M:
                parts.append(f"cicatrices de aluvión o remoción, {num(M['ALUV']['data']['totalHa'], 1)} ha")
            if "INCEN" in M:
                parts.append(f"áreas quemadas, {num(M['INCEN']['data']['totalHa'], 1)} ha")
            out.append(" y ".join(parts).capitalize() + ", entre temporadas secas.")
        if "CLIMA_HIST" in M:
            h = M["CLIMA_HIST"]["data"]
            out.append(f"Lluvia: {num(h['normalAnnualMm'])} mm al año ({h['normalLabel']}); máxima diaria {num(h['maxDaily']['mm'], 1)} mm "
                       f"el {fdate(h['maxDaily']['date'])}; tendencia {num(h['annualTrendMmPerDecade'], 1)} mm por década "
                       f"(p = {num(h['trendPValue'], 2)}).")
            if "meanTempC" in h:
                out.append(f"Temperatura media {num(h['meanTempC'], 1)} °C; {num(h['tempTrendCPerDecade'], 2)} °C por década; "
                           f"{num(h['frostDaysPerYear'], 1)} heladas al año.")
        elif "PRECIP" in M:
            months = M["PRECIP"]["data"]["months"]
            out.append(f"Lluvia del período: {num(sum(m['value'] for m in months))} mm en {len(months)} meses.")
        if "NDVI" in M and (M["NDVI"].get("data") or {}).get("kind") == "comparacion_ndvi":
            c = M["NDVI"]["data"]
            out.append(f"NDVI medio de {num(c['before']['mean'], 2)} ({fdate(c['before']['date'])}) a {num(c['after']['mean'], 2)} "
                       f"({fdate(c['after']['date'])}); {num(c['lossKm2'], 2)} km² perdieron vegetación.")
        if "IMG" in M:
            out.append(f"Imagen Sentinel-2 más reciente sin nubes: {fdate(M['IMG']['dataDate'])}.")
        return out or ["Sin productos entregados."]

    def key_figures(self) -> list[tuple[str, str, str]]:
        M, out = self.M, []
        if "DEM" in M:
            out.append(("Superficie", f"{num(M['DEM']['data']['areaKm2'], 1)} km²", "analizada"))
        if "INUND" in M:
            f = M["INUND"]["data"]
            out.append(("Inundaciones", num(len(f["events"])), f"en {num(f['radarPasses'])} pasadas"))
        if "ALUV" in M:
            out.append(("Cicatrices", f"{num(M['ALUV']['data']['totalHa'], 1)} ha", "aluvión o remoción"))
        if "INCEN" in M:
            out.append(("Áreas quemadas", f"{num(M['INCEN']['data']['totalHa'], 1)} ha", "entre temporadas secas"))
        if "CLIMA_HIST" in M:
            h = M["CLIMA_HIST"]["data"]
            out += [("Lluvia normal", f"{num(h['normalAnnualMm'])} mm", f"{h['normalLabel']}, al año"),
                    ("Máxima diaria", f"{num(h['maxDaily']['mm'])} mm", f"retorno de {years_text(h['maxDaily']['returnYears'])}")]
        return out[:6]

    def terrain(self) -> None:
        if not self.has("DEM", "COB"):
            return
        S, M = self.S, self.M
        self.section("Terreno", 15 * cm)
        dem = M.get("DEM")
        if dem:
            t = dem["data"]
            self.story += [figures([
                ("Elevación", f"{num(t['elevationM']['min'])} a {num(t['elevationM']['max'])} m", f"mediana {num(t['elevationM']['median'])} m"),
                ("Pendiente mediana", f"{num(t['slopeMedianDeg'], 1)}°", f"{num(t['steepKm2'], 1)} km² sobre 25°"),
                ("Superficie", f"{num(t['areaKm2'], 1)} km²", "dentro del polígono"),
            ]), Spacer(1, 0.2 * cm),
                self.map_figure([self.capa(self.layer("DEM", "elevacion"), photo=True)], "Elevación (viridis sobre el rango del área).", "DEM",
                                ramp=(VIRIDIS, f"{num(t['elevationM']['min'])} m", f"{num(t['elevationM']['max'])} m"))]
        # The tables go under the elevation, which fills its page with them; the slope and cover maps follow, two to a page.
        tables = []
        area = dem["data"]["areaKm2"] if dem else sum(c["km2"] for c in M["COB"]["data"]["classes"])
        if dem:
            rows = [["Pendiente", "km²", "% del área"]] + [[c["label"], num(c["km2"], 2), num(100 * c["km2"] / area)] for c in t["slopeClasses"]]
            tables.append(table(rows, [3 * cm, 2.2 * cm, 2.6 * cm], numeric=(1, 2)))
        if "COB" in M:
            rows = [["Cobertura", "km²", "% del área"]] + [[COBERTURA_NOMBRES.get(c["code"], str(c["code"])), num(c["km2"], 2), num(100 * c["km2"] / area)]
                                                            for c in sorted(M["COB"]["data"]["classes"], key=lambda c: -c["km2"]) if c["km2"] > 0]
            tables.append(table(rows, [3.4 * cm, 2.2 * cm, 2.6 * cm], numeric=(1, 2)))
        self.story += [KeepTogether([Paragraph("Pendiente y cobertura" if len(tables) == 2 else "Pendiente" if dem else "Cobertura", S["h2"]),
                                     side_by_side(*tables) if len(tables) == 2 else tables[0]])]
        slope = self.layer("DEM", "pendiente")
        if slope:
            keys = [(PENDIENTE[i], label) for i, label in enumerate(PENDIENTE_ETIQUETAS)
                    if any(c["label"] == label and c["km2"] > 0 for c in t["slopeClasses"])]
            self.story += [Spacer(1, 0.3 * cm), self.map_figure([self.capa(slope)], "Pendiente del terreno en cinco clases, de 0–5° (plano) a más de 35° (muy escarpado).", "DEM", keys=keys)]
        if "COB" in M:
            present = [c["code"] for c in sorted(M["COB"]["data"]["classes"], key=lambda c: -c["km2"])
                       if c["km2"] >= 0.01 and c["code"] in COBERTURA_NOMBRES]
            self.story += [Spacer(1, 0.3 * cm), self.map_figure([self.capa(self.layer("COB", "cobertura"))], "Cobertura de suelo ESA WorldCover.", "COB",
                                                                keys=[(COBERTURA[c], COBERTURA_NOMBRES[c]) for c in present])]

    def imagery(self) -> None:
        if not self.has("IMG", "NDVI"):
            return
        S, M = self.S, self.M
        self.section("Imagen satelital y NDVI", 12 * cm)
        if "IMG" in M:
            self.story.append(self.map_figure(self.background(), "Color real de la escena Sentinel-2 más reciente sin nubes.", "IMG"))
        if "NDVI" in M:
            self.story.append(self.map_figure([self.capa(self.layer("NDVI", "ndvi"), photo=True)],
                                              "NDVI de la misma escena; queda transparente bajo nubes y agua.", "NDVI", ramp=(BRBG, "−1", "1")))
        change = (M.get("NDVI", {}).get("data") or {})
        if change.get("kind") == "comparacion_ndvi":
            before = [x for x in (self.layer("IMG", None, True), self.layer("NDVI", None, True)) if x]
            for i, x in enumerate(before):
                what = "Color real" if i == 0 and "IMG" in M else "NDVI"
                self.story.append(self.map_figure([self.capa(x, photo=True)], f"{what} de la escena anterior, del {fdate(change['before']['date'])}, "
                                                  "con la misma escala y leyenda.", ramp=(BRBG, "−1", "1") if what == "NDVI" else None))
            rows = [["", "Fecha", "NDVI medio"], ["Anterior", fdate(change["before"]["date"]), num(change["before"]["mean"], 2)],
                    ["Posterior", fdate(change["after"]["date"]), num(change["after"]["mean"], 2)]]
            self.story += [Paragraph("Comparación de períodos", S["h2"]), table(rows, [4 * cm, 4 * cm, 4 * cm], numeric=(2,)),
                           Paragraph(f"Sobre {num(change['areaKm2'], 1)} km² de tierra, {num(change['lossKm2'], 2)} km² bajaron su NDVI en más "
                                     f"de 0,1 y {num(change['gainKm2'], 2)} km² lo subieron.", S["p"])]

    def floods(self) -> None:
        if "INUND" not in self.M:
            return
        S, m = self.S, self.M["INUND"]
        f = m["data"]
        self.section("Inundaciones", 10 * cm)
        events = len(f["events"])
        self.story.append(Paragraph(
            f"{num(events)} {'inundación detectada' if events == 1 else 'inundaciones detectadas'} en {num(f['radarPasses'])} pasadas de "
            f"Sentinel-1 entre {fdate(self.d.date_from)} y {fdate(self.d.date_to)}: agua nueva en la llanura del río, con pendiente "
            "bajo 5° y menos de 15 m sobre el río.", S["p"]))
        if f["events"]:
            rows = [["Fecha", "Agua anómala", "Altura media sobre el río"]] + [
                [fdate(e["date"]), f"{num(e['km2'], 2)} km²", f"{num(e['heightAboveRiverM'], 1)} m"] for e in f["events"]]
            self.story.append(table(rows, [5 * cm, 5 * cm, 7 * cm], numeric=(1, 2)))
            layer = self.layer("INUND", "inundaciones")
            if layer:
                keys = [(INUNDACIONES[c], label) for c, label in ((1, "1 evento"), (2, "2"), (3, "3 o más")) if c in (layer.get("classes") or [1])]
                self.story += [Spacer(1, 0.3 * cm), self.map_figure(self.background() + [self.capa(layer, 5)],
                                                                    "Inundaciones por punto sobre Sentinel-2; las manchas se engruesan para que se "
                                                                    "vean impresas.", "INUND", keys=keys)]
        hydrography = self.hydrography("INUND")
        if hydrography:
            self.story += [Spacer(1, 0.3 * cm), hydrography]
        scan = self.csv_rows("INUND", "escaneo_radar.csv")
        if scan:
            values = [float(r["agua_anomala_llanura_km2"]) for r in scan]
            fills = [SANDY if r["sospecha_nieve"] == "si" else ACCENT for r in scan]
            labels = [r["fecha"][:4] if i == 0 or r["fecha"][:4] != scan[i - 1]["fecha"][:4] else "" for i, r in enumerate(scan)]
            none = " Ninguna pasada mostró agua anómala en la llanura." if max(values) == 0 else ""
            self.story += [KeepTogether([Paragraph("Agua anómala en la llanura, pasada por pasada", S["h2"]),
                                         bar_chart(values, labels, fills, "km²", height=6 * cm),
                                         Leyenda([("#1f7d72", "Pasada de radar"), ("#f4a261", "Con sospecha de nieve o suelo saturado")]),
                                         self.figure("Escaneo de todas las pasadas a 100 m; un evento necesita al menos 0,1 km² sin sospecha de "
                                                     f"nieve.{none}")])]
            by_month = defaultdict(list)
            for r in scan:
                by_month[int(r["fecha"][5:7])].append(r)
            rows = [["Mes", "Pasadas", "Agua anómala media", "Con sospecha de nieve"]] + [
                [MESES[k - 1], num(len(v)), f"{num(sum(float(r['agua_anomala_llanura_km2']) for r in v) / len(v), 3)} km²",
                 f"{num(100 * sum(r['sospecha_nieve'] == 'si' for r in v) / len(v))} %"] for k, v in sorted(by_month.items())]
            self.story += [KeepTogether([Paragraph("Historial por mes", S["h2"]), table(rows, [3 * cm, 3 * cm, 5 * cm, 6 * cm], numeric=(1, 2, 3))])]

    def seasons(self) -> None:
        if not self.has("ALUV", "INCEN"):
            return
        S, M = self.S, self.M
        self.section("Aluviones, remociones e incendios", 10 * cm)
        self.story.append(Paragraph("Cambio entre temporadas secas (enero a marzo) consecutivas, con Sentinel-2: el evento ocurrió entre "
                                    "las dos temporadas.", S["p"]))
        aluv, incen = (M.get(c, {}).get("data") for c in ("ALUV", "INCEN"))
        base = (aluv or incen)["seasons"]
        rows = [["Temporadas secas"] + (["Cicatrices", "Manchas"] if aluv else []) + (["Área quemada"] if incen else [])]
        for i, s in enumerate(base):
            rows.append([f"{s['from']}–{s['to']}"] + ([f"{num(aluv['seasons'][i]['ha'], 1)} ha", num(aluv["seasons"][i].get("patches", 0))] if aluv else [])
                        + ([f"{num(incen['seasons'][i]['ha'], 1)} ha"] if incen else []))
        rows.append(["Total (unión)"] + ([f"{num(aluv['totalHa'], 1)} ha", ""] if aluv else []) + ([f"{num(incen['totalHa'], 1)} ha"] if incen else []))
        widths = [5 * cm] + ([4 * cm, 3 * cm] if aluv else []) + ([5 * cm] if incen else [])
        self.story.append(table(rows, widths, numeric=tuple(range(1, len(widths)))))
        layers = [self.capa(x, 3) for x in (self.layer("ALUV", "cicatrices"), self.layer("INCEN", "quemas")) if x]
        if layers:
            keys = (([(CICATRICES, "Cicatriz de aluvión o remoción")] if self.layer("ALUV", "cicatrices") else [])
                    + ([(QUEMAS, "Área quemada")] if self.layer("INCEN", "quemas") else []))
            self.story += [Spacer(1, 0.3 * cm), self.map_figure(self.background() + layers, "Cicatrices y áreas quemadas de todas las temporadas "
                                                                "sobre Sentinel-2; las manchas se engruesan para que se vean impresas.", keys=keys)]
        # Once in the report: here only when the floods did not bring it.
        hydrography = None if self.layer("INUND", "hidrografia") else self.hydrography("ALUV") if "ALUV" in M else None
        if hydrography:
            self.story += [Spacer(1, 0.3 * cm), hydrography]
        burns = (incen or {}).get("burns") or []
        if burns:
            rows = [["Temporadas", "Área quemada", "% del área", "Cobertura más afectada", "Elevación mediana", "Pendiente mediana"]] + [
                [f"{b['from']}–{b['to']}", f"{num(b['ha'], 1)} ha", f"{num(b['areaPct'], 3)} %",
                 f"{COBERTURA_NOMBRES.get(b['cover']['code'], b['cover']['code'])} ({num(b['cover']['pct'])} %)",
                 f"{num(b['elevationMedianM'])} m", f"{num(b['slopeMedianDeg'], 1)}°"] for b in burns]
            self.story += [KeepTogether([Paragraph("Incendios detectados por satélite", S["h2"]),
                                         table(rows, [2.6 * cm, 2.5 * cm, 2.1 * cm, 4 * cm, 3 * cm, 2.8 * cm], numeric=(1, 2, 4, 5))])]
        composites = (aluv or incen).get("composites") or []
        if composites:
            rows = [["Temporada", "Escenas", "Desde", "Hasta", "% del área con dato"]] + [
                [str(c["year"]), num(c["scenes"]), fdate(c["from"]), fdate(c["to"]), num(c["dataPct"], 1)] for c in composites]
            self.story += [KeepTogether([Paragraph("Escenas Sentinel-2 por temporada", S["h2"]),
                                         table(rows, [3 * cm, 2.5 * cm, 3.5 * cm, 3.5 * cm, 4.5 * cm], numeric=(1, 4))])]

    def period_climate(self) -> None:
        if not self.has("TEMP", "PRECIP"):
            return
        M = self.M

        def labels(months: list[dict]) -> list[str]:
            # A year or more: the year in January; a shorter period: every month.
            if len(months) > 14:
                return [m["month"][:4] if m["month"].endswith("-01") else "" for m in months]
            return [MESES[int(m["month"][5:7]) - 1] for m in months]

        self.section("Clima del período", 9 * cm)
        if "PRECIP" in M:
            months = M["PRECIP"]["data"]["months"]
            self.story.append(KeepTogether([
                Paragraph(f"Precipitación mensual: {num(sum(m['value'] for m in months))} mm en {len(months)} meses", self.S["h2"]),
                bar_chart([m["value"] for m in months], labels(months), [ACCENT] * len(months), "mm", height=6 * cm),
                self.source("PRECIP", "small"), self.figure("Precipitación mensual del período en el punto central del área (reanálisis).")]))
        if "TEMP" in M:
            months = M["TEMP"]["data"]["months"]
            self.story.append(KeepTogether([
                Paragraph("Temperatura media mensual", self.S["h2"]), line_chart([m["value"] for m in months], labels(months), "°C", height=5.5 * cm),
                self.source("TEMP", "small"), self.figure("Temperatura media mensual del período en el punto central del área (reanálisis).")]))

    def climate_history(self) -> None:
        if "CLIMA_HIST" not in self.M:
            return
        S, m = self.S, self.M["CLIMA_HIST"]
        h = m["data"]
        self.section("Precipitaciones", 12 * cm)
        self.story.append(figures([
            ("Lluvia normal", f"{num(h['normalAnnualMm'])} mm", h["normalLabel"]),
            ("Tendencia", f"{num(h['annualTrendMmPerDecade'], 1)} mm", f"por década (Mann-Kendall p = {num(h['trendPValue'], 2)})"),
            ("Máxima diaria", f"{num(h['maxDaily']['mm'], 1)} mm", f"el {fdate(h['maxDaily']['date'])}, retorno de {years_text(h['maxDaily']['returnYears'])}"),
            ("Mediana anual", f"{num(h['medianAnnualMm'])} mm", f"{h['record']['completeYears']} años completos"),
            ("Año más lluvioso", f"{h['wettestYear']['year']}", f"{num(h['wettestYear']['mm'])} mm"),
            ("Año más seco", f"{h['driestYear']['year']}", f"{num(h['driestYear']['mm'])} mm"),
        ]))
        years = h["years"]
        self.story += [Spacer(1, 0.2 * cm),
                       bar_chart([y["totalMm"] for y in years], [str(y["year"]) if y["year"] % 5 == 0 else "" for y in years],
                                 [ACCENT if y["totalMm"] >= h["normalAnnualMm"] else SANDY for y in years], "mm al año", height=7 * cm),
                       Leyenda([("#1f7d72", "Sobre la normal"), ("#f4a261", "Bajo la normal")]),
                       self.figure(f"Precipitación anual {years[0]['year']}–{years[-1]['year']} ({m['source']}, punto central del área; "
                                   f"registro {fdate(h['record']['from'])} a {fdate(h['record']['to'])}).")]
        months = h["months"]
        self.story += [CondPageBreak(8 * cm), Paragraph("Climatología mensual", S["h2"]),
                       side_by_side(bar_chart([x["meanMm"] for x in months], list(MESES), [ACCENT] * 12, "mm al mes", width=MEDIO, height=5 * cm),
                                    table([["Mes", "Media", "Mediana", "P10", "P90"]] + [[MESES[x["month"] - 1], num(x["meanMm"], 1), num(x["medianMm"], 1), num(x["p10Mm"], 1), num(x["p90Mm"], 1)] for x in months],
                                          [1.5 * cm, 1.6 * cm, 1.7 * cm, 1.6 * cm, 1.6 * cm], numeric=(1, 2, 3, 4)))]
        ret = [["Período de retorno", "En un día", "En 3 días"]] + [[f"{r['years']} años", f"{num(r['mm'], 1)} mm", f"{num(r['mm3Day'], 1)} mm"] for r in h["returnPeriods"]]
        big = [["Fecha", "Lluvia diaria", "En 3 días", "Retorno"]] + [[fdate(x["date"]), f"{num(x['mm'], 1)} mm", f"{num(x['mm3Day'], 1)} mm", years_text(x["returnYears"])]
                                                                      for x in h["largest"][:10]]
        self.story += [CondPageBreak(7 * cm), side_by_side(stack(Paragraph("Períodos de retorno (Gumbel)", S["h2"]), table(ret, [2.8 * cm, 2.2 * cm, 2.2 * cm], numeric=(1, 2))),
                                                           stack(Paragraph("Mayores lluvias diarias", S["h2"]), table(big, [2.3 * cm, 2.2 * cm, 2 * cm, 3.1 * cm], numeric=(1, 2, 3))),
                                                           (7.4 * cm, 9.6 * cm)),
                       Paragraph("Los períodos de retorno sobre 30 años son extrapolaciones del ajuste a los máximos anuales.", S["caption"])]
        recent = years[-25:]
        rows = [["Año", "Total", "Anomalía", "Días con lluvia", "Máx. diaria", "Fecha", "Máx. 3 días"]] + [
            [str(y["year"]), f"{num(y['totalMm'])} mm", f"{num(y['anomalyPct'], 1)} %", num(y["rainDays"]), f"{num(y['maxDailyMm'], 1)} mm",
             fdate(y["maxDailyDate"]), f"{num(y['max3DayMm'], 1)} mm"] for y in recent]
        self.story += [CondPageBreak(10 * cm), Paragraph("Totales anuales", S["h2"]),
                       table(rows, [1.6 * cm, 2.4 * cm, 2.2 * cm, 2.6 * cm, 2.4 * cm, 2.6 * cm, 2.4 * cm], numeric=(1, 2, 3, 4, 6)),
                       Paragraph(f"Se muestran los {len(recent)} años más recientes; la serie completa está en precipitacion_anual.csv.", S["caption"])]
        if "meanTempC" in h:
            self.story += [CondPageBreak(5 * cm), Paragraph("Temperatura", S["h2"]), figures([
                ("Temperatura media", f"{num(h['meanTempC'], 1)} °C", h["normalLabel"]),
                ("Tendencia", f"{num(h['tempTrendCPerDecade'], 2)} °C", f"por década (Mann-Kendall p = {num(h['tempTrendPValue'], 2)})"),
                ("Máxima del registro", f"{num(h['maxTemp']['c'], 1)} °C", f"el {fdate(h['maxTemp']['date'])}"),
                ("Heladas", num(h["frostDaysPerYear"], 1), "días al año (mínima ≤ 0 °C)"),
                ("Días cálidos", num(h["hotDaysPerYear"], 1), "al año (máxima ≥ 30 °C)"),
            ])]

    def closing(self) -> None:
        S, codes = self.S, set(self.M)
        self.section("Limitaciones", 8 * cm)
        items = [text for key, text in LIMITACIONES.items() if key in codes or (key == "ALUV" and "INCEN" in codes)
                 or (key == "TEMP" and "CLIMA_HIST" in codes)]
        self.story += [Paragraph(f"• {text}", S["bullet"]) for text in items + [LIMITACION_GENERAL]]
        refs = [text for products, text in REFERENCIAS if products & codes]
        if refs:
            self.story += [Paragraph("Referencias", S["h2"])] + [Paragraph(f"[{i}] {text}", S["bullet"]) for i, text in enumerate(refs, 1)]
        rows = [["Producto", "Archivo"]] + [[NOMBRES[code], f["name"]] for code in ORDEN if code in self.M for f in self.M[code].get("files") or []]
        if len(rows) > 1:
            self.story += [CondPageBreak(5 * cm), Paragraph("Archivos de la consulta", S["h2"]),
                           Paragraph("Se descargan desde la consulta en GeoClick!: GeoTIFF en la proyección UTM del área y tablas CSV.", S["small"]),
                           Spacer(1, 0.15 * cm), table(rows, [6 * cm, 11 * cm])]

    def build(self) -> bytes:
        self.cover()
        self.terrain()
        self.imagery()
        self.floods()
        self.seasons()
        self.period_climate()
        self.climate_history()
        self.closing()
        out = io.BytesIO()
        doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.9 * cm, bottomMargin=2 * cm,
                                title=f"{TITULO} – consulta {self.d.short_id}", author="GeoClick!", subject=TITULO, creator="GeoClick!")
        doc.build(self.story, onFirstPage=self.decorate, onLaterPages=self.decorate)
        return out.getvalue()

    def decorate(self, c, doc) -> None:
        w, h = A4
        c.saveState()
        c.setStrokeColor(LINE)
        c.setLineWidth(0.6)
        c.line(2 * cm, 1.5 * cm, w - 2 * cm, 1.5 * cm)
        c.setFont("Plex", 7.5)
        c.setFillColor(FAINT)
        c.drawString(2 * cm, 1.1 * cm, f"GeoClick! · Consulta {self.d.short_id} · {num(self.d.area_km2, 1)} km² · "
                                       f"{fdate(self.d.date_from)} a {fdate(self.d.date_to)}")
        c.drawRightString(w - 2 * cm, 1.1 * cm, f"Página {doc.page}")
        brand_symbol(c, w - 1.75 * cm, 0.55 * cm, 1.3 * cm, alpha=0.35)
        if doc.page > 1:
            c.setFont("Plex-SemiBold", 9)
            c.setFillColor(INK)
            c.drawString(2 * cm, h - 1.3 * cm, "Geo")
            c.setFillColor(CLICK)
            c.drawString(2 * cm + pdfmetrics.stringWidth("Geo", "Plex-SemiBold", 9), h - 1.3 * cm, "Click!")
            c.setFont("Plex", 7.5)
            c.setFillColor(FAINT)
            c.drawRightString(w - 2 * cm, h - 1.3 * cm, TITULO)
        c.restoreState()


def brand_symbol(c, x: float, y: float, size: float, alpha: float = 1.0) -> None:
    """The GeoClick! symbol (web/src/components/layout/BrandMark.tsx): a cursor clicking on contour lines, drawn in
    its SVG units (viewBox 1.5 13.5 82 82, y down) so it stays vector; as the pages' watermark, faded. The fading
    mixes each colour with white instead of using transparency, which some viewers and printers ignore."""

    def faded(colour, amount: float):
        return colors.Color(*(1 - amount * (1 - v) for v in (colour.red, colour.green, colour.blue)))

    c.saveState()
    c.translate(x, y + size)
    c.scale(size / 82, -size / 82)
    c.translate(-1.5, -13.5)
    c.setLineWidth(5)
    c.setStrokeColor(faded(INK, alpha))
    c.ellipse(42 - 38, 44 - 28, 42 + 38, 44 + 28, stroke=1, fill=0)
    c.setStrokeColor(faded(INK, alpha * 0.7))
    c.ellipse(42 - 24, 44 - 17.5, 42 + 24, 44 + 17.5, stroke=1, fill=0)
    cursor = c.beginPath()
    for i, (px, py) in enumerate(((42, 44), (42, 88), (52.5, 77.5), (60, 93), (67.5, 89.5), (60, 74.5), (75, 74.5))):
        (cursor.moveTo if i == 0 else cursor.lineTo)(px, py)
    cursor.close()
    c.setLineWidth(4)
    c.setLineJoin(1)
    c.setStrokeColor(colors.white)
    c.setFillColor(faded(CLICK, alpha))
    c.drawPath(cursor, stroke=1, fill=1)
    c.restoreState()


def build_report(datos: DatosReporte, read: Callable[[str], bytes], generated: date | None = None) -> bytes:
    """The PDF of a finished query, from its products' manifests; `read` gets a Storage path's bytes."""
    return Reporte(datos, read, generated or date.today()).build()
