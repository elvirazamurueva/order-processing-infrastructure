#!/bin/bash
# =============================================================================
# scripts/renew-cert.sh
# Продление TLS-сертификата Let's Encrypt (запускается вручную или из cron/timer).
# -----------------------------------------------------------------------------
# Логика разделения ответственности:
#   1) ВНУТРИ контейнера certbot:
#        - `certbot renew` продлевает сертификат, если срок подходит (обычно за
#          30 дней до истечения), иначе завершается без изменений;
#        - --deploy-hook копирует актуальные fullchain.pem / privkey.pem в
#          ./nginx/certs (смонтирован как /nginx-certs). Если сертификат
#          реально обновился, создаётся маркер-файл .certificate-renewed,
#          который сигнализирует хосту о необходимости перезагрузки сервисов.
#   2) НА ХОСТЕ (этот скрипт, ПОСЛЕ успешного завершения контейнера):
#        - Проверяется наличие маркера ./nginx/certs/.certificate-renewed.
#        - Если маркер есть — reload Nginx (`nginx -s reload`) и restart
#          Registry (registry:2 перечитывает TLS-файлы только при старте).
#        - Если маркера нет — ничего не перезапускаем и информируем.
#        Перезагрузка/перезапуск выполняются здесь, а не внутри контейнера:
#        у контейнера certbot нет доступа к docker.sock хоста.
#
# Ошибки НЕ скрываются: set -euo pipefail прерывает выполнение при сбое
# certbot, копирования, reload или рестарта. Никаких `|| true` нет.
# =============================================================================
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
    echo "ОШИБКА: не найден .env. Скопируйте .env.example в .env и заполните DOMAIN." >&2
    exit 1
fi

# Извлечь из .env только DOMAIN (пароли не читаются и не выводятся).
DOMAIN="$(grep -E '^DOMAIN=' .env | head -n1 | cut -d= -f2- | tr -d '"')"

if [ -z "${DOMAIN}" ]; then
    echo "ОШИБКА: DOMAIN должен быть заполнен в .env." >&2
    exit 1
fi

echo ">> Продление сертификата для: ${DOMAIN}"

# --- Шаг 0. Удаление старого маркера ---
# Перед каждым запуском certbot сбрасываем маркер. Если сертификат реально
# обновится, deploy-hook создаст его заново. Если обновлений не было —
# маркера не будет, и перезапуск не потребуется.
rm -f nginx/certs/.certificate-renewed

# --- Шаг 1. Внутри контейнера: продление + копирование файлов в ./nginx/certs ---
# Команда завершается ошибкой (и останавливает скрипт), если certbot или cp упали.
docker compose run --rm certbot renew \
    --deploy-hook "cp /etc/letsencrypt/live/${DOMAIN}/fullchain.pem /nginx-certs/fullchain.pem && cp /etc/letsencrypt/live/${DOMAIN}/privkey.pem /nginx-certs/privkey.pem && chmod 644 /nginx-certs/fullchain.pem && chmod 600 /nginx-certs/privkey.pem && touch /nginx-certs/.certificate-renewed"

# --- Шаг 2. На хосте: проверить, требовалось ли обновление ---
# Certbot завершил работу. Проверяем, создал ли deploy-hook маркер.
if [ -f nginx/certs/.certificate-renewed ]; then
    echo ">> Сертификат обновлён. Применяем новые файлы."

    echo ">> Перезагружаю конфигурацию Nginx ..."
    docker compose exec -T nginx nginx -s reload

    echo ">> Перезапускаю Registry (он не перечитывает сертификаты на лету) ..."
    docker compose restart registry

    echo ">> ГОТОВО: сертификат продлён, Nginx перезапущен, Registry перезапущен."
else
    echo ">> Сертификат ещё не нуждался в обновлении. Nginx и Registry не перезапускаются."
fi
