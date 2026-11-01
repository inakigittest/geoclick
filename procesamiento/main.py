"""GeoClick! worker (objective 4). On Vercel it is the `worker` service: /worker/* lands here.

Supabase calls POST /worker/rapida when a query is queued and every minute as a sweep (step 4.5),
with the shared secret in X-Worker-Secret. Each call drains the fast queue for up to 240 s of the
function's 300.

The geospatial stack (GDAL, odc-stac, xarray) is imported on the first task, not at start-up, so
/worker/health answers fast and says whether that import works in this environment.
"""

import importlib
import secrets
import traceback
from functools import lru_cache

import httpx
from fastapi import FastAPI, Header, HTTPException

from geoclick_proc.config import Settings, load_settings

PRESUPUESTO_S = 240

app = FastAPI(title="GeoClick! worker", docs_url=None, redoc_url=None, openapi_url=None)


@lru_cache
def get_settings() -> Settings:
    return load_settings()


def import_problem() -> str | None:
    """None when the processing package imports; otherwise its error, in one line."""
    try:
        importlib.import_module("geoclick_proc.supabase")
    except Exception as error:  # noqa: BLE001 - reported, not hidden
        traceback.print_exc()
        return f"{type(error).__name__}: {str(error)[:300]}"
    return None


@app.get("/worker/health")
def health() -> dict:
    settings = get_settings()
    problem = import_problem()
    return {
        "estado": "ok" if problem is None else "degradado",
        "configurado": settings.configured and bool(settings.worker_secret),
        "procesamiento": "ok" if problem is None else problem,
        "version": settings.version,
    }


def check_secret(settings: Settings, given: str | None) -> None:
    if not settings.configured or not settings.worker_secret:
        raise HTTPException(503, "El worker no está configurado.")
    if not given or not secrets.compare_digest(given, settings.worker_secret):
        raise HTTPException(401, "Secreto inválido.")


@app.post("/worker/rapida")
def fast_queue(x_worker_secret: str | None = Header(default=None)) -> dict:
    settings = get_settings()
    check_secret(settings, x_worker_secret)
    from geoclick_proc.supabase import Supabase, SupabaseBackend
    from geoclick_proc.worker import drain

    with httpx.Client() as client:
        summary = drain(SupabaseBackend(Supabase(settings, client)), PRESUPUESTO_S)
    return {"tareas": summary.tareas}


@app.post("/worker/tokens")
def renew_tokens(x_worker_secret: str | None = Header(default=None)) -> dict:
    """Planetary Computer tokens renewed ahead of expiry (pg_cron, every 10 minutes; step 4.7)."""
    settings = get_settings()
    check_secret(settings, x_worker_secret)
    from geoclick_proc import tokens
    from geoclick_proc.supabase import Supabase, SupabaseBackend

    with httpx.Client() as client:
        return {"tokens": tokens.refresh(SupabaseBackend(Supabase(settings, client)))}


@app.post("/worker/medicion")
def measure(body: dict, x_worker_secret: str | None = Header(default=None)) -> dict:
    """TEMPORARY (step 5.0): times radar and optical reads on Vercel; removed when 5.0 closes."""
    check_secret(get_settings(), x_worker_secret)
    from geoclick_proc import medicion, tokens
    from geoclick_proc.supabase import Supabase, SupabaseBackend

    with httpx.Client() as client:
        backend = SupabaseBackend(Supabase(get_settings(), client))
        before = tokens.load(backend)
        try:
            return medicion.radar_and_season(**body)
        finally:
            tokens.save_new(backend, before)
