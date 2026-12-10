#!/bin/sh
set -eu
# Source only the operator-owned, mode 0600 local configuration.
unset SMTP_OUTBOX_KEY
. ./.local/stack.env
case "$1" in
 migrate|operator)
 export MIGRATION_DATABASE_URL="postgresql://cash_migrator:$MIGRATOR_PASSWORD@127.0.0.1:$PG_PORT/cash"
 ;;
 runtime|test) ;;
 *) exit 2 ;;
esac
export CONTROL_DATABASE_URL="postgresql://cash_control:$CONTROL_PASSWORD@127.0.0.1:$PG_PORT/cash"
export TENANT_DATABASE_URL="postgresql://cash_tenant:$TENANT_PASSWORD@127.0.0.1:$PG_PORT/cash"
export PUBLIC_DATABASE_URL="postgresql://cash_public:$PUBLIC_PASSWORD@127.0.0.1:$PG_PORT/cash"
export STORAGE_ENDPOINT="http://127.0.0.1:$S3_PORT" RATE_KEY STORAGE_ACCESS_KEY STORAGE_SECRET_KEY STORAGE_BUCKET APP_ORIGIN
export CLAMAV_HOST=127.0.0.1 CLAMAV_PORT=53310
export TRUST_PROXY_IP WHATSAPP_NUMBER
unset SMTP_HOST SMTP_PORT SMTP_SECURE SMTP_REQUIRE_TLS SMTP_USER SMTP_PASSWORD SMTP_FROM_EMAIL
if [ "$1" = runtime ] || [ "$1" = test ]; then
 SMTP_OUTBOX_KEY=${SMTP_OUTBOX_KEY:-$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')}
 export SMTP_OUTBOX_KEY
fi
if [ "$1" = test ]; then
 export TEST_DATABASE_URL="postgresql://cash_migrator:$MIGRATOR_PASSWORD@127.0.0.1:$PG_PORT/cash"
 export TEST_FIXTURES=synthetic-local
fi
shift
exec "$@"
