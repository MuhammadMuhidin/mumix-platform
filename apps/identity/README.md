# MUMIX Identity

Keycloak 26.8.2 and PostgreSQL 17 run in a separate Compose project. The product and portal clients ship disabled. Enable a client only in disposable staging with a unique random client secret, a unique 256-bit state key and the registered HTTPS callback. Bind local platform admins by the verified issuer and subject. Customer and tenant authentication stays within each product.

The browser flow requires a password plus a configured TOTP or unused recovery code. An account without a TOTP credential is prompted to enroll. After first enrollment, use **Masuk kembali** and enter a fresh TOTP. The relying parties require a signed `amr` claim containing the password and a verified second factor. The enrollment callback alone does not grant a product session. Self-service credential deletion is disabled in the import. Operator MFA reset revokes sessions, removes OTP and recovery credentials and requires re-enrollment. Realm startup import is for an empty database. A running realm needs a separately reviewed configuration change.

## Isolated staging

Run from the repository root on an isolated host with a clean verification checkout and Docker Compose. Leave product SSO flags disabled until the integration being tested is ready. Keep public ingress closed during bootstrap.

```sh
make config PRODUCT=identity
make build PRODUCT=identity
IDENTITY_STAGING_APPROVAL=isolated make admin PRODUCT=identity
IDENTITY_STAGING_APPROVAL=isolated make deploy PRODUCT=identity
make status PRODUCT=identity
make verify PRODUCT=identity
```

Prepare a protected operator through private administrative ingress, verify that the operator can administer the realm with MFA, and delete the temporary master administrator before opening public ingress. Never expose the master realm, admin console, admin REST API, PostgreSQL, or management port 9000. Use the ingress allowlist in [nginx-public.conf](infra/nginx-public.conf) for the public TLS host. If using Nginx Proxy Manager, render those locations into its HTTPS server and remove any generated catch-all upstream. Confirm the active configuration with `nginx -T`. Set `IDENTITY_PROXY_TRUSTED_ADDRESSES` to the exact source IPs observed at Keycloak. The reverse proxy must overwrite forwarded headers and disable access logs on the public Identity server and each product callback route. Verify the public route allowlist from outside the private ingress before enabling clients. The portal requires a separate upstream and explicit routes for `/portal`, `/portal/callback` and `/portal/`.

After deployment, run the read-only local preflight and follow the [staging Booking pilot](docs/pilot-booking.md). It checks loopback port isolation, HTTPS discovery/JWKS and product egress when explicitly requested; it does not prove SSO acceptance.

## Integrasi empat produk

Gunakan [runbook integrasi staging empat produk](docs/all-products-sso.md) untuk diagnostik seluruh egress dan persiapan client sekaligus. Aktivasi produksi tetap diblokir.

## Trusted proxy maintenance (protected ingress only)

For the narrow trusted-proxy repair only, close Identity ingress (disable the Identity Proxy Host in NPM; leave other products alone) and retain NPM's identity_front connection. From the repository root, run:

```sh
IDENTITY_PROXY_APPROVAL=ingress-closed make update PRODUCT=identity
```

The operator asks for confirmation and a backup passphrase, encrypts the database and .env with GPG AES256, decrypts and restores the database into a temporary networkless PostgreSQL container, checks realm/account data, and removes the temporary container. No GPG key generation, manual exports, or manual restore command is needed for this narrow maintenance operation. Backup files are private under .state/maintenance-backups; keep the passphrase and an off-host copy. This SQL restore check does not replace the full Keycloak login/MFA restore drill required for production or general image updates.

This operation detects the exact NPM IPv4 on identity_front, verifies the existing release and runtime configuration, updates only the trusted proxy field, recreates only the Keycloak server, and records the resulting release. It does not activate SSO or authorize production. The NPM IP must remain stable; review and rerun the procedure if it changes. An interrupted operation leaves a private pending marker: keep ingress closed, inspect the current and desired records, and recover using the original configuration and verified backup; never delete the marker just to bypass the guard. Prior image rollback history is cleared on success because its configuration differs.

Before re-enabling protected ingress, verify active Nginx headers and TLS origin. Keep Cloudflare Access protecting all Identity paths during operator setup; public OIDC needs a separate reviewed allowlist and direct-origin blocking. Never rely on access control at Cloudflare if a direct origin route bypasses it.

## Maintenance and recovery

Use `make images`, `make logs` and `make restart` with `PRODUCT=identity`. The reset commands require a short-lived token held by the protected operator and `IDENTITY_OPERATOR_ORIGIN` pointing to the private HTTPS admin ingress. Enter the token at the prompt. Capture it through the private operator workflow. Clear it when finished.

```sh
IDENTITY_STAGING_APPROVAL=isolated make reset-password PRODUCT=identity
IDENTITY_STAGING_APPROVAL=isolated make reset-mfa PRODUCT=identity
```

The update and rollback commands support server-image changes within the same Keycloak release and verify the active image against the private release record. They require a recently encrypted backup and its checksum after an isolated restore drill. A change of Keycloak version, realm import, Compose or database configuration requires a separate migration and recovery procedure. Preserve the existing state, database volume, and `.env`.

```sh
cd apps/identity
bash infra/backup.sh "$GPG_RECIPIENT_FINGERPRINT" "$IDENTITY_VERIFIED_BACKUP"
cd ../..
export IDENTITY_VERIFIED_BACKUP_SHA256="$(sha256sum "$IDENTITY_VERIFIED_BACKUP" | cut -d' ' -f1)"
IDENTITY_STAGING_APPROVAL=isolated make update PRODUCT=identity
IDENTITY_STAGING_APPROVAL=isolated make rollback PRODUCT=identity
```

Before running a recovery drill, provision an empty disposable PostgreSQL database on an isolated host. Decrypt the archive into `pg_restore --exit-on-error --no-owner --no-acl` while Keycloak is stopped. Restore the encrypted `.env` independently through the secret-management workflow. Preserve realm data and signing keys. Before allowing any browser access, revoke all sessions in the recovered realm using the private operator endpoint. Verify existing synthetic TOTP and confirm that old sessions cannot resume. For a deployment rollback, keep product admin SSO enforcement and the existing binding tables in place. Use the tested Identity release or keep admin access closed until recovery. Customer flows remain on the product authentication paths.

See [acceptance.md](docs/acceptance.md) for mandatory production gates.
