"""Step 10.2: paying with Flow. The person starts the charge; Flow confirms it to the server and sends the person back.

Neither Flow's call nor the person's return is trusted as it comes: both carry only a token, and the server asks Flow
for that payment's status with its own keys, then checks it is this order, for its amount and in pesos, before
confirmar_pago loads the credits (once, however many times it is called).
"""

import logging
from urllib.parse import parse_qs
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import RedirectResponse

from .auth import Session, get_session
from .config import Settings
from .database import Database, DatabaseError, Rejected
from .deps import get_database, get_settings
from .errors import ApiError
from .flow import ANULADA, BASE_URL, PAGADA, RECHAZADA, FlowClient, FlowError

router = APIRouter()
log = logging.getLogger("geoclick.pagos")

# Flow is told to close the charge a little before the order expires, so nobody pays an order already cancelled.
MARGEN_S = 60
MINIMO_S = 120
SIN_PAGO = "No se pudo conectar con Flow. Intenta de nuevo en unos minutos; no se cobró nada."


async def form_token(request: Request) -> str | None:
    """Flow posts `token=…` form-encoded: read with the standard library, a short body only."""
    body = await request.body()
    if len(body) > 2048:
        return None
    values = parse_qs(body.decode("utf-8", errors="replace")).get("token") or []
    token = values[0].strip() if values else ""
    return token if 0 < len(token) <= 200 else None


def http_client(request: Request) -> httpx.AsyncClient:
    return request.app.state.http


def site_url(request: Request, settings: Settings) -> str:
    """Where the person browses: SITIO_URL, else this request's host (Vercel serves the site and /api together)."""
    if settings.site_url:
        return settings.site_url
    host = request.headers.get("host", "")
    scheme = "http" if host.startswith(("localhost", "127.0.0.1", "testserver")) else "https"
    return f"{scheme}://{host}"


def flow_for(order: dict[str, Any], settings: Settings, client: httpx.AsyncClient) -> FlowClient:
    """Flow's environment and keys for the order's mode: sandbox.flow.cl with the sandbox account, or www.flow.cl."""
    keys = settings.flow_keys(order["modo"])
    if keys is None:
        raise ApiError(503, "sin_configuracion", "El pago con Flow no está configurado.")
    return FlowClient(client, keys[0], keys[1], BASE_URL[order["modo"]])


