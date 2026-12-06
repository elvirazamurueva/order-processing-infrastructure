"""
Безопасная идемпотентная миграция схемы БД.

Добавляет новые nullable-столбцы в существующие таблицы без потери данных.
Для PostgreSQL используется ALTER TABLE ... ADD COLUMN — при повторном запуске
столбцы уже существуют, поэтому операция пропускается (проверка через inspector).

Дополнительно заполняет рассчитанный приоритет для заявок, созданных до
появления поля priority.
"""

from sqlalchemy import inspect, text

from core.scoring import calculate_priority

# Новые столбцы по таблицам: имя таблицы -> {имя столбца: тип SQL}.
_NEW_COLUMNS: dict[str, dict[str, str]] = {
    "applications": {
        "client_surname": "VARCHAR(100)",
        "client_patronymic": "VARCHAR(100)",
        "company_name": "VARCHAR(150)",
        "business_niche": "VARCHAR(150)",
        "company_size": "VARCHAR(50)",
        "task_volume": "TEXT",
        "client_role": "VARCHAR(30)",
        "budget": "VARCHAR(50)",
        "desired_deadline": "VARCHAR(100)",
        "preferred_contact_method": "VARCHAR(50)",
        "preferred_contact_time": "VARCHAR(100)",
        "priority": "INTEGER",
        "priority_label": "VARCHAR(20)",
    },
    "behavior_metrics": {
        "x": "INTEGER",
        "y": "INTEGER",
    },
}


def apply(engine) -> None:
    """
    Добавляет отсутствующие столбцы и выполняет безопасные доработки данных.

    Использует SQLAlchemy inspector для проверки существующих столбцов и
    raw SQL для ALTER, чтобы не зависеть от ORM.
    """
    insp = inspect(engine)
    existing_tables = set(insp.get_table_names())

    with engine.connect() as conn:
        for table, columns in _NEW_COLUMNS.items():
            if table not in existing_tables:
                continue
            existing_cols = {col["name"] for col in insp.get_columns(table)}
            for col_name, col_type in columns.items():
                if col_name not in existing_cols:
                    conn.execute(
                        text(
                            f"ALTER TABLE {table} "
                            f"ADD COLUMN {col_name} {col_type} NULL"
                        )
                    )
        conn.commit()

    # Заполняем приоритет для существующих заявок, где он ещё не рассчитан.
    _backfill_priority(engine)


def _backfill_priority(engine) -> None:
    """
    Рассчитывает приоритет для заявок с пустым полем priority.

    Использует те же критерии, что и при создании новой заявки (core.scoring).
    Существующие значения не перезаписываются.
    """
    insp = inspect(engine)
    if "applications" not in set(insp.get_table_names()):
        return

    with engine.connect() as conn:
        rows = conn.execute(
            text(
                "SELECT id, budget, client_role, company_size, desired_deadline, "
                "task_volume, preferred_contact_method "
                "FROM applications WHERE priority IS NULL"
            )
        ).mappings().all()

        for row in rows:
            score, label = calculate_priority(
                budget=row["budget"],
                client_role=row["client_role"],
                company_size=row["company_size"],
                desired_deadline=row["desired_deadline"],
                task_volume=row["task_volume"],
                preferred_contact_method=row["preferred_contact_method"],
            )
            conn.execute(
                text(
                    "UPDATE applications SET priority = :score, "
                    "priority_label = :label WHERE id = :id"
                ),
                {"score": score, "label": label, "id": row["id"]},
            )
        conn.commit()
