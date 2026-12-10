COMPOSE = COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml
.local/stack.env:
	node scripts/dev-env.mjs
services: .local/stack.env
	bash infra/build-dependencies.sh
	bash ../../infra/scanner/manage.sh start-dev
	$(COMPOSE) up -d --wait --wait-timeout 420 postgres minio
	$(COMPOSE) exec -T postgres /usr/local/bin/cash-verify-db-auth
	$(COMPOSE) run --rm storage-init
migrate: services
	sh infra/local.sh migrate npm run db:migrate
dev: migrate
	sh infra/local.sh runtime npm run dev
build:
	bash infra/build.sh
test-static:
	npm run lint
	npm run typecheck
test-unit:
	python3 -m unittest discover -s tests/ops
	npm run test:unit
test-integration:
	sh infra/local.sh test npm run test:integration
	sh infra/local.sh test npm run test:security
test-e2e:
	sh infra/local.sh test npm run test:e2e
test:
	$(MAKE) test-static
	$(MAKE) test-unit
	npm run build
	$(MAKE) migrate
	$(MAKE) test-integration
	$(MAKE) test-e2e
.PHONY: services migrate dev build test test-static test-unit test-integration test-e2e

deploy update status logs rollback:
	bash ../../infra/deploy/product.sh cash $@
backup restore:
	python3 infra/ops.py $@
security: build
	bash infra/security.sh
.PHONY: deploy update status logs backup restore rollback security