@router.post("/api/pagos/{order_id}/iniciar")
async def start_payment(
    order_id: UUID,
    request: Request,
    response: Response,
    session: Session = Depends(get_session),
    database: Database | None = Depends(get_database),
    client: httpx.AsyncClient = Depends(http_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    """The URL of Flow's payment page for one of the person's pending orders; the same one if asked again."""
    if database is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    response.headers["Cache-Control"] = "no-store"
    try:
        order = await database.get_order(order_id, session.token)
    except DatabaseError:
        raise ApiError(503, "sin_conexion", SIN_PAGO) from None
    if order is None:
        raise ApiError(404, "orden_no_existe", "La orden de pago no existe.")
    if order["modo"] == "simulado":
        raise ApiError(409, "orden_simulada", "Esta orden se paga en la pasarela simulada.")
    if order["pasarela"] != "flow":
        raise ApiError(409, "pasarela_no_conectada", "Esta pasarela aún no está conectada; los pagos con Khipu siguen simulados.")
    if order["estado"] != "pendiente":
        raise ApiError(409, "orden_cerrada", "Esta orden ya no se puede pagar.")
    if order["url_pago"]:
        return {"url": order["url_pago"]}

    remaining = int((datetime.fromisoformat(order["expira_en"]) - datetime.now(UTC)).total_seconds()) - MARGEN_S
    if remaining < MINIMO_S:
        raise ApiError(409, "orden_cerrada", "A esta orden le queda muy poco tiempo: vuelve a elegir el paquete.")
    base = site_url(request, settings)
    package = (order.get("paquete") or {}).get("nombre") or "Créditos"
    try:
        token, url, flow_order = await flow_for(order, settings, client).create_payment(
            commerce_order=str(order_id),
            subject=f"GeoClick! · {package} ({order['creditos']} créditos)",
            amount=order["monto_clp"],
            email=session.perfil.correo,
            url_confirmation=f"{base}/api/pagos/flow/confirmacion",
            url_return=f"{base}/api/pagos/flow/retorno?orden={order_id}",
            timeout_s=remaining,
        )
        await database.register_charge(order_id, token, url)
    except FlowError as error:
        log.warning("Flow no creó el cobro de %s: %s", order_id, error)
        raise ApiError(502, "pasarela_no_disponible", SIN_PAGO) from None
    except Rejected as rejected:
        raise ApiError(409, rejected.code, rejected.hint) from None
    except DatabaseError:
        raise ApiError(503, "sin_conexion", SIN_PAGO) from None
    log.info("cobro Flow %s para la orden %s", flow_order, order_id)
    return {"url": url}


async def settle(token: str, database: Database, settings: Settings, client: httpx.AsyncClient) -> str:
    """Asks Flow how the payment of `token` went and confirms its order; returns what happened, for the logs."""
    order = await database.order_by_token(token)
    if order is None or order["modo"] == "simulado" or order["pasarela"] != "flow":
        return "ajena"
    status = await flow_for(order, settings, client).get_status(token)
    if str(status.get("commerceOrder")) != str(order["id"]):
        log.warning("Flow devolvió la orden %s para el token de %s", status.get("commerceOrder"), order["id"])
        return "ajena"
    reference = str(status.get("flowOrder", ""))
    code = status.get("status")
    if code == PAGADA:
        try:
            paid_amount = round(float(status.get("amount", -1)))
        except (TypeError, ValueError):
            paid_amount = -1
        if paid_amount != order["monto_clp"] or status.get("currency", "CLP") != "CLP":
            log.error("Pago Flow %s de la orden %s por %s %s; la orden es de %s CLP: no se cargan créditos",
                      reference, order["id"], status.get("amount"), status.get("currency"), order["monto_clp"])
            return "monto_distinto"
        result = await database.confirm_payment(UUID(order["id"]), True, reference)
        if result["estado"] != "pagada":
            # Paid after the order was cancelled: the money is in Flow and no credits were loaded. To refund by hand.
            log.error("Pago Flow %s llegó con la orden %s %s: hay que devolverlo", reference, order["id"], result["estado"])
            return f"pagada_con_orden_{result['estado']}"
        return "pagada"
    if code in (RECHAZADA, ANULADA):
        await database.confirm_payment(UUID(order["id"]), False, reference)
        return "rechazada"
    return "pendiente"


@router.post("/api/pagos/flow/confirmacion")
async def flow_confirmation(
    request: Request,
    database: Database | None = Depends(get_database),
    client: httpx.AsyncClient = Depends(http_client),
    settings: Settings = Depends(get_settings),
) -> dict[str, str]:
    """Flow's call when a payment ends (urlConfirmation). Flow wants a 200 within 15 s."""
    if database is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    token = await form_token(request)
    if token is None:
        raise ApiError(400, "sin_token", "Falta el token del pago.")
    try:
        outcome = await settle(token, database, settings, client)
    except (FlowError, DatabaseError) as error:
        # Not a 200: Flow alerts the commerce, and the person's return settles it too.
        log.warning("confirmación de Flow sin resolver: %s", error)
        raise ApiError(502, "pasarela_no_disponible", "No se pudo consultar el pago.") from None
    log.info("confirmación de Flow: %s", outcome)
    return {"resultado": outcome}


@router.get("/api/pagos/flow/retorno")
async def flow_return_get(orden: UUID) -> RedirectResponse:
    """A return without Flow's POST (a reload, a bookmark): just the order's page."""
    return RedirectResponse(f"/pago/retorno?orden={orden}", status_code=303)


@router.post("/api/pagos/flow/retorno")
async def flow_return(
    request: Request,
    orden: UUID,
    database: Database | None = Depends(get_database),
    client: httpx.AsyncClient = Depends(http_client),
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    """The person's browser back from Flow (a POST with the token). Settles the payment too, in case Flow's own call
    has not arrived (it cannot reach a computer in development), then shows the order's page."""
    token = await form_token(request)
    if token and database is not None:
        try:
            log.info("retorno de Flow: %s", await settle(token, database, settings, client))
        except (FlowError, DatabaseError, Rejected) as error:
            log.warning("retorno de Flow sin resolver: %s", error)
    # 303: the browser follows with a GET; the page reads the order until it stops being pending.
    return RedirectResponse(f"/pago/retorno?orden={orden}", status_code=303)
