.PHONY: deploy update

deploy:
	@bash infra/deploy/vps.sh deploy

update:
	@bash infra/deploy/vps.sh update

.PHONY: security security-preflight security-sast security-sca security-secret security-config security-container security-dast security-sbom security-status
security: security-secret security-sast security-sca security-config

security-preflight:
	@bash infra/security/scan.sh preflight

security-sast:
	@bash infra/security/scan.sh sast
security-sca:
	@bash infra/security/scan.sh sca
security-secret:
	@bash infra/security/scan.sh secret
security-config:
	@bash infra/security/scan.sh config
security-container:
	@bash infra/security/scan.sh container
security-dast:
	@bash infra/security/scan.sh dast
security-sbom:
	@bash infra/security/scan.sh sbom
security-status:
	@docker compose ps
	@docker compose logs --no-color --since 15m auth-service order-service invitation-service media-service media-worker | grep -Ei 'login rejected|session revoked|rate limiter|customer.*(created|activated|deactivated|reset)|order assigned|theme availability changed|media worker error|media job failed' || true
