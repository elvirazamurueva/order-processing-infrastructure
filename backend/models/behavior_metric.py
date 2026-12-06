"""
ORM-модель метрик поведения (behavior_metrics).

Собирает события пользователей на сайте для аналитики.
"""

from datetime import datetime, timezone

from sqlalchemy import Integer, String, DateTime, func
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class BehaviorMetric(Base):
    """Таблица метрик поведения пользователей."""

    __tablename__ = "behavior_metrics"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    # Название страницы или маршрута
    page: Mapped[str] = mapped_column(String(255), nullable=False)

    # Тип события: click, scroll, form_submit, page_view и т.д.
    event_type: Mapped[str] = mapped_column(String(50), nullable=False)

    # Идентификатор сессии пользователя
    session_id: Mapped[str] = mapped_column(String(100), nullable=False)

    # Длительность события в миллисекундах (если применимо)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Координаты курсора/клика в процентах от размеров окна (0–100).
    # Хранятся для построения тепловой карты активности и не зависят
    # от разрешения экрана посетителя. Добавлены позже — nullable.
    x: Mapped[int | None] = mapped_column(Integer, nullable=True)
    y: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Метка времени события
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
