"""
Pydantic-схемы для валидации данных заявок (applications).
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

# Допустимые статусы заявки.
StatusLiteral = Literal["created", "in_progress", "completed", "cancelled"]

# Допустимые роли клиента.
ClientRoleLiteral = Literal["employee", "manager"]


class ApplicationCreate(BaseModel):
    """Схема данных для создания заявки."""

    client_name: str = Field(..., min_length=1, max_length=100)
    client_email: str = Field(..., max_length=150)
    client_phone: str | None = Field(None, max_length=30)
    product_type: str = Field(..., min_length=1, max_length=100)
    message: str | None = None

    # Расширенные поля (все необязательные — обратная совместимость сохранена).
    client_surname: str | None = Field(None, max_length=100)
    client_patronymic: str | None = Field(None, max_length=100)
    company_name: str | None = Field(None, max_length=150)
    business_niche: str | None = Field(None, max_length=150)
    company_size: str | None = Field(None, max_length=50)
    task_volume: str | None = None
    client_role: ClientRoleLiteral | None = None
    budget: str | None = Field(None, max_length=50)
    desired_deadline: str | None = Field(None, max_length=100)
    preferred_contact_method: str | None = Field(None, max_length=50)
    preferred_contact_time: str | None = Field(None, max_length=100)


class ApplicationUpdate(BaseModel):
    """Схема данных для частичного обновления заявки."""

    client_name: str | None = Field(None, min_length=1, max_length=100)
    client_email: str | None = Field(None, max_length=150)
    client_phone: str | None = Field(None, max_length=30)
    product_type: str | None = Field(None, min_length=1, max_length=100)
    message: str | None = None
    status: StatusLiteral | None = None

    # Расширенные поля (все необязательные).
    client_surname: str | None = Field(None, max_length=100)
    client_patronymic: str | None = Field(None, max_length=100)
    company_name: str | None = Field(None, max_length=150)
    business_niche: str | None = Field(None, max_length=150)
    company_size: str | None = Field(None, max_length=50)
    task_volume: str | None = None
    client_role: ClientRoleLiteral | None = None
    budget: str | None = Field(None, max_length=50)
    desired_deadline: str | None = Field(None, max_length=100)
    preferred_contact_method: str | None = Field(None, max_length=50)
    preferred_contact_time: str | None = Field(None, max_length=100)


class ApplicationResponse(BaseModel):
    """Схема ответа с данными заявки."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    client_name: str
    client_email: str
    client_phone: str | None
    product_type: str
    message: str | None
    status: str
    created_at: datetime
    updated_at: datetime

    # Расширенные поля (могут быть null для заявок, созданных до расширения).
    client_surname: str | None
    client_patronymic: str | None
    company_name: str | None
    business_niche: str | None
    company_size: str | None
    task_volume: str | None
    client_role: str | None
    budget: str | None
    desired_deadline: str | None
    preferred_contact_method: str | None
    preferred_contact_time: str | None

    # Автоматически рассчитанный приоритет: балл 0–100 и категория
    # ("hot" / "warm" / "cold"). Может быть null для старых записей.
    priority: int | None
    priority_label: str | None
