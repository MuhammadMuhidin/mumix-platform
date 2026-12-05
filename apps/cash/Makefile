COMPOSE = COMPOSE_PROJECT_NAME=cash-dev docker compose -p cash-dev --env-file .local/stack.env -f docker-compose.yml -f docker-compose.dev.yml
.local/stack.env:
	node scripts/dev-env.mjs
services: .local/stack.env
	$(COMPOSE) build scanner
	$(COMPOSE) up -d --no-build --wait postgres minio scanner
	$(COMPOSE) run --rm storage-init
migrate: services
	sh infra/local.sh migrate npm run db:migrate
dev: migrate
	sh infra/local.sh runtime npm run dev
build:
	bash infra/build.sh
test: migrate
	python3 -m unittest discover -s tests/ops
	npm run lint
	npm run typecheck
	npm run test:unit
	sh infra/local.sh test npm run test:integration
	sh infra/local.sh test npm run test:security
	npm run build
	sh infra/local.sh test npm run test:e2e
.PHONY: services migrate dev build test

deploy update status logs backup restore rollback:
	python3 infra/ops.py $@
security: build
	bash infra/security.sh
.PHONY: deploy update status logs backup restore rollback security
