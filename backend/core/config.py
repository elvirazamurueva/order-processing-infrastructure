"""
Модуль конфигурации приложения.

Все настройки берутся из переменных окружения, заданных в docker-compose.yml.
Backend НЕ создаёт собственную базу данных — использует существующую PostgreSQL.
"""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Параметры окружения, передаваемые через docker-compose (DATABASE_URL)."""

    # Строка подключения к PostgreSQL вида:
    # postgresql://<user>:<password>@postgres:5432/<db>
    DATABASE_URL: str = "postgresql://postgres:postgres@postgres:5432/orders_db"

    # Секретный ключ для подписи и проверки JWT. ОБЯЗАТЕЛЬНО задать надёжное
    # случайное значение в продакшене через переменную окружения JWT_SECRET_KEY.
    # Значение по умолчанию приведено только для локальной разработки.
    JWT_SECRET_KEY: str = "change-me-in-production"

    # Алгоритм подписи JWT.
    JWT_ALGORITHM: str = "HS256"

    # Время жизни токена доступа (в минутах).
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 120

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
