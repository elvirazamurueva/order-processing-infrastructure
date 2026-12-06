# Инфраструктура и приложение — Обработка заказов

Контейнерная инфраструктура для сайта обработки заказов от покупателей, развёрнутая на VPS.

## Адрес сайта

| Страница | URL |
|---|---|
| Клиентская | `https://zhil-byl-ty.duckdns.org/` |
| Админ-панель | `https://zhil-byl-ty.duckdns.org/admin` |
| Swagger API | `https://zhil-byl-ty.duckdns.org/docs` |
| Проверка здоровья | `https://zhil-byl-ty.duckdns.org/health` |
| Docker Registry | `https://zhil-byl-ty.duckdns.org:5000/` |

## Состав инфраструктуры (`docker-compose.yml`)

| Сервис | Образ | Назначение | Наружу |
|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | Точка входа: Frontend SPA, `/api/` → Backend, `/pgadmin/` → pgAdmin | 80, 443 |
| `postgres` | `postgres:16-alpine` | База данных (PostgreSQL 16) | ❌ (только внутренняя сеть) |
| `backend` | `build: ./backend` | FastAPI-приложение, REST API | ❌ (через nginx `/api/`, порт 8001 только на loopback) |
| `pgadmin` | `dpage/pgadmin4:8` | Веб-админка PostgreSQL через `/pgadmin/` | ❌ (только через nginx) |
| `registry` | `registry:2` | Локальный реестр образов (htpasswd + HTTPS) | `${REGISTRY_PORT}` (5000) |
| `watchtower` | `nickfedor/watchtower:1.24.2` | Автообновление помеченных контейнеров | ❌ |
| `certbot` | `certbot/certbot:latest` | Выпуск/продление сертификатов Let's Encrypt (профиль `certbot`) | ❌ |

Все сервисы объединены внутренней сетью `app-network`. Секреты — только в `.env`.

### Сетевая модель
- Наружу публикуются **только** 80/443 (nginx) и 5000 (registry, нужен для внешнего `docker login`).
- PostgreSQL, Backend и pgAdmin наружу **не** опубликованы.
- Сайт и Registry используют **один домен** `${DOMAIN}` на разных портах:
  - сайт — `https://${DOMAIN}/`
  - реестр — `https://${DOMAIN}:5000/`
  TLS-сертификат один: Let's Encrypt выдаёт его для домена, порт в сертификате не участвует.

## Приложение

### Frontend (SPA, Vite + TypeScript + Tailwind CSS v4)
- **Клиентская страница `/`** — карточки услуг (из Backend), форма заявки с расширенными полями, сбор поведенческих метрик.
- **Админ-панель `/admin`** — требует авторизации через логин/пароль (JWT). При отсутствии администраторов доступна регистрация первого админа. После входа — CRUD-управление услугами через таблицу.
- Сборка из `frontend/dist`, монтируется в Nginx через bind-mount.
- Сборка: `cd frontend && npm run build` (результат в `dist/`, не хранится в git).

### Backend (FastAPI + SQLAlchemy + Pydantic)
- API с префиксом `/api`, доступен только через Nginx. Порт наружу не публикуется.
- **Модели:** `admins` (администраторы, JWT-авторизация), `applications` (заявки), `behavior_metrics` (метрики поведения), `admin_settings` (настройки/услуги).
- **Идемпотентная миграция:** при старте добавляет новые nullable-столбцы в существующие таблицы без потери данных.

#### API-эндпоинты

| Метод | Путь | Назначение |
|---|---|---|
| `POST` | `/api/auth/register` | Регистрация первого администратора (открыта только при отсутствии администраторов) |
| `POST` | `/api/auth/login` | Вход, выдача JWT-токена |
| `GET` | `/api/auth/check` | Проверка наличия администраторов |
| `GET` | `/api/auth/me` | Данные текущего администратора (требует JWT) |
| `POST` | `/api/applications` | Создать заявку |
| `POST` | `/api/behavior-metrics` | Записать событие метрик |
| `GET` | `/api/admin-settings` | Список настроек (услуг) |
| `GET` | `/api/admin-settings/{id}` | Настройка по ID |
| `GET` | `/api/admin-settings/by-key/{key}` | Настройка по ключу |
| `PATCH` | `/api/admin-settings/{id}` | Обновить настройку (требует JWT) |
| `DELETE` | `/api/admin-settings/{id}` | Удалить настройку (требует JWT) |
| `GET` | `/health` | Проверка здоровья Backend |

