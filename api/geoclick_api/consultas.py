"""IConsultaAPI: POST /api/consultas and GET /api/consultas/{id} (P2, steps 2 to 6).

Names in the JSON follow the frontend (NewQuery and Query in web/src/domain/types.ts), so
the screens use the answer as it comes.
"""

from datetime import date
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field

from .auth import Session, get_session
from .database import Database, DatabaseError, Rejected, Request
from .deps import get_catalog, get_database
from .disponibilidad import missing_scenes
from .errors import ApiError
from .resultados import deliveries
from .stac import Catalog, CatalogUnavailable

router = APIRouter()

ServiceCode = Literal["CLIMA", "TERRENO", "IMAGENES", "EVENTOS", "INFORME"]
# A drawn area is simplified to under 10 KB in the browser; this only stops abuse.
MAX_POSITIONS = 2000


class Polygon(BaseModel):
    """GeoJSON (RFC 7946): longitude, latitude."""

    type: Literal["Polygon"]
    coordinates: list[list[list[float]]] = Field(min_length=1, max_length=20)


class Window(BaseModel):
    dateFrom: date
    dateTo: date


class QueryRequest(BaseModel):
    dateFrom: date
    dateTo: date
    services: list[ServiceCode] = Field(max_length=5)
    compare: Window | None = None
    # The browser's figure is ignored: PostGIS measures the area on the ellipsoid.
    areaKm2: float | None = None


class NewQuery(BaseModel):
    area: Polygon
    request: QueryRequest


def unavailable() -> ApiError:
    return ApiError(503, "sin_conexion", "No se pudo registrar la consulta. Intenta de nuevo en unos minutos; no se cobró.")


@router.post("/api/consultas", status_code=201)
async def create_query(
    body: NewQuery,
    response: Response,
    session: Session = Depends(get_session),
    database: Database | None = Depends(get_database),
    catalog: Catalog = Depends(get_catalog),
) -> dict[str, Any]:
    """Validates (CU-11), checks the catalog (CU-17), prices, checks the balance (CU-18),
    reserves and queues. Answers with the query in `pendiente`."""
    if database is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    if session.perfil.estado != "activa":
        raise ApiError(403, "cuenta_inactiva", "Tu cuenta aún no está activa: paga el paquete de inicio para consultar.")
    if sum(len(ring) for ring in body.area.coordinates) > MAX_POSITIONS:
        raise ApiError(422, "solicitud_invalida", "El área tiene demasiados vértices.", issues=[{"code": "area_invalida"}])

    request = Request(
        area=body.area.model_dump(),
        date_from=body.request.dateFrom,
        date_to=body.request.dateTo,
        services=list(dict.fromkeys(body.request.services)),
        compare=(body.request.compare.dateFrom, body.request.compare.dateTo) if body.request.compare else None,
    )
    user_id = session.perfil.id

    try:
        review = await database.review_query(user_id, request)
    except Rejected as rejected:
        raise rejection(rejected) from None
    except DatabaseError:
        raise unavailable() from None
    if review["issues"]:
        raise ApiError(422, "solicitud_invalida", "La solicitud tiene problemas.", issues=review["issues"])

    try:
        missing = await missing_scenes(catalog, review["tasks"], review["bbox"], request.date_from, request.date_to, request.compare)
    except CatalogUnavailable:
        raise ApiError(
            503, "catalogo_no_disponible", "No se pudo revisar el catálogo de imágenes. Intenta de nuevo en unos minutos; no se cobró."
        ) from None
    if missing:
        raise ApiError(422, "solicitud_invalida", "No hay imágenes para esas fechas; no se cobró.", issues=missing)

    try:
        query_id = await database.reserve_query(user_id, request)
        row = await database.get_query(query_id, session.token)
    except Rejected as rejected:
        raise rejection(rejected) from None
    except DatabaseError:
        raise unavailable() from None
    if row is None:
        raise unavailable()
    response.headers["Location"] = f"/api/consultas/{query_id}"
    # Just created: nothing delivered yet.
    return query_of(row)


@router.get("/api/consultas/{query_id}")
async def get_query(
    query_id: UUID,
    response: Response,
    session: Session = Depends(get_session),
    database: Database | None = Depends(get_database),
) -> dict[str, Any]:
    """The query as RLS lets the caller see it: their own, or any for an admin. Someone
    else's answers exactly like one that does not exist (CP-13)."""
    if database is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    try:
        row = await database.get_query(query_id, session.token)
    except DatabaseError:
        raise ApiError(503, "sin_conexion", "No se pudo leer la consulta. Intenta de nuevo en unos minutos.") from None
    if row is None:
        raise ApiError(404, "consulta_no_existe", "No encontramos esa consulta.")
    response.headers["Cache-Control"] = "no-store"
    return query_of(row, await deliveries(database, row))


def rejection(rejected: Rejected) -> ApiError:
    """The database's codes, with the data the frontend's QueryRejection carries."""
    if rejected.code == "solicitud_invalida":
        return ApiError(422, rejected.code, "La solicitud tiene problemas.", issues=rejected.data.get("issues", []))
    if rejected.code in ("saldo_insuficiente", "tope_mensual"):
        return ApiError(402, rejected.code, rejected.hint, **rejected.data)
    if rejected.code == "cuenta_inactiva":
        return ApiError(403, rejected.code, "Tu cuenta aún no está activa: paga el paquete de inicio para consultar.")
    return ApiError(422, rejected.code, rejected.hint or "La solicitud fue rechazada.", **rejected.data)


def query_of(row: dict[str, Any], results: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    """`consulta` and its products as the frontend's Query; `results` adds what each delivered
    product carries (layers with signed URLs, figures, date and source)."""
    quote = row["cotizacion"]
    statuses = {
        item["producto"]["codigo"]: item for item in row.get("consulta_producto") or []
    }
    products = []
    # In the quote's order, task by task, as the frontend lists them.
    for line in quote.get("lines", []):
        for code in line.get("products", []):
            item = statuses.get(code)
            if item is None:
                continue
            product: dict[str, Any] = {"product": code, "task": item["producto"]["tarea_codigo"], "status": item["estado"]}
            if item.get("mensaje_error"):
                product["message"] = item["mensaje_error"]
            product.update((results or {}).get(code, {}))
            products.append(product)

    request: dict[str, Any] = {
        "areaKm2": float(row["area_km2"]),
        "dateFrom": row["fecha_desde"],
        "dateTo": row["fecha_hasta"],
        "services": row["servicios"],
    }
    if row.get("comparar_desde"):
        request["compare"] = {"dateFrom": row["comparar_desde"], "dateTo": row["comparar_hasta"]}
    return {
        "id": row["id"],
        "request": request,
        "area": row["area"],
        "status": row["estado"],
        "quote": quote,
        "reservedCredits": row["creditos_reservados"],
        "chargedCredits": row["creditos_cobrados"],
        "products": products,
        "createdAt": row["creada_en"],
        "finishedAt": row["terminada_en"],
    }
