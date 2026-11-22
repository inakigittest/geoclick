"""Flow's REST API (developers.flow.cl, read on 22-11-2026), the two calls a payment needs.

Every call is signed: all parameters but `s`, sorted by name, concatenated name+value with no separators, HMAC-SHA256
with the secret key, in hex; the signature goes in `s` (query string on GET, form body on POST).
"""

import hashlib
import hmac
from typing import Any

import httpx

SANDBOX = "https://sandbox.flow.cl/api"
PRODUCCION = "https://www.flow.cl/api"
# The mode of the order (orden_pago.modo) decides the environment; the keys must come from that same environment.
BASE_URL = {"sandbox": SANDBOX, "produccion": PRODUCCION}
TIMEOUT_S = 10.0
TODOS_LOS_MEDIOS = 9
# payment/getStatus `status`.
PENDIENTE, PAGADA, RECHAZADA, ANULADA = 1, 2, 3, 4


class FlowError(Exception):
    """Flow did not answer, or answered an error; its message is logged, never shown as is."""


def sign(params: dict[str, str], secret_key: str) -> str:
    text = "".join(f"{name}{params[name]}" for name in sorted(params) if name != "s")
    return hmac.new(secret_key.encode(), text.encode(), hashlib.sha256).hexdigest()


class FlowClient:
    def __init__(self, client: httpx.AsyncClient, api_key: str, secret_key: str, base_url: str = SANDBOX) -> None:
        self._client = client
        self._api_key = api_key
        self._secret_key = secret_key
        self._base = base_url

    def _signed(self, params: dict[str, Any]) -> dict[str, str]:
        # What is signed is exactly the text sent: every value as a string (an int, never 1300.0).
        text = {name: str(value) for name, value in {**params, "apiKey": self._api_key}.items() if value is not None}
        return {**text, "s": sign(text, self._secret_key)}

    async def _call(self, method: str, path: str, params: dict[str, Any]) -> dict[str, Any]:
        signed = self._signed(params)
        try:
            if method == "GET":
                response = await self._client.get(f"{self._base}/{path}", params=signed, timeout=TIMEOUT_S)
            else:
                response = await self._client.post(f"{self._base}/{path}", data=signed, timeout=TIMEOUT_S)
        except httpx.HTTPError as error:
            raise FlowError(f"{path}: sin conexión") from error
        try:
            body = response.json()
        except ValueError:
            body = {}
        if response.status_code != 200:
            raise FlowError(f"{path}: {response.status_code} {body.get('code', '')} {body.get('message', '')}".strip())
        return body

    async def create_payment(
        self, *, commerce_order: str, subject: str, amount: int, email: str, url_confirmation: str, url_return: str, timeout_s: int
    ) -> tuple[str, str, int]:
        """The charge: (token, the URL to send the person to, Flow's order number)."""
        body = await self._call("POST", "payment/create", {
            "commerceOrder": commerce_order,
            "subject": subject,
            "currency": "CLP",
            "amount": int(amount),
            "email": email,
            "paymentMethod": TODOS_LOS_MEDIOS,
            "urlConfirmation": url_confirmation,
            "urlReturn": url_return,
            "timeout": int(timeout_s),
        })
        try:
            return body["token"], f"{body['url']}?token={body['token']}", int(body["flowOrder"])
        except (KeyError, TypeError, ValueError) as error:
            raise FlowError("payment/create: respuesta sin token") from error

    async def get_status(self, token: str) -> dict[str, Any]:
        """status (1 pending, 2 paid, 3 rejected, 4 cancelled), commerceOrder, amount, currency, flowOrder…"""
        return await self._call("GET", "payment/getStatus", {"token": token})