Swagger-документация доступна по `/docs` (через Nginx → Backend).

### Авторизация админ-панели (JWT)

Админ-панель `/admin` защищена JWT-авторизацией.

**Пароль хэшируется алгоритмом bcrypt** (через passlib), никогда не хранится в открытом виде.
**JWT-токен подписывается алгоритмом HS256** с секретным ключом из переменной `JWT_SECRET_KEY`.
**Регистрация первого администратора** разрешена только при отсутствии администраторов в базе;
после создания первого аккаунта публичная регистрация автоматически закрывается.
Защита от одновременных запросов на регистрацию обеспечивается блокировкой PostgreSQL (`pg_advisory_xact_lock`).

#### Создание первого администратора
1. Откройте `https://${DOMAIN}/admin`.
2. Если администраторов ещё нет, отобразится форма регистрации.
3. Укажите логин (мин. 3 символа) и пароль (мин. 6 символов).
4. После создания учётной записи откроется панель управления услугами.

#### Вход и выход
- Введите логин и пароль на странице `/admin`.
- JWT-токен сохраняется в `sessionStorage` браузера и передаётся в заголовке `Authorization: Bearer <token>`.
- Кнопка **«Выйти»** удаляет токен и возвращает форму входа.
- При истечении или недействительности токена пользователь автоматически перенаправляется на страницу входа.

#### Защищённые эндпоинты
`POST`, `PATCH` и `DELETE /api/admin-settings` требуют валидный JWT-токен.
`GET /api/admin-settings` открыт — клиентская страница загружает список услуг без авторизации.

### Кеширование статики (важно при обновлении Frontend)
Nginx настроен так, что `index.html` отдаётся с заголовками `Cache-Control: no-cache,
no-store, must-revalidate`, а файлы из `/assets/` (со шестнадцатеричными хэшами в именах,
генерируемыми Vite) — с `Cache-Control: public, max-age=31536000, immutable`.

Это гарантирует, что после пересборки Frontend браузер всегда забирает свежий `index.html`,
который ссылается на новые JS/CSS-файлы.

**Если после обновления браузер всё ещё показывает старый интерфейс** — сделайте
принудительную перезагрузку страницы (Ctrl+Shift+R / Cmd+Shift+R), чтобы сбросить
локальный кеш браузера, накопленный до включения заголовков кеширования.

### Переменные окружения
Заполните `.env` на основе `.env.example`:
`DOMAIN`, `ACME_EMAIL`, `POSTGRES_USER/PASSWORD/DB`, `PGADMIN_DEFAULT_EMAIL/PASSWORD`,
`NGINX_CONF_PROFILE`, `REGISTRY_PORT`, `WATCHTOWER_POLL_INTERVAL`,
`JWT_SECRET_KEY`.

#### Переменная JWT_SECRET_KEY
Секретный ключ для подписи JWT-токенов авторизации админ-панели.
**Обязательно задайте надёжное случайное значение в продакшене.**
Генерация:
```bash
openssl rand -hex 32
```
Значение по умолчанию (`change-me-in-production`) подходит только для локальной разработки.

## Порядок деплоя на VPS

Проект развёрнут в `/opt/order-processing`. Рабочая ветка — `main`.

1. **Обновить код:**
   ```bash
   cd /opt/order-processing
   git pull --ff-only origin main
   ```

2. **Собрать Frontend** (если Node.js есть на VPS):
   ```bash
   cd frontend && npm ci && npm run build
   ```
   Или скопировать готовую сборку локально:
   ```bash
   scp -r frontend/dist IHOR:/opt/order-processing/frontend/
   ```

3. **Собрать образ Backend, пересобрать Frontend и пересоздать Nginx:**
    ```bash
    cd /opt/order-processing
    docker compose build backend
    docker compose up -d backend
    cd frontend && npm ci && npm run build
    docker compose up -d --force-recreate nginx
    ```

