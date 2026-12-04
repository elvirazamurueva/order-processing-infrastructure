# ============================================================================
# Dockerfile для Backend (FastAPI + uvicorn)
# ============================================================================
# Собирает Python-приложение из ./backend и делает его готовым к запуску
# внутри контейнера. docker-compose.yml собирает образ через:
#   build:
#     context: ./backend
#     dockerfile: Dockerfile
# ============================================================================

# --- Базовый образ Python (сlim для минимального размера) ---
FROM python:3.12-slim

# --- Переменные окружения: отключаем буферизацию stdout/stderr ---
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# --- Рабочая директория внутри контейнера ---
WORKDIR /app

# --- Копируем зависимости и устанавливаем их (слой кэшируется до изменения requirements.txt) ---
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# --- Копируем исходный код приложения ---
COPY . .

# --- Порт, на котором uvicorn слушает входящие соединения ---
EXPOSE 8000

# --- Запуск uvicorn: 0.0.0.0 для доступа из Docker-сети, 8000 как в docker-compose.yml ---
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
