# Инфраструктура проекта (Docker)

Контейнерная инфраструктура для сайта обработки заказов, развёрнутая на VPS.

## Состав инфраструктуры (`docker-compose.yml`)

| Сервис | Образ | Назначение | Наружу |
|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | Точка входа: Frontend, `/api/` → Backend, `/pgadmin/` → pgAdmin | 80, 443 |
| `postgres` | `postgres:16-alpine` | База данных | ❌ (только внутренняя сеть) |
| `pgadmin` | `dpage/pgadmin4:8` | Веб-админка PostgreSQL через `/pgadmin/` | ❌ (только через nginx) |
| `registry` | `registry:2` | Локальный реестр образов (htpasswd + HTTPS) | `${REGISTRY_PORT}` (5000) |
| `watchtower` | `nickfedor/watchtower:1.24.2` | Автообновление помеченных контейнеров | ❌ |
| `certbot` | `certbot/certbot:latest` | Выпуск/продление сертификатов Let's Encrypt (профиль `certbot`) | ❌ |
| `backend` | _(закомментирован)_ | Будущий Backend, код в `./backend` | ❌ (через nginx `/api/`) |

Все сервисы объединены внутренней сетью `app-network`. Секреты — только в `.env`.

### Сетевая модель
- Наружу публикуются **только** 80/443 (nginx) и 5000 (registry, нужен для внешнего `docker login`).
- PostgreSQL и pgAdmin наружу **не** опубликованы.
- Сайт и Registry используют **один домен** `${DOMAIN}` на разных портах:
  - сайт — `https://${DOMAIN}/`
  - реестр — `https://${DOMAIN}:5000/`
  TLS-сертификат один: Let's Encrypt выдаёт его для домена, порт в сертификате не участвует.

## Переменные окружения
Заполните `.env` на основе `.env.example`:
`DOMAIN`, `ACME_EMAIL`, `POSTGRES_USER/PASSWORD/DB`, `PGADMIN_DEFAULT_EMAIL/PASSWORD`,
`NGINX_CONF_PROFILE`, `REGISTRY_PORT`, `WATCHTOWER_POLL_INTERVAL`.

## Порядок первого запуска (на VPS)

1. **Копия .env**
   ```bash
   cp .env.example .env && nano .env   # заполнить DOMAIN, ACME_EMAIL и пароли
   ```
   Убедитесь, что DNS A-запись `${DOMAIN}` указывает на IP VPS, а порты 80/443/5000 открыты.

2. **Bootstrap-режим** (Nginx без TLS, чтобы прошёл ACME challenge)
   В `.env`: `NGINX_CONF_PROFILE=bootstrap`. Запустить nginx и БД:
   ```bash
   docker compose up -d nginx postgres pgadmin
   ```

3. **Выпуск сертификата Let's Encrypt**
   ```bash
   chmod +x scripts/*.sh
   ./scripts/get-cert.sh
   ```
   Certbot работает внутри контейнера через общий volume `certbot_webroot`;
   готовые файлы кладутся в `./nginx/certs/fullchain.pem` и `privkey.pem`.
   Никакого ручного копирования или доступа к содержимому volume с хоста не требуется.

4. **Переход в production (HTTPS)**
   В `.env`: `NGINX_CONF_PROFILE=production`. Пересоздать nginx и поднять registry:
   ```bash
   docker compose up -d --force-recreate nginx registry
   docker compose up -d watchtower
   ```

5. **Доступ к Registry** (с рабочего компьютера)
   ```bash
   docker login ${DOMAIN}:5000                 # учётные данные из ./auth/htpasswd
   docker tag my-app ${DOMAIN}:5000/my-app:latest
   docker push ${DOMAIN}:5000/my-app:latest
   ```

## Примечания

- **Watchtower.** Оригинальный `containrrr/watchtower` архивирован; используется активно
  поддерживаемый форк `nickfedor/watchtower` (совместим по переменным `WATCHTOWER_*` и
  лейблам). Перед запуском сверьте актуальную версию тега на Docker Hub.
- **Backend ещё не создан.** Сейчас это закомментированный пример в `docker-compose.yml`.
  Nginx проксирует `/api/` со **срезанием** префикса `/api/` (клиент `/api/orders` →
  backend получает `/orders`). Код будущего Backend'а — в каталоге `./backend`.
- **Frontend ещё не создан.** Раскомментируйте volume `./frontend/dist` у nginx, когда
  появится сборка фронтенда.
- **Продление сертификата Let's Encrypt.** Настроено на VPS через cron:
  ```
  17 3 * * * root cd /opt/order-processing && bash /opt/order-processing/scripts/renew-cert.sh >> /var/log/order-processing-cert-renew.log 2>&1
  ```
  Ежедневный запуск в 03:17 по времени сервера. Скрипт проверяет, действительно ли
  сертификат обновился, и только в этом случае перезагружает Nginx и перезапускает Registry.
  Настройка cron выполняется вручную на VPS (не клонируется из репозитория автоматически).
  Убедитесь, что порт 80 открыт для работы ACME challenge (HTTP-01) и получения сертификатов.
- **Домен.** Настроен DuckDNS для динамического IP. HTTPS Let's Encrypt и автоматическое
  продление сертификатов уже работают.