4. **Проверить:**
   ```bash
   docker compose ps
   docker compose logs --tail=30 backend
   curl -k https://zhil-byl-ty.duckdns.org/
   curl -k https://zhil-byl-ty.duckdns.org/admin
   ```

### Предварительные требования (первичный запуск VPS)

1. **Копия .env**
   ```bash
   cp .env.example .env && nano .env   # заполнить DOMAIN, ACME_EMAIL и пароли
   ```
   Убедитесь, что DNS A-запись `${DOMAIN}` указывает на IP VPS, а порты 80/443/5000 открыты.

2. **Создание файла авторизации Docker Registry**
   Registry использует htpasswd-авторизацию. Файл создаётся **до** запуска контейнера:
   ```bash
   mkdir -p auth
   docker run --rm httpd:2.4-alpine htpasswd -Bbn 'ЛОГИН' 'ПАРОЛЬ' > auth/htpasswd
   chmod 600 auth/htpasswd
   ```
   - `ЛОГИН` и `ПАРОЛЬ` задаются пользователем.
   - `htpasswd` сохраняет в файл хэш пароля (bcrypt), а не пароль в открытом виде.
   - Файл `auth/htpasswd` должен существовать до первого `docker compose up registry`.
   - Для добавления пользователей после первоначальной настройки используйте скрипт:
     ```bash
     bash scripts/create-user.sh
     ```
     Он интерактивно запрашивает имя и пароль (ввод пароля скрыт, в аргументы
     команды он не попадает), добавляет пользователя через контейнер
     `httpd:2.4-alpine` с bcrypt (`-B`) и обновляет `auth/htpasswd`, сохраняя
     существующих пользователей. Права на файл устанавливаются `600`.

3. **Bootstrap-режим** (Nginx без TLS, чтобы прошёл ACME challenge)
   В `.env`: `NGINX_CONF_PROFILE=bootstrap`. Запустить nginx и БД:
   ```bash
   docker compose up -d nginx postgres pgadmin
   ```

4. **Выпуск сертификата Let's Encrypt**
   ```bash
   chmod +x scripts/*.sh
   ./scripts/get-cert.sh
   ```
   Certbot работает внутри контейнера через общий volume `certbot_webroot`;
   готовые файлы кладутся в `./nginx/certs/fullchain.pem` и `privkey.pem`.
   Никакого ручного копирования или доступа к содержимому volume с хоста не требуется.

5. **Переход в production (HTTPS)**
   В `.env`: `NGINX_CONF_PROFILE=production`. Пересоздать nginx и поднять registry:
   ```bash
   docker compose up -d --force-recreate nginx registry
   docker compose up -d watchtower
   ```

6. **Доступ к Registry** (с рабочего компьютера)
   ```bash
   docker login ${DOMAIN}:5000                 # логин и пароль — те же, что заданы при создании auth/htpasswd
   docker tag my-app ${DOMAIN}:5000/my-app:latest
   docker push ${DOMAIN}:5000/my-app:latest
   ```

## Примечания

- **Watchtower.** Оригинальный `containrrr/watchtower` архивирован (последний релиз v1.7.1).
  Используется форк `nickfedor/watchtower`, версия `1.24.2` (Docker Hub). Совместим
  с оригиналом по переменным `WATCHTOWER_*` и лейблам `com.centurylinklabs.watchtower.enable`.
  Перед обновлением версии сверяйте актуальные релизы на https://hub.docker.com/r/nickfedor/watchtower/tags .

- **Продление сертификата Let's Encrypt.** Настроено на VPS через cron:
  ```
  17 3 * * * root cd /opt/order-processing && bash /opt/order-processing/scripts/renew-cert.sh >> /var/log/order-processing-cert-renew.log 2>&1
  ```
  Ежедневный запуск в 03:17 по времени сервера. Скрипт проверяет, действительно ли
  сертификат обновился, и только в этом случае перезагружает Nginx и перезапускает Registry.
  Настройка cron выполняется вручную на VPS (не клонируется из репозитория автоматически).
  Убедитесь, что порт 80 открыт для работы ACME challenge (HTTP-01) и получения сертификатов.

- **Домен.** Настроен DuckDNS для динамического IP. HTTPS Let's Encrypt и автоматическое
  продление сертификатов работают.
