"""
ORM-модель администраторов (admins).

Хранит учётные данные администраторов для доступа к админ-панели.
Пароли хранятся ТОЛЬКО в виде безопасных хэшей (bcrypt), никогда — в открытом виде.
"""

from datetime import datetime, timezone

from sqlalchemy import String, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class Admin(Base):
    """Таблица администраторов."""

    __tablename__ = "admins"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    # Логин администратора (уникальный).
    username: Mapped[str] = mapped_column(
        String(100), unique=True, nullable=False, index=True
    )

    # Хэш пароля (bcrypt). Пароль в открытом виде не хранится.
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)

    # Время создания учётной записи.
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
