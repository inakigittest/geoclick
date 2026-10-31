"""The area of a query: the drawn polygon, its UTM zone and the 20 m working grid (§6.1).

Data are searched with the polygon's bounding box and clipped with the polygon itself.
"""

from dataclasses import dataclass
from functools import cached_property
from math import cos, radians

import numpy as np
from odc.geo.geobox import GeoBox
from odc.geo.geom import BoundingBox
from pyproj import Transformer
from rasterio.features import rasterize
import shapely
from shapely.geometry import Polygon, box, mapping, shape

from .parametros import RESOLUCION


def utm_crs(bbox: tuple[float, float, float, float]) -> str:
    """The UTM zone of the bbox's centre, as in the notebook (Chile spans zones 18S and 19S)."""
    lon = (bbox[0] + bbox[2]) / 2
    zone = int((lon + 180) // 6) + 1
    south = (bbox[1] + bbox[3]) / 2 < 0
    return f"EPSG:{(32700 if south else 32600) + zone}"


@dataclass(frozen=True)
class Area:
    """A polygon in longitude and latitude (GeoJSON, RFC 7946)."""

    polygon: Polygon

    @classmethod
    def from_geojson(cls, geometry: dict) -> "Area":
        polygon = shape(geometry)
        if not isinstance(polygon, Polygon) or not polygon.is_valid or polygon.is_empty:
            raise ValueError("El área debe ser un polígono válido.")
        return cls(polygon)

    @classmethod
    def square(cls, lat: float, lon: float, radius_km: float) -> "Area":
        """The notebook's area from LAT, LON and RADIO_KM (resolver_ubicacion), for the reference cases."""
        dlat = radius_km / 111.0
        dlon = radius_km / (111.0 * cos(radians(lat)))
        x0, y0, x1, y1 = (round(v, 5) for v in (lon - dlon, lat - dlat, lon + dlon, lat + dlat))
        return cls(box(x0, y0, x1, y1))

    @property
    def bbox(self) -> tuple[float, float, float, float]:
        return tuple(float(v) for v in self.polygon.bounds)  # type: ignore[return-value]

    @property
    def geojson(self) -> dict:
        return mapping(self.polygon)

    @cached_property
    def crs(self) -> str:
        return utm_crs(self.bbox)

    @cached_property
    def polygon_utm(self) -> Polygon:
        to_utm = Transformer.from_crs("EPSG:4326", self.crs, always_xy=True).transform
        return shapely.transform(self.polygon, lambda x, y: to_utm(x, y), interleaved=False)

    @property
    def km2(self) -> float:
        return self.polygon_utm.area / 1e6

    def grid(self, resolution: float = RESOLUCION) -> GeoBox:
        """The bbox in UTM at `resolution` metres (crear_grilla)."""
        bounds = BoundingBox(*self.bbox, crs="EPSG:4326").to_crs(self.crs)
        return GeoBox.from_bbox(bounds, resolution=resolution)

    def mask(self, grid: GeoBox) -> np.ndarray:
        """True on the grid cells whose centre lies inside the polygon (UTM work grid or EPSG:4326 layer)."""
        polygon = self.polygon if grid.crs.epsg == 4326 else self.polygon_utm
        return rasterize(
            [(polygon, 1)], out_shape=grid.shape, transform=grid.affine, fill=0, dtype="uint8"
        ).astype(bool)
