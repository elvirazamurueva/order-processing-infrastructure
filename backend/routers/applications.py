"""
API-маршруты для заявок (applications).

Маршрутизатор подключается в main.py по префиксу /api/applications.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from core.database import get_db
from crud import application as crud_application
from schemas.application import (
    ApplicationCreate,
    ApplicationResponse,
    ApplicationUpdate,
)

router = APIRouter(prefix="/applications", tags=["Заявки"])


@router.post(
    "",
    response_model=ApplicationResponse,
    status_code=201,
    summary="Создать заявку",
)
def create_application(
    data: ApplicationCreate,
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Создаёт новую заявку от покупателя."""
    return crud_application.create(db, data)


@router.get(
    "",
    response_model=list[ApplicationResponse],
    summary="Список заявок",
)
def list_applications(
    skip: int = Query(0, ge=0, description="Смещение"),
    limit: int = Query(100, ge=1, le=500, description="Лимит записей"),
    db: Session = Depends(get_db),
) -> list[ApplicationResponse]:
    """Возвращает список заявок с пагинацией."""
    return crud_application.list_all(db, skip=skip, limit=limit)


@router.get(
    "/{record_id}",
    response_model=ApplicationResponse,
    summary="Получить заявку по ID",
)
def get_application(
    record_id: int,
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """Возвращает заявку по ID. Возвращает 404, если не найдена."""
    record = crud_application.get(db, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    return record


@router.patch(
    "/{record_id}",
    response_model=ApplicationResponse,
    summary="Обновить заявку",
)
def update_application(
    record_id: int,
    data: ApplicationUpdate,
    db: Session = Depends(get_db),
) -> ApplicationResponse:
    """
    Частично обновляет заявку.

    Можно передать только те поля, которые нужно изменить.
    """
    record = crud_application.update(db, record_id, data)
    if record is None:
        raise HTTPException(status_code=404, detail="Заявка не найдена")
    return record


@router.delete(
    "/{record_id}",
    status_code=204,
    summary="Удалить заявку",
)
def delete_application(
    record_id: int,
    db: Session = Depends(get_db),
) -> None:
    """
    Удаляет заявку по ID.

    Возвращает 404, если заявка не найдена.
    """
    if not crud_application.delete(db, record_id):
        raise HTTPException(status_code=404, detail="Заявка не найдена")
