"""The worker of the fast queue (P2 steps 7 and 8): one task at a time, until the queue is empty or
the time runs out.

Per task: the cache first (the same area, product and dates within 30 days); otherwise the
product is computed, its files go to Storage and the database records it. A provider error
leaves the message to come back after its visibility timeout, up to three attempts; then the
products are no_disponible and their credits go back. The last task of a query settles it.
"""

import hashlib
from concurrent.futures import ThreadPoolExecutor
import json
import time
import traceback
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Protocol

from .area import Area
from . import tokens
from .cronometro import fase, medir
from .clima import ALMACEN, CIRCUITO, PROVEEDOR_NASA, PROVEEDOR_OPEN_METEO, SIN_CLIMA, Circuito, climate_products
from .optico import FUENTE_S2, SIN_ESCENA, FuenteS2, optical_products
from .salidas import Capa, Producto
from .terreno import load_terrain, terrain_products

COLA_RAPIDA = "consultas_rapidas"
COLA_HISTORICA = "consultas_historicas"
# Historical tasks: one per invocation, hidden longer than a function may live (300 s), so no other
# invocation takes it while it runs.
VISIBILIDAD_HISTORICA_S = 330
HISTORICAS = ("radarHistory", "opticalSeasons", "climateHistory")
# Seconds a taken task stays hidden: more than a fast task takes, less than a function's 300 s.
VISIBILIDAD_S = 120
MAX_INTENTOS = 3
PLANETARY_COMPUTER = "Microsoft Planetary Computer"
SIN_PROVEEDOR = "El proveedor de datos no respondió; no se cobró."
SIN_RADAR = "Sin ríos en el área o sin pasadas de radar en esas fechas; no se cobró."
SIN_TEMPORADAS = "Sin dos temporadas secas con imágenes en esas fechas; no se cobró."
# The cache key changes if the way a product is computed changes.
VERSION_CACHE = 1

TIPOS = {".png": "image/png", ".tif": "image/tiff", ".csv": "text/csv", ".json": "application/json"}


@dataclass
class Tarea:
    msg_id: int
    intentos: int
    consulta_id: str
    tarea: str
    cola: str = COLA_RAPIDA


@dataclass
class Consulta:
    id: str
    area: Area
    date_from: date
    date_to: date
    compare: tuple[date, date] | None
    settled: bool


class Backend(Protocol):
    def take(self, cola: str, seconds: int, tarea: str | None = None) -> Tarea | None: ...
    def archive(self, cola: str, msg_id: int) -> None: ...
    def query(self, consulta_id: str) -> Consulta | None: ...
    def cached(self, clave: str) -> str | None: ...
    def upload(self, path: str, data: bytes, content_type: str) -> None: ...
    def complete(self, consulta_id: str, tarea: str, productos: list[dict]) -> dict | None: ...
    def provider_blocked(self, name: str) -> bool: ...
    def record_provider(self, name: str, ok: bool) -> None: ...
    # The STAC provider chosen as the backup of a task's products: nombre, url_base, coleccion, bandas (step 9.3).
    def backup_source(self, tarea: str) -> dict | None: ...
    def tokens(self) -> list[dict]: ...
    def save_token(self, url: str, token: str, expiry: str) -> None: ...
    def climate_cell(self, lat: float, lon: float) -> dict | None: ...
    def save_climate_cell(self, lat: float, lon: float, cell: dict) -> None: ...


# Task -> its products, the provider it reads, and how it is computed (None: nothing to deliver).
Compute = Callable[[Consulta], list[Producto] | None]
TAREAS: dict[str, tuple[tuple[str, ...], str, str]] = {
    "terrain": (("DEM", "COB"), PLANETARY_COMPUTER, SIN_ESCENA),
    "opticalRecent": (("IMG", "NDVI"), PLANETARY_COMPUTER, SIN_ESCENA),
    "climateSeries": (("TEMP", "PRECIP"), PROVEEDOR_OPEN_METEO, SIN_CLIMA),
    "radarHistory": (("INUND",), PLANETARY_COMPUTER, SIN_RADAR),
    "opticalSeasons": (("ALUV", "INCEN"), PLANETARY_COMPUTER, SIN_TEMPORADAS),
    "climateHistory": (("CLIMA_HIST",), PROVEEDOR_OPEN_METEO, SIN_CLIMA),
}


