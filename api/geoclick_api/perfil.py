"""GET /api/perfil: who the API thinks is calling. It proves the session works end to end."""

from fastapi import APIRouter, Depends, Response

from .auth import get_current_user
from .database import Perfil

router = APIRouter()


@router.get("/api/perfil", response_model=Perfil)
async def perfil(response: Response, profile: Perfil = Depends(get_current_user)) -> Perfil:
    response.headers["Cache-Control"] = "no-store"
    return profile
