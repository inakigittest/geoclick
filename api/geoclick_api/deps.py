"""Shared dependencies, built once per function instance. Tests replace them with overrides."""

from functools import lru_cache

import httpx
from fastapi import Request

from .config import Settings, load_settings
from .database import Database, SupabaseDatabase
from .stac import BackupCatalog, Catalog, StacCatalog
from .worker import HttpWorker, Worker


@lru_cache
def get_settings() -> Settings:
    return load_settings()


def get_database(request: Request) -> Database | None:
    """None when the secret key is missing, so /api/health can say so instead of failing."""
    settings = get_settings()
    if not settings.configured:
        return None
    client: httpx.AsyncClient = request.app.state.http
    return SupabaseDatabase(settings, client)


def get_catalog(request: Request) -> Catalog:
    client: httpx.AsyncClient = request.app.state.http
    database = get_database(request)

    async def backup() -> dict | None:
        return await database.stac_backup() if database else None

    # Planetary Computer, and the image's STAC backup when it does not answer (step 9.3).
    return BackupCatalog(StacCatalog(client), backup, client)


def get_worker(request: Request) -> Worker | None:
    """The worker service of the same deployment (Vercel Services: /worker/* next to /api/*); None without
    the shared secret."""
    settings = get_settings()
    if not settings.worker_secret:
        return None
    host = request.headers.get("host", "")
    scheme = "http" if host.startswith(("localhost", "127.0.0.1", "testserver")) else "https"
    client: httpx.AsyncClient = request.app.state.http
    return HttpWorker(f"{scheme}://{host}", settings.worker_secret, client)
