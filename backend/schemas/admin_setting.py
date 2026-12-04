"""
Pydantic-схемы для валидации данных настроек администратора (admin_settings).
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class AdminSettingCreate(BaseModel):
    """Схема данных для создания настройки."""

    key: str = Field(..., min_length=1, max_length=100)
    value: str = Field(..., min_length=1, max_length=500)
    description: str | None = None


class AdminSettingUpdate(BaseModel):
    """Схема данных для частичного обновления настройки."""

    value: str | None = Field(None, min_length=1, max_length=500)
    description: str | None = None


class AdminSettingResponse(BaseModel):
    """Схема ответа с данными настройки."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    key: str
    value: str
    description: str | None
    updated_at: datetime
