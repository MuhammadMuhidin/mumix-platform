.PHONY: deploy update

deploy:
	@bash infra/deploy/vps.sh deploy

update:
	@bash infra/deploy/vps.sh update
