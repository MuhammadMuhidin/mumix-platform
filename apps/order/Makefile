.DEFAULT_GOAL := help
.PHONY: help config dev status logs stop test
help:
	@printf '%s\n' 'Mumix Order (development only)' 'make config | dev | status | logs | stop | test'
config:
	python3 infra/configure.py
dev: config
	bash infra/local.sh --profile provision build migrate frontend scanner
	bash infra/local.sh up -d --wait --wait-timeout 420 postgres minio scanner
	bash infra/local.sh --profile provision run --rm -T postgres-init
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
	npm run lint
	npm run typecheck
	npm run test:unit
	bash tests/integration/run.sh
	npm run build
