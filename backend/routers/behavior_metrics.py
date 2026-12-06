"""
API-маршруты для метрик поведения (behavior_metrics).

Маршрутизатор подключается в main.py по префиксу /api/behavior-metrics.

POST открыт — клиентская страница отправляет события без авторизации.
Чтение списка/записи и удаление метрик — административные операции,
защищены JWT-авторизацией.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from core.auth import get_current_admin
from core.database import get_db
from crud import behavior_metric as crud_metric
from schemas.behavior_metric import (
    BehaviorMetricCreate,
    BehaviorMetricResponse,
)

router = APIRouter(
    prefix="/behavior-metrics", tags=["Метрики поведения"]
)


@router.post(
    "",
    response_model=BehaviorMetricResponse,
    status_code=201,
    summary="Записать событие",
)
def create_metric(
    data: BehaviorMetricCreate,
    db: Session = Depends(get_db),
) -> BehaviorMetricResponse:
    """Записывает новое событие поведения пользователя (публичный эндпоинт)."""
    return crud_metric.create(db, data)


@router.get(
    "",
    response_model=list[BehaviorMetricResponse],
    summary="Список событий",
)
def list_metrics(
    skip: int = Query(0, ge=0, description="Смещение"),
    limit: int = Query(100, ge=1, le=500, description="Лимит записей"),
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> list[BehaviorMetricResponse]:
    """Возвращает список событий метрик с пагинацией (требует авторизации)."""
    return crud_metric.list_all(db, skip=skip, limit=limit)


@router.get(
    "/{record_id}",
    response_model=BehaviorMetricResponse,
    summary="Получить событие по ID",
)
def get_metric(
    record_id: int,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> BehaviorMetricResponse:
    """Возвращает событие по ID (требует авторизации). 404, если не найдено."""
    record = crud_metric.get(db, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Событие не найдено")
    return record


@router.delete(
    "/{record_id}",
    status_code=204,
    summary="Удалить событие",
)
def delete_metric(
    record_id: int,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> None:
    """Удаляет событие по ID (требует авторизации)."""
    if not crud_metric.delete(db, record_id):
        raise HTTPException(status_code=404, detail="Событие не найдено")
