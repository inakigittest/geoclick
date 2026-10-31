"""Shared dependencies, built once per function instance. Tests replace them with overrides."""

from functools import lru_cache

import httpx
from fastapi import Request

from .config import Settings, load_settings
from .database import Database, SupabaseDatabase
from .stac import Catalog, StacCatalog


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
    return StacCatalog(client)
