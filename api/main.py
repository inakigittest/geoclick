"""GeoClick! API (objective 3). On Vercel it is the `api` service: every /api/* request lands here."""

from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from geoclick_api import consultas, health, pagos, perfil, proveedores, reportes


@asynccontextmanager
async def lifespan(app: FastAPI):
    # One connection pool per function instance, reused across requests.
    async with httpx.AsyncClient() as client:
        app.state.http = client
        yield


app = FastAPI(
    title="GeoClick! API",
    version="0.1.0",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url=None,
    openapi_url="/api/openapi.json",
)
app.include_router(health.router)
app.include_router(perfil.router)
app.include_router(consultas.router)
app.include_router(reportes.router)
app.include_router(proveedores.router)
app.include_router(pagos.router)
