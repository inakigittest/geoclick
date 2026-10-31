"""GET /api/health: what UptimeRobot polls every 5 minutes (OLA-01). It also tests the database."""

from typing import Literal

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel

from .config import Settings
from .deps import get_database, get_settings
from .database import Database

router = APIRouter()


class Health(BaseModel):
    estado: Literal["ok", "degradado"]
    base: Literal["ok", "sin_conexion", "sin_configuracion"]
    version: str


@router.get("/api/health", response_model=Health)
async def health(
    response: Response,
    settings: Settings = Depends(get_settings),
    database: Database | None = Depends(get_database),
) -> Health:
    response.headers["Cache-Control"] = "no-store"
    if database is None:
        base = "sin_configuracion"
    else:
        base = "ok" if await database.ping() else "sin_conexion"
    if base != "ok":
        # Two failed checks in a row count as down (OLA-01), so the monitor needs a non-2xx status.
        response.status_code = 503
    return Health(estado="ok" if base == "ok" else "degradado", base=base, version=settings.version)
