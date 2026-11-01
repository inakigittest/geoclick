"""Planetary Computer SAS tokens shared by every worker instance through Supabase (step 4.7, K1).

Anonymous clients get about ten tokens a minute; past that the token API answers 429 with a
~52 s retry-after, which planetary-computer waits out. A token serves a whole container for about
45 minutes, so instances load the shared ones before a task and store the ones they obtained after.
"""

import logging
from typing import Protocol

from planetary_computer.sas import TOKEN_CACHE, SASToken, get_token

log = logging.getLogger(__name__)

# The containers the workers read: Sentinel-2 L2A, Copernicus DEM and ESA WorldCover (fast queue);
# Sentinel-1 RTC and JRC Global Surface Water (historical analysis, objective 5).
CONTENEDORES = (
    ("sentinel2l2a01", "sentinel2-l2"),
    ("elevationeuwest", "copernicus-dem"),
    ("ai4edataeuwest", "esa-worldcover"),
    ("sentinel1euwestrtc", "sentinel1-grd-rtc"),
    ("ai4edataeuwest", "jrcglobalwater"),
)
# Renewed ahead when less than this is left, so no task has to ask for one (and meet a 429).
RENOVAR_ANTES_S = 20 * 60


class TokenStore(Protocol):
    def tokens(self) -> list[dict]: ...
    def save_token(self, url: str, token: str, expiry: str) -> None: ...


def load(store: TokenStore) -> dict[str, str]:
    """Puts the shared tokens in planetary-computer's cache (unless it holds a longer-lived one) and
    returns the cache as it stands, to compare after the task."""
    try:
        for row in store.tokens():
            shared = SASToken(token=row["token"], expiry=row["expira_en"])
            current = TOKEN_CACHE.get(row["url"])
            if current is None or current.expiry < shared.expiry:
                TOKEN_CACHE[row["url"]] = shared
    except Exception as error:  # noqa: BLE001 - without shared tokens the task still runs
        log.warning("tokens compartidos no disponibles: %s", error)
    return {url: token.token for url, token in TOKEN_CACHE.items()}


def save_new(store: TokenStore, before: dict[str, str]) -> None:
    """Stores the tokens this instance obtained during the task."""
    for url, token in list(TOKEN_CACHE.items()):
        if before.get(url) == token.token:
            continue
        try:
            store.save_token(url, token.token, token.expiry.isoformat())
        except Exception as error:  # noqa: BLE001 - the next instance will ask for its own
            log.warning("no se pudo guardar el token de %s: %s", url, error)


def refresh(store: TokenStore, request=get_token) -> dict[str, str]:
    """Renews, outside any query, the shared tokens that expire within 20 minutes (pg_cron calls this
    every 10). A 429 here makes only this call wait. Returns what happened per container."""
    before = load(store)
    outcome: dict[str, str] = {}
    for account, container in CONTENEDORES:
        url = next((u for u in TOKEN_CACHE if u.endswith(f"/{account}/{container}")), None)
        token = TOKEN_CACHE.get(url) if url else None
        if token is not None and token.ttl() > RENOVAR_ANTES_S:
            outcome[container] = "vigente"
            continue
        if url:
            # get_token reuses any cached token with a minute left: drop it to get a fresh one.
            TOKEN_CACHE.pop(url, None)
        try:
            request(account, container)
            outcome[container] = "renovado"
        except Exception as error:  # noqa: BLE001 - reported; the next run tries again
            outcome[container] = f"error: {type(error).__name__}"
    save_new(store, before)
    return outcome
