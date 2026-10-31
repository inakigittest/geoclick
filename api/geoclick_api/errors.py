"""Errors the frontend can tell apart: a stable code plus a message it may show as is."""

from typing import Any

from fastapi import HTTPException


class ApiError(HTTPException):
    def __init__(self, status: int, codigo: str, mensaje: str, headers: dict[str, str] | None = None, **data: Any) -> None:
        # Extra data (issues, missingCredits...) uses the frontend's names, next to the code.
        super().__init__(status_code=status, detail={"codigo": codigo, "mensaje": mensaje, **data}, headers=headers)
