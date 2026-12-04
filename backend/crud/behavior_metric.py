"""
CRUD-операции для метрик поведения (behavior_metrics).
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from models.behavior_metric import BehaviorMetric
from schemas.behavior_metric import BehaviorMetricCreate


def create(db: Session, data: BehaviorMetricCreate) -> BehaviorMetric:
    """Записывает новое событие метрик и возвращает сохранённую запись."""
    record = BehaviorMetric(**data.model_dump())
    db.add(record)
    db.commit()
    db.refresh(record)
    return record


def get(db: Session, record_id: int) -> BehaviorMetric | None:
    """Возвращает запись метрик по ID или None."""
    return db.get(BehaviorMetric, record_id)


def list_all(
    db: Session, *, skip: int = 0, limit: int = 100
) -> list[BehaviorMetric]:
    """Возвращает список записей метрик с пагинацией."""
    stmt = select(BehaviorMetric).offset(skip).limit(limit)
    return list(db.scalars(stmt).all())


def delete(db: Session, record_id: int) -> bool:
    """
    Удаляет запись метрик по ID.

    Возвращает True при успехе, False если запись не найдена.
    """
    record = db.get(BehaviorMetric, record_id)
    if record is None:
        return False
    db.delete(record)
    db.commit()
    return True
