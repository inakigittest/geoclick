"""The worker's settings: from the environment on Vercel; locally, also from a .env.local file
(procesamiento/.env.local, or the API's, which holds the same Supabase keys). Values are never logged."""

import os
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCAL_FILES = (ROOT / ".env.local", ROOT.parent / "api" / ".env.local")


@dataclass(frozen=True)
class Settings:
    supabase_url: str | None
    # The sb_secret_ key: server only, as in the API.
    supabase_secret_key: str | None
    # Shared with Supabase (pg_net), which calls the worker (step 4.5).
    worker_secret: str | None
    version: str

    @property
    def configured(self) -> bool:
        return bool(self.supabase_url and self.supabase_secret_key)


def read_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def load_settings(env: dict[str, str] | None = None, files: tuple[Path, ...] = LOCAL_FILES) -> Settings:
    """The environment wins; among the files, the first one that has a value."""
    merged: dict[str, str] = {}
    for path in reversed(files):
        merged.update(read_env_file(path))
    merged.update(os.environ if env is None else env)
    url = merged.get("SUPABASE_URL") or None
    return Settings(
        supabase_url=url.rstrip("/") if url else None,
        supabase_secret_key=merged.get("SUPABASE_SECRET_KEY") or None,
        worker_secret=merged.get("WORKER_SECRET") or None,
        version=(merged.get("VERCEL_GIT_COMMIT_SHA") or "local")[:7],
    )
