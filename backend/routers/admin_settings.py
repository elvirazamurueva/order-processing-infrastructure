"""
API-маршруты для настроек администратора (admin_settings).

Маршрутизатор подключается в main.py по префиксу /api/admin-settings.

GET-эндпоинты открыты — клиентская страница загружает список услуг без авторизации.
POST/PATCH/DELETE защищены JWT-авторизацией.
"""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from core.auth import get_current_admin
from core.database import get_db
from crud import admin_setting as crud_setting
from schemas.admin_setting import (
    AdminSettingCreate,
    AdminSettingResponse,
    AdminSettingUpdate,
)

router = APIRouter(
    prefix="/admin-settings", tags=["Настройки администратора"]
)


@router.post(
    "",
    response_model=AdminSettingResponse,
    status_code=201,
    summary="Создать настройку",
)
def create_setting(
    data: AdminSettingCreate,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> AdminSettingResponse:
    """Создаёт новую настройку администратора (требует авторизации)."""
    return crud_setting.create(db, data)


@router.get(
    "",
    response_model=list[AdminSettingResponse],
    summary="Список настроек",
)
def list_settings(
    skip: int = Query(0, ge=0, description="Смещение"),
    limit: int = Query(100, ge=1, le=500, description="Лимит записей"),
    db: Session = Depends(get_db),
) -> list[AdminSettingResponse]:
    """Возвращает список настроек с пагинацией."""
    return crud_setting.list_all(db, skip=skip, limit=limit)


@router.get(
    "/{record_id}",
    response_model=AdminSettingResponse,
    summary="Получить настройку по ID",
)
def get_setting(
    record_id: int,
    db: Session = Depends(get_db),
) -> AdminSettingResponse:
    """Возвращает настройку по ID. Возвращает 404, если не найдена."""
    record = crud_setting.get(db, record_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Настройка не найдена")
    return record


@router.get(
    "/by-key/{key}",
    response_model=AdminSettingResponse,
    summary="Получить настройку по ключу",
)
def get_setting_by_key(
    key: str,
    db: Session = Depends(get_db),
) -> AdminSettingResponse:
    """
    Возвращает настройку по уникальному ключу.

    Удобно для быстрого доступа к конкретным настройкам по имени.
    """
    record = crud_setting.get_by_key(db, key)
    if record is None:
        raise HTTPException(status_code=404, detail="Настройка не найдена")
    return record


@router.patch(
    "/{record_id}",
    response_model=AdminSettingResponse,
    summary="Обновить настройку",
)
def update_setting(
    record_id: int,
    data: AdminSettingUpdate,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> AdminSettingResponse:
    """
    Частично обновляет настройку (требует авторизации).

    Можно передать только те поля, которые нужно изменить.
    """
    record = crud_setting.update(db, record_id, data)
    if record is None:
        raise HTTPException(status_code=404, detail="Настройка не найдена")
    return record


@router.delete(
    "/{record_id}",
    status_code=204,
    summary="Удалить настройку",
)
def delete_setting(
    record_id: int,
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> None:
    """
    Удаляет настройку по ID (требует авторизации).

    Возвращает 404, если настройка не найдена.
    """
    if not crud_setting.delete(db, record_id):
        raise HTTPException(status_code=404, detail="Настройка не найдена")