# The historical tasks are imported when used: the hydrology brings scipy, which the fast queue's cold
# start does not need.
def floods(q: Consulta) -> list[Producto] | None:
    from .inundaciones import flood_products

    return flood_products(q.area, q.date_from, q.date_to)


def seasons(q: Consulta) -> list[Producto] | None:
    from .temporadas import season_products

    return season_products(q.area, q.date_from, q.date_to)


def climate_history(q: Consulta) -> list[Producto] | None:
    from .clima_historico import history_products

    return history_products(q.area, q.date_to)


CALCULOS: dict[str, Compute] = {
    "terrain": lambda q: terrain_products(load_terrain(q.area)),
    "opticalRecent": lambda q: optical_products(q.area, q.date_from, q.date_to, q.compare),
    "climateSeries": lambda q: climate_products(q.area, q.date_from, q.date_to),
    "radarHistory": floods,
    "opticalSeasons": seasons,
    "climateHistory": climate_history,
}


def cache_key(product: str, consulta: Consulta) -> str:
    """resultado.clave_cache: area + product + the dates the product depends on."""
    task = next(name for name, (products, _, _) in TAREAS.items() if product in products)
    key: dict[str, Any] = {
        "v": VERSION_CACHE,
        "producto": product,
        "area": [[round(x, 6), round(y, 6)] for x, y in consulta.area.polygon.exterior.coords],
    }
    # Terrain does not change with the dates; the images also depend on the comparison window.
    if task != "terrain":
        key["fechas"] = [consulta.date_from.isoformat(), consulta.date_to.isoformat()]
    if task == "opticalRecent" and consulta.compare:
        key["comparar"] = [consulta.compare[0].isoformat(), consulta.compare[1].isoformat()]
    return hashlib.sha256(json.dumps(key, sort_keys=True).encode()).hexdigest()


def provider_of(producto: Producto, default: str) -> str:
    return "NASA POWER" if producto.source.startswith("NASA POWER") else default


def layer_entry(layer: Capa, path: str) -> dict:
    entry = {"id": layer.id, "name": layer.name, "legend": layer.legend, "bounds": layer.bounds, "path": path}
    if layer.range is not None:
        entry["range"] = layer.range
    if layer.classes is not None:
        entry["classes"] = layer.classes
    return entry


def store(backend: Backend, clave: str, producto: Producto) -> tuple[str, list[tuple[str, bytes, str]]]:
    """The product's PNG layers, files and JSON (what the API reads in 4.6), as (path, data, type) to
    upload; returns the JSON's path too. Nothing is sent here: see upload_all."""
    uploads: list[tuple[str, bytes, str]] = []

    def put(name: str, data: bytes) -> str:
        path = f"{clave}/{name}"
        uploads.append((path, data, TIPOS[name[name.rfind(".") :]]))
        return path

    layers = [layer_entry(layer, put(f"{layer.id}.png", layer.png)) for layer in producto.layers]
    comparison = None
    if producto.comparison:
        comparison = {
            "dataDate": producto.comparison["dataDate"],
            "layers": [layer_entry(layer, put(f"{layer.id}.png", layer.png)) for layer in producto.comparison["layers"]],
        }
    files = [{"name": name, "path": put(name, data)} for name, data in producto.files.items()]
    manifest = {
        "product": producto.product,
        "task": producto.task,
        "source": producto.source,
        "resolutionM": producto.resolution_m,
        "dataDate": producto.data_date,
        "data": producto.data,
        "message": producto.message,
        "layers": layers,
        "comparison": comparison,
        "files": files,
    }
    return put("producto.json", json.dumps(manifest, ensure_ascii=False).encode("utf-8")), uploads


