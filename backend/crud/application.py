"""
CRUD-операции для заявок (applications).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from core.scoring import calculate_priority
from models.application import Application
from schemas.application import ApplicationCreate, ApplicationUpdate


def _apply_priority(record: Application) -> None:
    """
    Рассчитывает и проставляет приоритет заявки по её характеристикам.

    Вызывается после создания или обновления заявки.
    """
    score, label = calculate_priority(
        budget=record.budget,
        client_role=record.client_role,
        company_size=record.company_size,
        desired_deadline=record.desired_deadline,
        task_volume=record.task_volume,
        preferred_contact_method=record.preferred_contact_method,
    )
    record.priority = score
    record.priority_label = label


def create(db: Session, data: ApplicationCreate) -> Application:
    """Создаёт новую заявку, рассчитывает приоритет и возвращает запись."""
    record = Application(**data.model_dump())
    _apply_priority(record)
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get(db: Session, record_id: int) -> Application | None:
    """Возвращает заявку по ID или None, если не найдена."""
    return db.get(Application, record_id)


def list_all(db: Session, *, skip: int = 0, limit: int = 100) -> list[Application]:
    """
    Возвращает список заявок с пагинацией.

    Сортировка: сначала заявки с более высоким приоритетом, затем новые.
    """
    stmt = (
        select(Application)
        .order_by(Application.priority.desc().nullslast(), Application.created_at.desc())
        .offset(skip)
        .limit(limit)
    )
    return list(db.scalars(stmt).all())


def update(db: Session, record_id: int, data: ApplicationUpdate) -> Application | None:
    """
    Обновляет заявку по ID и пересчитывает приоритет.

    Применяются только переданные (не-None) поля.
    Возвращает обновлённую запись или None, если заявка не найдена.
    """
    record = db.get(Application, record_id)
    if record is None:
        return None
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(record, field, value)
    _apply_priority(record)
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
