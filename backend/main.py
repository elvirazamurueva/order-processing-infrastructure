"""
Главный модуль FastAPI-приложения (Backend).

Подключает все API-маршруты и создаёт таблицы БД при первом запуске.
Backend работает внутри Docker-сети `app-network` и использует
существующую PostgreSQL из docker-compose.yml.
"""

from fastapi import FastAPI

from core.database import Base, engine
from routers.admin_settings import router as admin_settings_router
from routers.analytics import router as analytics_router
from routers.applications import router as applications_router
from routers.auth import router as auth_router
from routers.behavior_metrics import router as behavior_metrics_router

# Создаётся приложение FastAPI с метаданными для документированиия (Swagger /docs).
app = FastAPI(
    title="VPh04 — Обработка заказов",
    description=(
        "Backend-сервис для сайта обработки заказов от покупателей. "
        "Предоставляет REST API для работы с заявками, метриками поведения "
        "и настройками администратора."
    ),
    version="1.0.0",
)


# При первом запуске создаёт отсутствующие таблицы и добавляет новые столбцы
# в существующие таблицы (без потери данных).
@app.on_event("startup")
def on_startup() -> None:
    """Инициализирует структуру БД и применяет миграции."""
    # Импортируем модели, чтобы SQLAlchemy знал о них при создании схем.
    import models.admin  # noqa: F401
    import models.admin_setting  # noqa: F401
    import models.application  # noqa: F401
    import models.behavior_metric  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Применяем безопасную миграцию: добавляет новые nullable-столбцы,
    # если их нет в существующей таблице applications.
    import core.migrations  # noqa: F401
    core.migrations.apply(engine)


# Подключаем маршрутизаторы.
# Все роуты доступны через общий префикс /api — его режет Nginx при проксировании.
app.include_router(auth_router, prefix="/api")
app.include_router(applications_router, prefix="/api")
app.include_router(behavior_metrics_router, prefix="/api")
app.include_router(admin_settings_router, prefix="/api")
app.include_router(analytics_router, prefix="/api")


@app.get("/health", tags=["Сервис"])
def health_check() -> dict[str, str]:
    """Проверка работоспособности Backend-сервиса."""
    return {"status": "ok"}
