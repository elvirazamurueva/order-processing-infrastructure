"""
Pydantic-схемы для аналитики поведения посетителей.
"""

from pydantic import BaseModel


class AnalyticsSummary(BaseModel):
    """Сводная статистика по поведению посетителей."""

    total_events: int
    sessions: int
    page_views: int
    clicks: int
    form_submits: int
    avg_time_seconds: float


class PageStat(BaseModel):
    """Статистика по одной странице."""

    page: str
    views: int
    clicks: int
    avg_time_seconds: float


class HeatmapPoint(BaseModel):
    """Точка тепловой карты: координаты в процентах и число событий."""

    x: int
    y: int
    count: int


class HeatmapResponse(BaseModel):
    """Данные тепловой карты активности."""

    points: list[HeatmapPoint]
    total_points: int
