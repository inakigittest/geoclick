"""Step 10.2: paying with Flow, against a Flow that checks every signature."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from geoclick_api.auth import Session, get_session
from geoclick_api.config import Settings
from geoclick_api.database import DatabaseError, Perfil, Rejected
from geoclick_api.deps import get_database, get_settings
from geoclick_api.flow import sign
from geoclick_api.pagos import http_client
from main import app

API_KEY = "API-KEY-DE-PRUEBA"
SECRET = "secreto-de-prueba"
SETTINGS = Settings(supabase_url="https://x.supabase.co", supabase_secret_key="s", version="t",
                    flow_sandbox_api_key=API_KEY, flow_sandbox_secret_key=SECRET,
                    flow_api_key="LLAVE-REAL", flow_secret_key="secreto-real", site_url="https://geoclick.example")
ORDER = uuid4()
PERSON = uuid4()


def test_the_signature_is_flows_own_example():
    # developers.flow.cl/docs/intro: amount=5000, apiKey=XXXX-XXXX-XXXX, currency=CLP -> "amount5000apiKeyXXXX-XXXX-XXXXcurrencyCLP".
    params = {"currency": "CLP", "apiKey": "XXXX-XXXX-XXXX", "amount": "5000", "s": "ignorada"}
    expected = hmac.new(b"llave", b"amount5000apiKeyXXXX-XXXX-XXXXcurrencyCLP", hashlib.sha256).hexdigest()
    assert sign(params, "llave") == expected


class FakeFlow:
    """Flow's sandbox: answers payment/create and payment/getStatus, refusing a bad signature as Flow would."""

    def __init__(self, status: int = 2, amount: float = 13000, currency: str = "CLP", commerce_order: str | None = None, down: bool = False):
        self.status, self.amount, self.currency, self.down = status, amount, currency, down
        self.commerce_order = commerce_order
        self.created: list[dict[str, str]] = []
        self.asked: list[str] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            return httpx.Response(500, json={"code": 500, "message": "caído"})
        params = {k: v[0] for k, v in parse_qs(request.content.decode() if request.method == "POST" else request.url.query.decode()).items()}
        if params.get("apiKey") != API_KEY or params.get("s") != sign(params, SECRET):
            return httpx.Response(401, json={"code": 108, "message": "Invalid signature"})
        assert str(request.url.host) == "sandbox.flow.cl"
        if request.url.path == "/api/payment/create":
            self.created.append(params)
            return httpx.Response(200, json={"url": "https://sandbox.flow.cl/app/web/pay.php", "token": "TOKEN-1", "flowOrder": 9876})
        self.asked.append(params["token"])
        return httpx.Response(200, json={
            "flowOrder": 9876, "commerceOrder": self.commerce_order or str(ORDER), "status": self.status,
            "amount": self.amount, "currency": self.currency, "payer": "persona@example.cl",
        })


def order_row(**changes) -> dict:
    base = {
        "id": str(ORDER), "estado": "pendiente", "modo": "sandbox", "pasarela": "flow", "monto_clp": 13000, "creditos": 100,
        "url_pago": None, "token_pasarela": None, "expira_en": (datetime.now(UTC) + timedelta(minutes=15)).isoformat(),
        "paquete": {"nombre": "Paquete x"},
    }
    return {**base, **changes}


class FakeDatabase:
    def __init__(self, order: dict | None = None, down: bool = False):
        self.order = order if order is not None else order_row()
        self.down = down
        self.charges: list[tuple] = []
        self.confirmed: list[tuple] = []

    async def get_order(self, order_id, user_token):
        if self.down:
            raise DatabaseError("caída")
        return self.order if user_token == "token-dueno" and str(order_id) == self.order["id"] else None

    async def order_by_token(self, token):
        return self.order if self.order.get("token_pasarela") == token else None

    async def register_charge(self, order_id, token, url):
        if self.order["estado"] != "pendiente":
            raise Rejected("orden_cerrada", {}, "Esta orden ya no se puede pagar.")
        self.charges.append((order_id, token, url))
        self.order.update(token_pasarela=token, url_pago=url)
        return self.order

    async def confirm_payment(self, order_id, approved, reference):
        self.confirmed.append((order_id, approved, reference))
        # Once, as confirmar_pago: a second call finds it closed.
        if self.order["estado"] == "pendiente":
            self.order["estado"] = "pagada" if approved else "rechazada"
        return self.order


