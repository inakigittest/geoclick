"""Against the real project: a throwaway account signs in and the API recognises it.

It writes to the database (one auth user, deleted at the end), so it runs only when asked:
GEOCLICK_PRUEBA_REAL=1 .venv/Scripts/python -m pytest tests/test_real.py
"""

import os
import secrets
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from geoclick_api.config import load_settings
from geoclick_api.deps import get_settings
from main import app

SETTINGS = load_settings()
pytestmark = pytest.mark.skipif(
    not (SETTINGS.configured and os.environ.get("GEOCLICK_PRUEBA_REAL") == "1"),
    reason="solo con api/.env.local y GEOCLICK_PRUEBA_REAL=1",
)


@pytest.fixture
def throwaway_session():
    """A confirmed test user and its access token; the user is deleted afterwards."""
    auth = f"{SETTINGS.supabase_url}/auth/v1"
    headers = {"apikey": SETTINGS.supabase_secret_key or ""}
    email = f"geoclick.prueba.api.{int(time.time())}@mailinator.com"
    password = secrets.token_urlsafe(18)
    with httpx.Client(timeout=15) as client:
        created = client.post(
            f"{auth}/admin/users",
            headers=headers,
            json={"email": email, "password": password, "email_confirm": True, "user_metadata": {"nombre": "Prueba API"}},
        )
        assert created.status_code == 200, created.text
        user_id = created.json()["id"]
        try:
            session = client.post(
                f"{auth}/token", params={"grant_type": "password"}, headers=headers, json={"email": email, "password": password}
            )
            assert session.status_code == 200, session.text
            yield user_id, email, session.json()["access_token"]
        finally:
            deleted = client.delete(f"{auth}/admin/users/{user_id}", headers=headers)
            assert deleted.status_code == 200, deleted.text


def test_the_api_recognises_a_real_session(throwaway_session):
    user_id, email, access_token = throwaway_session
    app.dependency_overrides.clear()
    get_settings.cache_clear()
    with TestClient(app) as client:
        response = client.get("/api/perfil", headers={"Authorization": f"Bearer {access_token}"})
        assert response.status_code == 200, response.json()
        body = response.json()
        assert body["id"] == user_id and body["correo"] == email
        # The sign-up trigger leaves new accounts waiting for package x.
        assert body["estado"] == "pendiente_pago" and body["rol"] == "usuario"

        # The same token with one character changed is rejected.
        forged = access_token[:-2] + ("A" if access_token[-2] != "A" else "B") + access_token[-1]
        assert client.get("/api/perfil", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
