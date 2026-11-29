#!/bin/bash
# =============================================================================
# scripts/get-cert.sh
# Выпуск TLS-сертификата Let's Encrypt для домена ${DOMAIN} (HTTP-01 challenge).
# -----------------------------------------------------------------------------
# ЗАПУСКАЕТСЯ ВРУЧНУЮ на VPS. Автоматически ничего не выполняется.
# Сертификаты сохраняются в ./nginx/certs/ — каталог, который bind-смонтирован
# в контейнеры nginx и registry (см. docker-compose.yml).
#
# Как это работает:
#   - Certbot работает ВНУТРИ контейнера certbot (официальный образ
#     certbot/certbot из docker-compose.yml, профиль "certbot").
#   - ACME-токены пишутся в общий docker volume certbot_webroot; Nginx раздаёт
#     его по /.well-known/acme-challenge/. Доступ к содержимому volume с хоста
#     НЕ требуется и нигде не используется.
#   - Готовые fullchain.pem / privkey.pem копируются в ./nginx/certs через
#     --deploy-hook ВНУТРИ контейнера (каталог смонтирован в /nginx-certs).
#   - Состояние certbot (аккаунт, live-сертификаты, конфиг продления) хранится
#     в named volume certbot_data — он переживает пересоздание контейнера.
#
# Предварительные требования:
#   1) .env заполнен (DOMAIN, ACME_EMAIL), NGINX_CONF_PROFILE=bootstrap
#   2) Запущены сервисы: docker compose up -d nginx
#      (bootstrap-режим: Nginx слушает только :80 и отдаёт ACME challenge)
# =============================================================================
set -euo pipefail

# Перейти в корень проекта (каталог, где лежит docker-compose.yml).
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
    echo "ОШИБКА: не найден .env. Скопируйте .env.example в .env и заполните DOMAIN и ACME_EMAIL." >&2
    exit 1
fi

# Извлечь из .env только DOMAIN и ACME_EMAIL (пароли не выводятся и не используются).
DOMAIN="$(grep -E '^DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '"')"
ACME_EMAIL="$(grep -E '^ACME_EMAIL=' .env | head -n1 | cut -d= -f2- | tr -d '"')"

if [ -z "${DOMAIN}" ] || [ -z "${ACME_EMAIL}" ]; then
    echo "ОШИБКА: DOMAIN и ACME_EMAIL должны быть заполнены в .env." >&2
    exit 1
fi

echo ">> Выпуск сертификата Let's Encrypt для: ${DOMAIN}"

mkdir -p nginx/certs

# Выпуск сертификата. deploy-hook срабатывает ВНУТРИ контейнера certbot
# и кладёт файлы в ./nginx/certs (смонтирован как /nginx-certs).
# Тот же hook сохраняется в конфиг продления и отработает при ./scripts/renew-cert.sh.
docker compose run --rm certbot certonly \
    --webroot \
    -w /var/www/certbot \
    --email "${ACME_EMAIL}" \
    --agree-tos --no-eff-email \
    --domain "${DOMAIN}" \
    --deploy-hook "cp /etc/letsencrypt/live/${DOMAIN}/fullchain.pem /nginx-certs/fullchain.pem && cp /etc/letsencrypt/live/${DOMAIN}/privkey.pem /nginx-certs/privkey.pem && chmod 644 /nginx-certs/fullchain.pem && chmod 600 /nginx-certs/privkey.pem"

echo
echo ">> ГОТОВО: ./nginx/certs/fullchain.pem и ./nginx/certs/privkey.pem"
echo ">> Дальше: в .env установите NGINX_CONF_PROFILE=production и выполните:"
echo "   docker compose up -d --force-recreate nginx registry"