def perfil() -> Perfil:
    return Perfil(id=PERSON, nombre="Persona", correo="persona@example.cl", tipo_cuenta="persona", rol="usuario", estado="pendiente_pago",
                  organizacion_id=None, saldo_creditos=0, tipo_usuario="normal", area_max_km2=25.0)


@pytest.fixture
def api():
    def make(database: FakeDatabase, flow: FakeFlow, settings: Settings = SETTINGS) -> TestClient:
        app.dependency_overrides[get_session] = lambda: Session(perfil=perfil(), token="token-dueno")
        app.dependency_overrides[get_database] = lambda: database
        app.dependency_overrides[get_settings] = lambda: settings
        app.dependency_overrides[http_client] = lambda: httpx.AsyncClient(transport=httpx.MockTransport(flow.handler))
        return TestClient(app)

    yield make
    app.dependency_overrides.clear()


# --- starting the charge -------------------------------------------------------------------------


def test_starting_creates_the_signed_charge_and_records_it(api):
    database, flow = FakeDatabase(), FakeFlow()
    with api(database, flow) as client:
        response = client.post(f"/api/pagos/{ORDER}/iniciar")
    assert response.status_code == 200
    assert response.json() == {"url": "https://sandbox.flow.cl/app/web/pay.php?token=TOKEN-1"}
    (sent,) = flow.created
    assert {k: sent[k] for k in ("commerceOrder", "amount", "currency", "email", "paymentMethod")} == {
        "commerceOrder": str(ORDER), "amount": "13000", "currency": "CLP", "email": "persona@example.cl", "paymentMethod": "9",
    }
    assert sent["subject"] == "GeoClick! · Paquete x (100 créditos)"
    assert sent["urlConfirmation"] == "https://geoclick.example/api/pagos/flow/confirmacion"
    assert sent["urlReturn"] == f"https://geoclick.example/api/pagos/flow/retorno?orden={ORDER}"
    # Flow closes the charge a minute before the order expires.
    assert 780 <= int(sent["timeout"]) <= 840
    assert database.charges == [(ORDER, "TOKEN-1", "https://sandbox.flow.cl/app/web/pay.php?token=TOKEN-1")]


def test_asking_again_gives_the_same_charge(api):
    database, flow = FakeDatabase(order_row(token_pasarela="TOKEN-1", url_pago="https://sandbox.flow.cl/x?token=TOKEN-1")), FakeFlow()
    with api(database, flow) as client:
        assert client.post(f"/api/pagos/{ORDER}/iniciar").json() == {"url": "https://sandbox.flow.cl/x?token=TOKEN-1"}
    assert flow.created == []


@pytest.mark.parametrize(
    ("order", "status", "code"),
    [
        (None, 404, "orden_no_existe"),
        (order_row(modo="simulado"), 409, "orden_simulada"),
        (order_row(pasarela="khipu"), 409, "pasarela_no_conectada"),
        (order_row(estado="pagada"), 409, "orden_cerrada"),
        (order_row(expira_en=(datetime.now(UTC) + timedelta(minutes=2)).isoformat()), 409, "orden_cerrada"),
    ],
)
def test_what_cannot_be_paid_says_why(api, order, status, code):
    database = FakeDatabase(order or order_row(id=str(uuid4())))
    with api(database, FakeFlow()) as client:
        response = client.post(f"/api/pagos/{ORDER}/iniciar")
    assert response.status_code == status and response.json()["detail"]["codigo"] == code


def test_a_sandbox_order_uses_the_sandbox_account_and_a_real_one_the_real_account():
    from geoclick_api.config import load_settings

    settings = load_settings(env={"FLOW_APIKEY": "real", "FLOW_SECRETKEY": "sr", "FLOW_APIKEY_DEV": "dev", "FLOW_SECRETKEY_DEV": "sd"}, env_file=__import__("pathlib").Path("no-existe"))
    assert settings.flow_keys("sandbox") == ("dev", "sd")
    assert settings.flow_keys("produccion") == ("real", "sr")
    assert settings.flow_keys("simulado") is None
    # Only the real keys: a sandbox order gets none (it would never be sent to the real account).
    assert load_settings(env={"FLOW_APIKEY": "real", "FLOW_SECRETKEY": "sr"}, env_file=__import__("pathlib").Path("no-existe")).flow_keys("sandbox") is None


