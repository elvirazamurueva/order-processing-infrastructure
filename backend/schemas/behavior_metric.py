"""
Pydantic-схемы для валидации данных метрик поведения (behavior_metrics).
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class BehaviorMetricCreate(BaseModel):
    """Схема данных для записи события метрик."""

    page: str = Field(..., min_length=1, max_length=255)
    event_type: str = Field(..., min_length=1, max_length=50)
    session_id: str = Field(..., min_length=1, max_length=100)
    duration_ms: int | None = Field(None, ge=0)


class BehaviorMetricResponse(BaseModel):
    """Схема ответа с данными метрики."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    page: str
    event_type: str
    session_id: str
    duration_ms: int | None
    created_at: datetime
