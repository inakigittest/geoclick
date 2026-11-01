"""TEMPORARY (step 5.0): times the historical analysis's reads where they will run, on Vercel. The
endpoint that calls this is removed once objective 5's parts are sized."""

import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import odc.stac

from .area import Area
from .stac import LECTURAS, shared_catalog, sign


def radar_and_season(lat: float, lon: float, radius_km: float, date_from: str, date_to: str, hilos: int) -> dict:
    out: dict = {}
    area = Area.square(lat, lon, radius_km)
    catalog = shared_catalog()

    started = time.monotonic()
    items = list(catalog.search(collections=["sentinel-1-rtc"], bbox=area.bbox, datetime=f"{date_from}/{date_to}").items())
    out["busqueda_s1_s"] = round(time.monotonic() - started, 2)
    orbit = Counter(item.properties.get("sat:relative_orbit") for item in items).most_common(1)[0][0]
    by_date: dict = {}
    for item in items:
        if item.properties.get("sat:relative_orbit") == orbit:
            by_date.setdefault(item.datetime.date(), []).append(item)
    out["fechas_radar"] = len(by_date)

    grid100 = area.grid(100)

    def vv(day):
        data = odc.stac.load(by_date[day], patch_url=sign, bands=["vv"], geobox=grid100, groupby="solar_day")
        return float(np.nanmean(data["vv"].values))

    started = time.monotonic()
    with ThreadPoolExecutor(hilos) as pool:
        list(pool.map(vv, sorted(by_date)))
    out["escaneo_radar_s"] = round(time.monotonic() - started, 1)

    started = time.monotonic()
    s2 = list(catalog.search(collections=["sentinel-2-l2a"], bbox=area.bbox, datetime="2024-01-01/2024-03-31", query={"eo:cloud_cover": {"lt": 30}}).items())
    days: dict = {}
    for item in s2:
        days.setdefault(item.datetime.date(), []).append(item)
    chosen = sorted(days, key=lambda d: np.mean([i.properties["eo:cloud_cover"] for i in days[d]]))[:5]
    grid20 = area.grid(20)

    def scene(day):
        return odc.stac.load(days[day], patch_url=sign, bands=["B02", "B03", "B04", "B08", "B12", "SCL"], geobox=grid20, groupby="solar_day", pool=LECTURAS)

    with ThreadPoolExecutor(5) as pool:
        list(pool.map(scene, chosen))
    out["temporada_optica_s"] = round(time.monotonic() - started, 1)
    return out
