"""The worker as the API calls it: only for the PDF report (step 6.2), with the same secret Supabase uses."""

from typing import Protocol
from uuid import UUID

import httpx

# Reading the products from Storage and drawing the maps takes a few seconds; a cold start adds a few more.
TIMEOUT_S = 120.0


class ReportNotReady(Exception):
    """The query is still running."""


class WorkerError(Exception):
    """The worker did not make the report."""


class Worker(Protocol):
    async def make_report(self, query_id: UUID) -> str: ...


class HttpWorker:
    def __init__(self, base_url: str, secret: str, client: httpx.AsyncClient) -> None:
        self._url = f"{base_url.rstrip('/')}/worker/reporte"
        self._secret = secret
        self._client = client

    async def make_report(self, query_id: UUID) -> str:
        """The report's path in the bucket, made now."""
        try:
            response = await self._client.post(
                self._url, json={"consulta": str(query_id)}, headers={"X-Worker-Secret": self._secret}, timeout=TIMEOUT_S
            )
        except httpx.HTTPError as error:
            raise WorkerError(str(error)) from error
        if response.status_code == 409:
            raise ReportNotReady(str(query_id))
        if response.status_code != 200:
            raise WorkerError(f"worker: estado {response.status_code}")
        return response.json()["reporte"]
