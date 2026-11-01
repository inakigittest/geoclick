"""The PDF report of a query (CU-06, step 6.2): made the first time someone asks for it, kept 30 days, handed
out as a signed URL. Only for a finished query, and only to whoever may read it (RLS, as GET /api/consultas)."""

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Response

from .auth import Session, get_session
from .database import Database, DatabaseError
from .deps import get_database, get_worker
from .errors import ApiError
from .worker import ReportNotReady, Worker, WorkerError

router = APIRouter()
FIRMA_S = 3600
TERMINADA = ("completada", "parcial")
NO_LISTO = "El reporte se prepara cuando la consulta termina."
SIN_REPORTE = "No se pudo preparar el reporte. Intenta de nuevo en unos minutos."


@router.post("/api/consultas/{query_id}/reporte")
async def report(
    query_id: UUID,
    response: Response,
    session: Session = Depends(get_session),
    database: Database | None = Depends(get_database),
    worker: Worker | None = Depends(get_worker),
) -> dict[str, Any]:
    if database is None or worker is None:
        raise ApiError(503, "sin_configuracion", "El servicio no está disponible.")
    try:
        row = await database.get_query(query_id, session.token)
    except DatabaseError:
        raise ApiError(503, "sin_conexion", SIN_REPORTE) from None
    if row is None:
        raise ApiError(404, "consulta_no_existe", "No encontramos esa consulta.")
    if row["estado"] not in TERMINADA:
        raise ApiError(409, "reporte_no_listo", NO_LISTO)
    name = f"geoclick_{str(query_id)[:8]}.pdf"
    try:
        path = await database.get_report(query_id)
        if path is None:
            path = await worker.make_report(query_id)
        signed = await database.sign([path], FIRMA_S, names={path: name})
    except ReportNotReady:
        raise ApiError(409, "reporte_no_listo", NO_LISTO) from None
    except (DatabaseError, WorkerError):
        raise ApiError(503, "sin_reporte", SIN_REPORTE) from None
    if path not in signed:
        raise ApiError(503, "sin_reporte", SIN_REPORTE)
    response.headers["Cache-Control"] = "no-store"
    return {"url": signed[path], "fileName": name}
