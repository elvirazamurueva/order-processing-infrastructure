"""
CRUD-операции для администраторов (admins).
"""

from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models.admin import Admin


def get(db: Session, admin_id: int) -> Admin | None:
    """Возвращает администратора по ID или None."""
    return db.get(Admin, admin_id)


def get_by_username(db: Session, username: str) -> Admin | None:
    """Возвращает администратора по логину или None."""
    stmt = select(Admin).where(Admin.username == username)
    return db.scalars(stmt).first()


def count(db: Session) -> int:
    """Возвращает количество администраторов в базе."""
    return db.scalar(select(func.count()).select_from(Admin)) or 0


def create(db: Session, username: str, hashed_password: str) -> Admin | None:
    """
    Создаёт администратора, только если в базе ещё нет ни одного.

    Защита от одновременных запросов:
      1) Блокировка уровня БД (pg_advisory_xact_lock) сериализует конкурентные
         попытки регистрации — параллельные транзакции ждут освобождения лока.
      2) Проверка количества существующих администраторов внутри транзакции.
      3) Уникальный индекс по username + перехват IntegrityError как
         дополнительная страховка от дублей.

    Возвращает созданную запись или None, если администраторы уже существуют.
    """
    try:
        # Блокировка удерживается до конца транзакции (commit/rollback).
        db.execute(text("SELECT pg_advisory_xact_lock(7270001)"))

        if count(db) > 0:
            db.rollback()
            return None

        record = Admin(username=username, hashed_password=hashed_password)
        db.add(record)
        db.commit()
        db.refresh(record)
        return record
    except IntegrityError:
        # Гонка по username — откатываем и считаем, что регистрация невозможна.
        db.rollback()
        return None
