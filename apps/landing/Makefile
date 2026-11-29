.PHONY: deploy update
deploy:
	@docker network inspect proxy >/dev/null 2>&1 || docker network create proxy
	@docker compose config --quiet
	@docker compose build frontend
	@docker compose up -d --wait --no-build

update:
	@git pull --ff-only
	@$(MAKE) deploy