def upload_all(backend: Backend, uploads: list[tuple[str, bytes, str]]) -> None:
    """All files of a task at once (K1: one by one they took 1 to 3 s). Any failure raises, so the
    task is not recorded and comes back after its timeout."""
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(lambda upload: backend.upload(*upload), uploads))


def unavailable(products: tuple[str, ...], message: str) -> list[dict]:
    return [{"producto": code, "estado": "no_disponible", "mensaje": message} for code in products]


# Tasks a STAC catalog can back up: the recent image and NDVI (step 9.3).
RESPALDO_STAC = ("opticalRecent",)


def stac_backup(backend: Backend, tarea: str) -> FuenteS2 | None:
    """The STAC catalog chosen in Catálogo as the backup of this task's products, unless its own circuit is open."""
    if tarea not in RESPALDO_STAC:
        return None
    config = backend.backup_source(tarea)
    if not config or backend.provider_blocked(config["nombre"]):
        return None
    return FuenteS2(config["nombre"], config["url_base"], config["coleccion"], dict(config["bandas"]))


def compute(calculos: dict[str, Compute], tarea: str, consulta: Consulta, fuente: FuenteS2 | None) -> list[Producto] | None:
    """The task's products, read from `fuente` when it is a backup."""
    if fuente is None:
        return calculos[tarea](consulta)
    token = FUENTE_S2.set(fuente)
    try:
        return calculos[tarea](consulta)
    finally:
        FUENTE_S2.reset(token)


def run_task(backend: Backend, task: Tarea, calculos: dict[str, Compute] = CALCULOS) -> str:
    """Processes one task; returns what happened, for the logs and the tests."""
    if task.tarea not in TAREAS:
        backend.archive(task.cola, task.msg_id)
        return "tarea_desconocida"
    products, provider, empty_message = TAREAS[task.tarea]
    consulta = backend.query(task.consulta_id)
    if consulta is None or consulta.settled:
        backend.archive(task.cola, task.msg_id)
        return "descartada"
    if task.intentos > MAX_INTENTOS:
        # Taken again and again without an answer (the function died each time): give up and refund.
        backend.complete(consulta.id, task.tarea, unavailable(products, SIN_PROVEEDOR))
        backend.archive(task.cola, task.msg_id)
        return "no_disponible"

    keys = {code: cache_key(code, consulta) for code in products}
    cached = {code: backend.cached(key) for code, key in keys.items()}
    if all(cached.values()):
        backend.complete(consulta.id, task.tarea, [{"producto": code, "estado": "desde_cache", "resultado_id": cached[code]} for code in products])
        backend.archive(task.cola, task.msg_id)
        return "cache"

    # Tabla 33: with Planetary Computer's circuit open, the image goes straight to its STAC backup (step 9.3), if
    # Catálogo has one; otherwise it is not delivered and not charged.
    fuente: FuenteS2 | None = None
    if provider == PLANETARY_COMPUTER and backend.provider_blocked(provider):
        fuente = stac_backup(backend, task.tarea)
        if fuente is None:
            backend.complete(consulta.id, task.tarea, unavailable(products, SIN_PROVEEDOR))
            backend.archive(task.cola, task.msg_id)
            return "no_disponible"

    # The climate has a backup (CP-08): with Open-Meteo's circuit open, NASA POWER answers straight away, and what
    # each provider answered moves its circuit.
    breaker = None
    if provider == PROVEEDOR_OPEN_METEO:
        breaker = Circuito(frozenset(name for name in (provider, PROVEEDOR_NASA) if backend.provider_blocked(name)))
    circuit = CIRCUITO.set(breaker)
    try:
        while True:
            try:
                delivered = compute(calculos, task.tarea, consulta, fuente)
                break
            except Exception:
                traceback.print_exc()
                if fuente is not None or provider == PLANETARY_COMPUTER:
                    backend.record_provider(fuente.nombre if fuente else provider, False)
                # Planetary Computer failed: its backup answers in this same invocation, if there is one.
                fuente = stac_backup(backend, task.tarea) if fuente is None and provider == PLANETARY_COMPUTER else None
                if fuente is not None:
                    continue
                if task.intentos < MAX_INTENTOS:
                    # Not archived: it comes back after VISIBILIDAD_S with one more attempt.
                    return "reintento"
                backend.complete(consulta.id, task.tarea, unavailable(products, SIN_PROVEEDOR))
                backend.archive(task.cola, task.msg_id)
                return "no_disponible"
    finally:
        CIRCUITO.reset(circuit)
        for name, ok in (breaker.respuestas if breaker else {}).items():
            backend.record_provider(name, ok)

    used = fuente.nombre if fuente else provider
    if fuente is not None or provider == PLANETARY_COMPUTER:
        backend.record_provider(used, True)
    if delivered is None:
        backend.complete(consulta.id, task.tarea, unavailable(products, empty_message))
        backend.archive(task.cola, task.msg_id)
        return "no_disponible"

    records = []
    stored = {producto.product: store(backend, keys[producto.product], producto) for producto in delivered}
    with fase("subida"):
        upload_all(backend, [upload for _, uploads in stored.values() for upload in uploads])
    for producto in delivered:
        key = keys[producto.product]
        records.append({
            "producto": producto.product,
            "estado": "listo",
            "resultado": {"clave": key, "ruta": stored[producto.product][0], "fecha_dato": producto.data_date, "proveedor": provider_of(producto, used)},
            "mensaje": producto.message,
        })
    with fase("base"):
        backend.complete(consulta.id, task.tarea, records)
        backend.archive(task.cola, task.msg_id)
    return "listo"


