"""GeoClick! worker (objective 4). On Vercel it is the `worker` service: /worker/* lands here.

Supabase calls POST /worker/rapida when a query is queued and every minute as a sweep (step 4.5),
with the shared secret in X-Worker-Secret. Each call drains the fast queue for up to 240 s of the
function's 300. Supabase hangs up after 3 s (step 5.6) and the call keeps running: what each call did, with
its phases, goes to the function's log.

The geospatial stack (GDAL, odc-stac, xarray) is imported on the first task, not at start-up, so
/worker/health answers fast and says whether that import works in this environment.
"""

import importlib
import json
import secrets
import traceback
from functools import lru_cache
from uuid import UUID

import httpx
from fastapi import Body, FastAPI, Header, HTTPException

from geoclick_proc.config import Settings, load_settings

PRESUPUESTO_S = 240

app = FastAPI(title="GeoClick! worker", docs_url=None, redoc_url=None, openapi_url=None)


def logged(answer: dict) -> dict:
    """The answer, also in the function's log: Supabase no longer waits for it (step 5.6)."""
    print(json.dumps(answer, ensure_ascii=False), flush=True)
    return answer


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
    return logged({"tareas": summary.tareas})


@app.post("/worker/historica")
def historical_queue(x_worker_secret: str | None = Header(default=None)) -> dict:
    """One historical task per call (objective 5): Supabase calls this when one is queued and every
    minute as a sweep, like /worker/rapida."""
    settings = get_settings()
    check_secret(settings, x_worker_secret)
    from geoclick_proc.supabase import Supabase, SupabaseBackend
    from geoclick_proc.worker import drain_historical

    with httpx.Client() as client:
        summary = drain_historical(SupabaseBackend(Supabase(settings, client)))
    return logged({"tareas": summary.tareas})


@app.post("/worker/tokens")
def renew_tokens(x_worker_secret: str | None = Header(default=None)) -> dict:
    """Planetary Computer tokens renewed ahead of expiry (pg_cron, every 10 minutes; step 4.7)."""
    settings = get_settings()
    check_secret(settings, x_worker_secret)
    from geoclick_proc import tokens
    from geoclick_proc.supabase import Supabase, SupabaseBackend

    with httpx.Client() as client:
        return logged({"tokens": tokens.refresh(SupabaseBackend(Supabase(settings, client)))})



@app.post("/worker/reporte")
def report(body: dict = Body(...), x_worker_secret: str | None = Header(default=None)) -> dict:
    """The PDF of a finished query (step 6.2): the API calls this the first time someone asks for it."""
    settings = get_settings()
    check_secret(settings, x_worker_secret)
    try:
        consulta = str(UUID(str(body.get("consulta"))))
    except ValueError:
        raise HTTPException(422, "Falta el id de la consulta.") from None
    from geoclick_proc.entrega_reporte import ReporteNoListo, make_report
    from geoclick_proc.supabase import Supabase

    with httpx.Client() as client:
        try:
            path = make_report(Supabase(settings, client), consulta)
        except LookupError:
            raise HTTPException(404, "La consulta no existe.") from None
        except ReporteNoListo:
            raise HTTPException(409, "La consulta todavía no termina.") from None
    return logged({"reporte": path})


@app.post("/worker/limpieza")
def clean_up(x_worker_secret: str | None = Header(default=None)) -> dict:
    """The files of results and reports past their 24 hours (step 6.6); pg_cron calls this when there are some."""
    settings = get_settings()
    check_secret(settings, x_worker_secret)
    from geoclick_proc.limpieza import clean_expired
    from geoclick_proc.supabase import Supabase

    with httpx.Client() as client:
        return logged({"limpieza": clean_expired(Supabase(settings, client))})
