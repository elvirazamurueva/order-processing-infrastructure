"""
Безопасная миграция таблицы applications — добавление новых nullable-столбцов.

Не пересоздаёт таблицу и не удаляет существующие данные.
Для PostgreSQL: ALTER TABLE ... ADD COLUMN IF NOT EXISTS — полностью
идемпотентная операция; при повторном запуске ничего не происходит.
"""

from sqlalchemy import inspect, text

# Словарь новых столбцов: имя -> (тип, nullable)
# Порядок совпадает с order в модели Application.
_NEW_COLUMNS: dict[str, tuple[str, bool]] = {
    "client_surname": ("VARCHAR(100)", True),
    "client_patronymic": ("VARCHAR(100)", True),
    "company_name": ("VARCHAR(150)", True),
    "business_niche": ("VARCHAR(150)", True),
    "company_size": ("VARCHAR(50)", True),
    "task_volume": ("TEXT", True),
    "client_role": ("VARCHAR(30)", True),
    "budget": ("VARCHAR(50)", True),
    "desired_deadline": ("VARCHAR(100)", True),
    "preferred_contact_method": ("VARCHAR(50)", True),
    "preferred_contact_time": ("VARCHAR(100)", True),
}

_TABLE_NAME = "applications"


def apply(engine) -> None:
    """
    Добавляет отсутствующие столбцы в таблицу applications.

    Использует SQLAlchemy inspector для проверки и raw SQL для ALTER,
    чтобы не зависеть от ORM и гарантировать совместимость с любой схемой.
    """
    insp = inspect(engine)
    existing = {col["name"] for col in insp.get_columns(_TABLE_NAME)}

    with engine.connect() as conn:
        for col_name, (col_type, nullable) in _NEW_COLUMNS.items():
            if col_name not in existing:
                null_clause = "NULL" if nullable else "NOT NULL"
                sql = text(
                    f"ALTER TABLE {_TABLE_NAME} "
                    f"ADD COLUMN {col_name} {col_type} {null_clause}"
                )
                conn.execute(sql)
        conn.commit()
