"""
CRUD-операции для заявок (applications).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.application import Application
from schemas.application import ApplicationCreate, ApplicationUpdate


def create(db: Session, data: ApplicationCreate) -> Application:
    """Создаёт новую заявку и возвращает сохранённую запись."""
    record = Application(**data.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get(db: Session, record_id: int) -> Application | None:
    """Возвращает заявку по ID или None, если не найдена."""
    return db.get(Application, record_id)


def list_all(db: Session, *, skip: int = 0, limit: int = 100) -> list[Application]:
    """Возвращает список заявок с пагинацией."""
    stmt = select(Application).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def update(db: Session, record_id: int, data: ApplicationUpdate) -> Application | None:
    """
    Обновляет заявку по ID.

    Применяются только переданные (не-None) поля.
    Возвращает обновлённую запись или None, если заявка не найдена.
    """
    record = db.get(Application, record_id)
    if record is None:
        return None
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(record, field, value)
    db.commit()
    db.refresh(record)
    return record


def delete(db: Session, record_id: int) -> bool:
    """
    Удаляет заявку по ID.

    Возвращает True при успехе, False если запись не найдена.
    """
    record = db.get(Application, record_id)
    if record is None:
        return False
    db.delete(record)
    db.commit()
    return True
