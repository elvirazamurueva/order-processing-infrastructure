"""
Pydantic-схемы для авторизации администраторов (auth).
"""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class AdminCreate(BaseModel):
    """Схема данных для регистрации администратора."""

    username: str = Field(..., min_length=3, max_length=100)
    password: str = Field(..., min_length=6, max_length=128)


class AdminLogin(BaseModel):
    """Схема данных для входа администратора."""

    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, max_length=128)


class AdminResponse(BaseModel):
    """Схема ответа с данными администратора (без пароля)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    created_at: datetime


class Token(BaseModel):
    """Схема ответа с выданным JWT."""

    access_token: str
    token_type: str = "bearer"
