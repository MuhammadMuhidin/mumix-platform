.DEFAULT_GOAL := help
.PHONY: help config build dev start-dev status logs stop test
help:
	@printf '%s\n' 'Mumix Order (development only)' 'make config | dev | status | logs | stop | test'
config:
	python3 infra/configure.py
build: config
	bash ../../infra/scanner/manage.sh build
	bash infra/local.sh --profile provision build postgres minio migrate frontend
dev: build
	$(MAKE) start-dev
start-dev:
	bash ../../infra/scanner/manage.sh start-dev
	bash infra/local.sh up -d --wait --wait-timeout 420 postgres minio
	bash infra/local.sh --profile provision run --rm -T postgres-init
	bash infra/local.sh exec -T postgres sh -s -- order-dev-postgres order order_migrator MIGRATOR_PASSWORD order_control CONTROL_PASSWORD order_tenant TENANT_PASSWORD < ../../infra/docker/verify-postgres-roles.sh
	bash infra/local.sh --profile provision run --rm -T migrate
	bash infra/local.sh --profile provision run --rm -T storage-init
	bash infra/local.sh up -d --no-build --wait frontend
status:
	bash infra/local.sh ps
logs:
	bash infra/local.sh logs --tail=100
stop:
	bash infra/local.sh stop
test:
	bash infra/local.sh --profile provision build postgres minio
	npm run lint
	npm run typecheck
	npm run test:unit
	bash tests/integration/run.sh
	npm run build
