"""
Автоматическая приоритизация заявок.

Приоритет рассчитывается по характеристикам заказчика и заказа:
  - бюджет заявки;
  - роль клиента (руководитель / сотрудник);
  - размер компании;
  - срочность желаемого срока (эвристика по тексту);
  - детализация объёма задачи;
  - предпочтительный способ связи.

Результат: числовой балл 0–100 и категория:
  "hot"  — высокий приоритет (>= 60);
  "warm" — средний приоритет (30–59);
  "cold" — низкий приоритет (< 30).
"""

from __future__ import annotations

import re

# Пороговые значения для категорий приоритета.
HOT_THRESHOLD = 60
WARM_THRESHOLD = 30

# Ключевые слова, указывающие на срочность заказа.
_URGENT_MARKERS = (
    "срочно",
    "срочн",
    "как можно скорее",
    "asap",
    "сегодня",
    "завтра",
    "неделя",
    "неделю",
    "до конца месяца",
    "горит",
)


def _parse_budget(value: str | None) -> int:
    """
    Извлекает числовую сумму бюджета из строки вида «100 000 ₽».

    Возвращает 0, если сумму распознать не удалось.
    """
    if not value:
        return 0
    digits = re.sub(r"[^\d]", "", value)
    return int(digits) if digits else 0


def _budget_score(amount: int) -> int:
    """Балл за бюджет заявки (0–30)."""
    if amount >= 300_000:
        return 30
    if amount >= 150_000:
        return 22
    if amount >= 50_000:
        return 12
    if amount > 0:
        return 5
    return 0


def _role_score(role: str | None) -> int:
    """Балл за роль клиента: руководитель — горячий лид."""
    if role == "manager":
        return 15
    if role == "employee":
        return 5
    return 0


def _company_size_score(size: str | None) -> int:
    """Балл за размер компании клиента."""
    mapping = {
        "201+": 15,
        "51-200": 10,
        "11-50": 5,
        "1-10": 2,
    }
    return mapping.get(size or "", 0)


def _deadline_score(deadline: str | None) -> int:
    """Балл за срочность желаемого срока (эвристика по тексту)."""
    if not deadline:
        return 0
    low = deadline.lower()
    return 12 if any(marker in low for marker in _URGENT_MARKERS) else 0


def _volume_score(volume: str | None) -> int:
    """Балл за детализацию объёма задачи (чем подробнее — тем яснее заказ)."""
    if not volume:
        return 0
    length = len(volume.strip())
    if length >= 100:
        return 8
    if length >= 30:
        return 4
    return 0


def _contact_score(method: str | None) -> int:
    """Балл за предпочтительный способ связи (телефон — самый «горячий»)."""
    if method == "phone":
        return 5
    if method == "messenger":
        return 3
    if method == "email":
        return 1
    return 0


def calculate_priority(
    *,
    budget: str | None = None,
    client_role: str | None = None,
    company_size: str | None = None,
    desired_deadline: str | None = None,
    task_volume: str | None = None,
    preferred_contact_method: str | None = None,
) -> tuple[int, str]:
    """
    Рассчитывает приоритет заявки.

    Возвращает кортеж (балл 0–100, категория "hot"/"warm"/"cold").
    """
    score = 0
    score += _budget_score(_parse_budget(budget))
    score += _role_score(client_role)
    score += _company_size_score(company_size)
    score += _deadline_score(desired_deadline)
    score += _volume_score(task_volume)
    score += _contact_score(preferred_contact_method)

    # Ограничиваем итог диапазоном 0–100.
    score = max(0, min(100, score))

    if score >= HOT_THRESHOLD:
        label = "hot"
    elif score >= WARM_THRESHOLD:
        label = "warm"
    else:
        label = "cold"

    return score, label
