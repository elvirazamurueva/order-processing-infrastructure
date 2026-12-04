"""
Модуль подключения к базе данных PostgreSQL через SQLAlchemy.

Использует существующую БД из docker-compose.yml. Никаких миграций
или создания базы не выполняет — только устанавливает соединение и
предоставляет сессию для CRUD-операций.
"""

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from core.config import settings

# Движок SQLAlchemy для подключения к PostgreSQL.
engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
    echo=False,
)

# Фабрика сессий для работы с БД.
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Базовый класс для всех ORM-моделей."""
    pass


def get_db():
    """
    Зависимость FastAPI: предоставляет сессию БД на время обработки запроса.

    Гарантирует закрытие соединения после завершения запроса.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
