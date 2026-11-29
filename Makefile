.DEFAULT_GOAL := help
export PRODUCT

.PHONY: help config status build deploy update restart rollback
help:
	@printf '%s\n' 'make <config|status|build|deploy|update|restart|rollback> PRODUCT=<landing|wedding|cash>'

config status build deploy update restart rollback:
	@bash infra/deploy/product.sh "$${PRODUCT:-}" "$@"
