"""
CRUD-операции для настроек администратора (admin_settings).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.admin_setting import AdminSetting
from schemas.admin_setting import AdminSettingCreate, AdminSettingUpdate


def create(db: Session, data: AdminSettingCreate) -> AdminSetting:
    """Создаёт новую настройку и возвращает сохранённую запись."""
    record = AdminSetting(**data.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get(db: Session, record_id: int) -> AdminSetting | None:
    """Возвращает настройку по ID или None."""
    return db.get(AdminSetting, record_id)


def get_by_key(db: Session, key: str) -> AdminSetting | None:
    """Возвращает настройку по уникальному ключу или None."""
    stmt = select(AdminSetting).where(AdminSetting.key == key)
    return db.scalars(stmt).first()


def list_all(db: Session, *, skip: int = 0, limit: int = 100) -> list[AdminSetting]:
    """Возвращает список настроек с пагинацией."""
    stmt = select(AdminSetting).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def update(
    db: Session, record_id: int, data: AdminSettingUpdate
) -> AdminSetting | None:
    """
    Обновляет настройку по ID.

    Применяются только переданные (не-None) поля.
    Возвращает обновлённую запись или None, если настройка не найдена.
    """
    record = db.get(AdminSetting, record_id)
    if record is None:
        return None
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(record, field, value)
    db.commit()
    db.refresh(record)
    return record


def delete(db: Session, record_id: int) -> bool:
    """
    Удаляет настройку по ID.

    Возвращает True при успехе, False если запись не найдена.
    """
    record = db.get(AdminSetting, record_id)
    if record is None:
        return False
    db.delete(record)
    db.commit()
    return True