@dataclass
class Resumen:
    tareas: list[dict] = field(default_factory=list)


def run_measured(backend: Backend, task: Tarea, clock: Callable[[], float]) -> dict:
    """One task with its phases and the shared tokens around it; a failure is logged and the task
    comes back after its visibility timeout."""
    t0 = clock()
    with medir() as fases:
        with fase("tokens"):
            before = tokens.load(backend)
        # The climate history keeps each model cell's record in the database (step 5.5).
        store = ALMACEN.set(backend)
        try:
            outcome = run_task(backend, task)
        except Exception:
            # Storage or the database failed: logged, and the task comes back after its timeout.
            traceback.print_exc()
            outcome = "error"
        finally:
            ALMACEN.reset(store)
        tokens.save_new(backend, before)
    return {
        "consulta": task.consulta_id, "tarea": task.tarea, "resultado": outcome, "segundos": round(clock() - t0, 1),
        # Where the time went (step 4.7); Supabase keeps it in net._http_response.
        "fases": fases,
    }


def drain(backend: Backend, budget_s: float, clock: Callable[[], float] = time.monotonic) -> Resumen:
    """Takes fast tasks one by one until the queue is empty or `budget_s` has gone by."""
    started = clock()
    summary = Resumen()
    while clock() - started < budget_s:
        task = backend.take(COLA_RAPIDA, VISIBILIDAD_S)
        if task is None:
            break
        summary.tareas.append(run_measured(backend, task, clock))
    return summary


def historical_tasks() -> list[str]:
    """The historical tasks this worker can compute; the others stay in the queue untouched."""
    return [tarea for tarea in HISTORICAS if tarea in CALCULOS and tarea in TAREAS]


def drain_historical(backend: Backend, clock: Callable[[], float] = time.monotonic) -> Resumen:
    """One historical task, the first one waiting among those this worker computes: each may take
    minutes, so one invocation runs one (objective 5)."""
    summary = Resumen()
    for tarea in historical_tasks():
        task = backend.take(COLA_HISTORICA, VISIBILIDAD_HISTORICA_S, tarea)
        if task is not None:
            summary.tareas.append(run_measured(backend, task, clock))
            break
    return summary
