"""
ORM-модель настроек администратора (admin_settings).

Ключ-значения для гибкой настройки интерфейса и поведения сайта
без перезапуска приложения.
"""

from datetime import datetime, timezone

from sqlalchemy import String, Text, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class AdminSetting(Base):
    """Таблица настроек администратора."""

    __tablename__ = "admin_settings"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    # Уникальный ключ настройки (например, "site_title", "maintenance_mode")
    key: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)

    # Строковое значение настройки
    value: Mapped[str] = mapped_column(String(500), nullable=False)

    # Человекочитаемое описание
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Время последнего обновления
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=lambda: datetime.now(timezone.utc),
    )
