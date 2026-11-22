"""Settings from the environment. Locally they can also come from api/.env.local (outside git)."""

import os
from dataclasses import dataclass
from pathlib import Path

LOCAL_ENV = Path(__file__).resolve().parent.parent / ".env.local"


@dataclass(frozen=True)
class Settings:
    supabase_url: str | None
    # The sb_secret_ key: it bypasses RLS, so it lives only here, never in web/.
    supabase_secret_key: str | None
    # Vercel sets it on every deployment; "local" otherwise.
    version: str
    # Shared with the worker: the API calls it for the PDF report (step 6.2), as Supabase does for the queues.
    worker_secret: str | None = None
    # Flow (step 10.2): the commerce's keys, sandbox or production as the account they came from. Server only.
    flow_api_key: str | None = None
    flow_secret_key: str | None = None
    # Where people browse the site, for Flow's return and confirmation addresses; the request's host otherwise.
    site_url: str | None = None

    @property
    def configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_secret_key)


def read_env_file(path: Path) -> dict[str, str]:
    """KEY=value lines; blank lines and # comments are skipped. Values are never logged."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def load_settings(env: dict[str, str] | None = None, env_file: Path = LOCAL_ENV) -> Settings:
    """The process environment wins over the file, so Vercel's variables always apply there."""
    merged = {**read_env_file(env_file), **(os.environ if env is None else env)}
    url = merged.get("SUPABASE_URL") or None
    return Settings(
        supabase_url=url.rstrip("/") if url else None,
        supabase_secret_key=merged.get("SUPABASE_SECRET_KEY") or None,
        worker_secret=merged.get("WORKER_SECRET") or None,
        flow_api_key=merged.get("FLOW_APIKEY") or None,
        flow_secret_key=merged.get("FLOW_SECRETKEY") or None,
        site_url=(merged.get("SITIO_URL") or "").rstrip("/") or None,
        version=(merged.get("VERCEL_GIT_COMMIT_SHA") or "local")[:7],
    )
