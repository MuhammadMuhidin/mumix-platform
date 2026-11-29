.DEFAULT_GOAL := help
export PRODUCT

.PHONY: help config status verify build deploy update restart rollback admin logs images
help:
	@printf '%s\n' 'make <config|status|verify|build|deploy|update|restart|rollback> PRODUCT=<landing|wedding|cash>'

config status verify build deploy update restart rollback admin logs images:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"
