"""
ORM-модель заявок (applications).

Хранит заказы от покупателей, обработанные через сайт.
"""

from datetime import datetime, timezone

from sqlalchemy import String, Text, DateTime, Integer, func
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class Application(Base):
    """Таблица заявок. Каждая запись — заказ от покупателя."""

    __tablename__ = "applications"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    # Информация о клиенте
    client_name: Mapped[str] = mapped_column(String(100), nullable=False)
    client_email: Mapped[str] = mapped_column(String(150), nullable=False)
    client_phone: Mapped[str | None] = mapped_column(String(30), nullable=True)

    # Расширенные сведения о клиенте (добавлены позже — все nullable,
    # чтобы не нарушать существующие строки и не терять данные).
    client_surname: Mapped[str | None] = mapped_column(String(100), nullable=True)
    client_patronymic: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # Информация о компании клиента
    company_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    business_niche: Mapped[str | None] = mapped_column(String(150), nullable=True)
    company_size: Mapped[str | None] = mapped_column(String(50), nullable=True)

    # Параметры задачи и взаимодействия
    task_volume: Mapped[str | None] = mapped_column(Text, nullable=True)
    # Роль клиента: "employee" (сотрудник) или "manager" (руководитель).
    client_role: Mapped[str | None] = mapped_column(String(30), nullable=True)
    budget: Mapped[str | None] = mapped_column(String(50), nullable=True)
    desired_deadline: Mapped[str | None] = mapped_column(String(100), nullable=True)
    preferred_contact_method: Mapped[str | None] = mapped_column(
        String(50), nullable=True
    )
    preferred_contact_time: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    # Детали заявки
    product_type: Mapped[str] = mapped_column(String(100), nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Статус заявки: created → in_progress → completed / cancelled
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="created"
    )

    # Автоматически рассчитанный приоритет заявки (0–100) и его категория:
    # "hot" (высокий), "warm" (средний), "cold" (низкий).
    # Добавлены позже — nullable, чтобы не ломать существующие строки.
    priority: Mapped[int | None] = mapped_column(Integer, nullable=True)
    priority_label: Mapped[str | None] = mapped_column(String(20), nullable=True)

    # Метки времени
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=lambda: datetime.now(timezone.utc),
    )
