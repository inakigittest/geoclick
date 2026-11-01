"""Planetary Computer SAS tokens shared by every worker instance through Supabase (step 4.7, K1).

Anonymous clients get about ten tokens a minute; past that the token API answers 429 with a
~52 s retry-after, which planetary-computer waits out. A token serves a whole container for about
45 minutes, so instances load the shared ones before a task and store the ones they obtained after.
"""

import logging
from typing import Protocol

from planetary_computer.sas import TOKEN_CACHE, SASToken

log = logging.getLogger(__name__)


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