def test_flow_down_or_not_configured(api):
    with api(FakeDatabase(), FakeFlow(down=True)) as client:
        response = client.post(f"/api/pagos/{ORDER}/iniciar")
    assert response.status_code == 502 and "no se cobró nada" in response.json()["detail"]["mensaje"]
    unconfigured = Settings(supabase_url="https://x", supabase_secret_key="s", version="t")
    with api(FakeDatabase(), FakeFlow(), unconfigured) as client:
        assert client.post(f"/api/pagos/{ORDER}/iniciar").json()["detail"]["codigo"] == "sin_configuracion"


# --- Flow's confirmation and the person's return ------------------------------------------------------


def charged(**changes) -> FakeDatabase:
    return FakeDatabase(order_row(token_pasarela="TOKEN-1", url_pago="https://sandbox.flow.cl/x?token=TOKEN-1", **changes))


def confirm(client: TestClient, token: str = "TOKEN-1"):
    return client.post("/api/pagos/flow/confirmacion", content=f"token={token}", headers={"Content-Type": "application/x-www-form-urlencoded"})


def test_a_paid_payment_loads_the_credits_once_however_often_it_is_confirmed(api):
    database, flow = charged(), FakeFlow(status=2)
    with api(database, flow) as client:
        assert confirm(client).json() == {"resultado": "pagada"}
        # Flow again, then the person's return: confirmar_pago is idempotent and the order stays paid.
        assert confirm(client).status_code == 200
        back = client.post(f"/api/pagos/flow/retorno?orden={ORDER}", content="token=TOKEN-1",
                           headers={"Content-Type": "application/x-www-form-urlencoded"}, follow_redirects=False)
    assert back.status_code == 303 and back.headers["location"] == f"/pago/retorno?orden={ORDER}"
    assert database.confirmed[0] == (UUID(str(ORDER)), True, "9876")
    assert database.order["estado"] == "pagada"
    assert flow.asked == ["TOKEN-1"] * 3


@pytest.mark.parametrize(("status", "outcome", "approved"), [(3, "rechazada", False), (4, "rechazada", False), (1, "pendiente", None)])
def test_rejected_cancelled_or_pending(api, status, outcome, approved):
    database = charged()
    with api(database, FakeFlow(status=status)) as client:
        assert confirm(client).json() == {"resultado": outcome}
    assert [c[1] for c in database.confirmed] == ([] if approved is None else [approved])


@pytest.mark.parametrize(
    ("flow", "outcome"),
    [
        (FakeFlow(amount=1300), "monto_distinto"),
        (FakeFlow(currency="USD"), "monto_distinto"),
        (FakeFlow(commerce_order=str(uuid4())), "ajena"),
    ],
)
def test_a_payment_that_does_not_match_the_order_loads_nothing(api, flow, outcome):
    database = charged()
    with api(database, flow) as client:
        assert confirm(client).json() == {"resultado": outcome}
    assert database.confirmed == []


def test_an_unknown_token_is_ignored_and_flow_down_is_not_a_200(api):
    database = charged()
    with api(database, FakeFlow()) as client:
        assert confirm(client, "OTRO").json() == {"resultado": "ajena"}
        assert client.post("/api/pagos/flow/confirmacion", content="", headers={"Content-Type": "application/x-www-form-urlencoded"}).status_code == 400
    with api(database, FakeFlow(down=True)) as client:
        assert confirm(client).status_code == 502
        # The return still takes the person to the order's page.
        back = client.post(f"/api/pagos/flow/retorno?orden={ORDER}", content="token=TOKEN-1",
                           headers={"Content-Type": "application/x-www-form-urlencoded"}, follow_redirects=False)
        assert back.status_code == 303
        assert client.get(f"/api/pagos/flow/retorno?orden={ORDER}", follow_redirects=False).headers["location"] == f"/pago/retorno?orden={ORDER}"
    assert database.confirmed == []


def test_paid_after_the_order_was_cancelled_is_logged_for_a_refund(api, caplog):
    database = charged(estado="anulada")
    with api(database, FakeFlow(status=2)) as client:
        assert confirm(client).json() == {"resultado": "pagada_con_orden_anulada"}
    assert "hay que devolverlo" in caplog.text
