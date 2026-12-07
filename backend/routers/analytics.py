"""
API-маршруты аналитики поведения посетителей.

Маршрутизатор подключается в main.py по префиксу /api/analytics.
Все эндпоинты защищены JWT-авторизацией администратора: статистика
предназначена только для админ-панели.
"""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query
from sqlalchemy import distinct, func, select
from sqlalchemy.orm import Session

from core.auth import get_current_admin
from core.database import get_db
from models.behavior_metric import BehaviorMetric
from schemas.analytics import (
    AnalyticsSummary,
    HeatmapPoint,
    HeatmapResponse,
    PageStat,
)

router = APIRouter(prefix="/analytics", tags=["Аналитика"])

# Типы событий, которые считаются «кликами».
_CLICK_EVENTS = ("button_click", "click")

# Типы событий, попадающих на тепловую карту: перемещение курсора (основной
# источник частоты движения мыши) и клики (сохраняем как «горячие точки»).
_HEATMAP_EVENTS = ("cursor_track",) + _CLICK_EVENTS


def _avg_time_seconds(db: Session, since: datetime | None = None) -> float:
    """
    Среднее время пребывания на странице (секунды) по событиям time_spent.

    Если задан since — учитываются только события не старше этого момента.
    """
    stmt = select(func.avg(BehaviorMetric.duration_ms)).where(
        BehaviorMetric.event_type == "time_spent",
        BehaviorMetric.duration_ms.is_not(None),
    )
    if since is not None:
        stmt = stmt.where(BehaviorMetric.created_at >= since)
    avg_ms = db.scalar(stmt) or 0
    return round(float(avg_ms) / 1000.0, 1)


@router.get(
    "/summary",
    response_model=AnalyticsSummary,
    summary="Сводная статистика поведения",
)
def get_summary(
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> AnalyticsSummary:
    """
    Возвращает сводную статистику: число сессий, просмотров, кликов,
    отправок формы и среднее время пребывания на странице.
    """
    total_events = db.scalar(select(func.count()).select_from(BehaviorMetric)) or 0
    sessions = (
        db.scalar(select(func.count(distinct(BehaviorMetric.session_id)))) or 0
    )

    def _count(event_type: str) -> int:
        return (
            db.scalar(
                select(func.count())
                .select_from(BehaviorMetric)
                .where(BehaviorMetric.event_type == event_type)
            )
            or 0
        )

    page_views = _count("page_view")
    clicks = (
        db.scalar(
            select(func.count())
            .select_from(BehaviorMetric)
            .where(BehaviorMetric.event_type.in_(_CLICK_EVENTS))
        )
        or 0
    )
    form_submits = _count("form_submit")

    # Среднее время пребывания (мс → секунды).
    avg_time_seconds = _avg_time_seconds(db)

    # Среднее время за сутки / неделю / месяц (скользящие периоды).
    now = datetime.now(timezone.utc)
    avg_time_day_seconds = _avg_time_seconds(db, now - timedelta(days=1))
    avg_time_week_seconds = _avg_time_seconds(db, now - timedelta(days=7))
    avg_time_month_seconds = _avg_time_seconds(db, now - timedelta(days=30))

    return AnalyticsSummary(
        total_events=total_events,
        sessions=sessions,
        page_views=page_views,
        clicks=clicks,
        form_submits=form_submits,
        avg_time_seconds=avg_time_seconds,
        avg_time_day_seconds=avg_time_day_seconds,
        avg_time_week_seconds=avg_time_week_seconds,
        avg_time_month_seconds=avg_time_month_seconds,
    )


@router.get(
    "/pages",
    response_model=list[PageStat],
    summary="Статистика по страницам",
)
def get_pages(
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> list[PageStat]:
    """Возвращает статистику просмотров, кликов и среднего времени по страницам."""
    stmt = (
        select(
            BehaviorMetric.page,
            func.count().label("total"),
        )
        .group_by(BehaviorMetric.page)
        .order_by(func.count().desc())
        .limit(50)
    )
    rows = db.execute(stmt).all()

    result: list[PageStat] = []
    for page, _total in rows:
        views = (
            db.scalar(
                select(func.count())
                .select_from(BehaviorMetric)
                .where(
                    BehaviorMetric.page == page,
                    BehaviorMetric.event_type == "page_view",
                )
            )
            or 0
        )
        clicks = (
            db.scalar(
                select(func.count())
                .select_from(BehaviorMetric)
                .where(
                    BehaviorMetric.page == page,
                    BehaviorMetric.event_type.in_(_CLICK_EVENTS),
                )
            )
            or 0
        )
        avg_ms = (
            db.scalar(
                select(func.avg(BehaviorMetric.duration_ms)).where(
                    BehaviorMetric.page == page,
                    BehaviorMetric.event_type == "time_spent",
                    BehaviorMetric.duration_ms.is_not(None),
                )
            )
            or 0
        )
        result.append(
            PageStat(
                page=page,
                views=views,
                clicks=clicks,
                avg_time_seconds=round(float(avg_ms) / 1000.0, 1),
            )
        )
    return result


@router.get(
    "/heatmap",
    response_model=HeatmapResponse,
    summary="Данные тепловой карты активности курсора и кликов",
)
def get_heatmap(
    page: str | None = Query(None, description="Фильтр по странице (необязательно)"),
    db: Session = Depends(get_db),
    current: dict = Depends(get_current_admin),
) -> HeatmapResponse:
    """
    Возвращает агрегированные координаты активности для тепловой карты.

    Основной источник — события перемещения курсора (cursor_track), которые
    фиксируются раз в секунду; дополнительно учитываются клики, чтобы на карте
    сохранялись «горячие точки» нажатий. Координаты хранятся в процентах от
    размеров окна (0–100), поэтому карта не зависит от разрешения экрана.
    """
    stmt = (
        select(
            BehaviorMetric.x,
            BehaviorMetric.y,
            func.count().label("cnt"),
        )
        .where(
            BehaviorMetric.x.is_not(None),
            BehaviorMetric.y.is_not(None),
            BehaviorMetric.event_type.in_(_HEATMAP_EVENTS),
        )
        .group_by(BehaviorMetric.x, BehaviorMetric.y)
        .order_by(func.count().desc())
        .limit(5000)
    )
    if page:
        stmt = stmt.where(BehaviorMetric.page == page)

    rows = db.execute(stmt).all()
    points = [
        HeatmapPoint(x=int(x), y=int(y), count=int(cnt)) for x, y, cnt in rows
    ]
    total = sum(p.count for p in points)
    return HeatmapResponse(points=points, total_points=total)
