#!/usr/bin/env bash
# Test candidate images on a disposable Docker runner only. No production credentials,
# containers, networks, or volumes are accepted as inputs.
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ ${MUMIX_DISPOSABLE:-} == 1 ]] || { echo 'Set MUMIX_DISPOSABLE=1 on a disposable runner.' >&2; exit 2; }
mode=${1:-}
case "$mode" in storage|postgres|scanner|all) ;; *) echo 'Usage: verify-image-candidates.sh storage|postgres|scanner|all' >&2; exit 2;; esac
umask 077
old_pg='postgres:17-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7'
# Catalog index digest, PostgreSQL 17.12 Debian 13. Requires docker login dhi.io.
new_pg='dhi.io/postgres:17.12-debian13@sha256:806a89fd1f5a06191984a61e9840ff7f121faa90956cf8a9b88f1207670662b6'
old_s3='coollabsio/minio:RELEASE.2025-10-15T17-29-55Z@sha256:69b55a1c1c5dc285ce04db96689f5b2102317fc77a50680a1874ca6efd1c87f9'
# Published Silo release index; includes the compatible mc client.
new_s3='docker.io/pgsty/silo:RELEASE.2026-11-12T00-00-00Z@sha256:c20d112390b9a9ce8c11b8af95ad35bcaa62f4759663c09c936cd8d2b511f329'
prefix="mumix-candidate-$(python3 -c 'import secrets; print(secrets.token_hex(10))')"
scratch=$(mktemp -d)
containers=() volumes=() networks=()
cleanup() {
  local rc=$?
  trap - EXIT
  for name in "${containers[@]}"; do docker rm -fv "$name" >/dev/null 2>&1 || rc=1; done
  for name in "${volumes[@]}"; do docker volume rm "$name" >/dev/null 2>&1 || rc=1; done
  for name in "${networks[@]}"; do docker network rm "$name" >/dev/null 2>&1 || rc=1; done
  rm -rf -- "$scratch"
  exit "$rc"
}
trap cleanup EXIT
secret() { python3 -c 'import secrets; print(secrets.token_hex(24))'; }
docker info >/dev/null
create_container() {
  local name=$1; shift
  docker create --name "$name" --label "mumix.candidate=$prefix" "$@" >/dev/null
  containers+=("$name")
  docker start "$name" >/dev/null
}
create_volume() {
  local name=$1
  if docker volume inspect "$name" >/dev/null 2>&1; then echo 'Unexpected existing candidate volume' >&2; exit 1; fi
  docker volume create --label "mumix.candidate=$prefix" "$name" >/dev/null
  volumes+=("$name")
}
create_network() {
  local name=$1
  docker network create --internal --label "mumix.candidate=$prefix" "$name" >/dev/null
  networks+=("$name")
}
wait_pg() {
  local name=$1
  for ((i=0;i<60;i++)); do
    if docker exec "$name" pg_isready -h 127.0.0.1 -U postgres -d mumix_fixture >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo 'PostgreSQL fixture did not become ready.' >&2; return 1
}
sql() { local name=$1; shift; docker exec -i "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -d mumix_fixture "$@"; }
pg_role() {
  local name=$1
  sql "$name" -v app_password="$app_password" <<'SQL'
CREATE ROLE mumix_fixture_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'app_password';
REVOKE ALL ON DATABASE mumix_fixture FROM PUBLIC;
GRANT CONNECT ON DATABASE mumix_fixture TO mumix_fixture_app;
SQL
}
verify_postgres() {
  local old="$prefix-pg-old" new="$prefix-pg-new" app_password root_password
  app_password=$(secret); root_password=$(secret)
  docker pull "$new_pg" >/dev/null
  bash .github/scripts/scan-images.sh "$new_pg"
  docker pull "$old_pg" >/dev/null
  create_container "$old" --network none -e POSTGRES_USER=postgres -e POSTGRES_DB=mumix_fixture -e "POSTGRES_PASSWORD=$root_password" "$old_pg"
  wait_pg "$old"
  pg_role "$old"
  sql "$old" <<'SQL'
CREATE TABLE public.fixture(id integer PRIMARY KEY, payload text NOT NULL);
INSERT INTO public.fixture VALUES (1,'restore-proof'), (2,'private-row');
ALTER TABLE public.fixture ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fixture FORCE ROW LEVEL SECURITY;
CREATE POLICY fixture_read ON public.fixture FOR SELECT TO mumix_fixture_app USING (id = 1);
GRANT SELECT ON public.fixture TO mumix_fixture_app;
SQL
  docker exec "$old" pg_dump -U postgres -d mumix_fixture --format=custom > "$scratch/fixture.dump"
  test -s "$scratch/fixture.dump"
  docker stop "$old" >/dev/null
  create_container "$new" --network none -e POSTGRES_USER=postgres -e POSTGRES_DB=mumix_fixture -e "POSTGRES_PASSWORD=$root_password" "$new_pg"
  wait_pg "$new"
  [[ $(sql "$new" -Atc 'SELECT current_setting('\''server_version_num'\'')::int / 10000') == 17 ]]
  pg_role "$new"
  docker exec -i "$new" pg_restore --exit-on-error -U postgres -d mumix_fixture < "$scratch/fixture.dump"
  [[ $(sql "$new" -Atc "SELECT count(*) FROM pg_class WHERE oid='public.fixture'::regclass AND relrowsecurity AND relforcerowsecurity") == 1 ]]
  [[ $(sql "$new" -Atc "SELECT count(*) FROM pg_roles WHERE rolname='mumix_fixture_app' AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls)") == 1 ]]
  [[ $(docker exec -e "PGPASSWORD=$app_password" "$new" psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U mumix_fixture_app -d mumix_fixture -Atc 'SELECT payload FROM public.fixture ORDER BY id') == restore-proof ]]
  if docker exec -e "PGPASSWORD=$app_password" "$new" psql -X -v ON_ERROR_STOP=1 -h 127.0.0.1 -U mumix_fixture_app -d mumix_fixture -c 'DELETE FROM public.fixture' >/dev/null 2>&1; then
    echo 'Unexpected write privilege after restore.' >&2; return 1
  fi
  docker stop "$new" >/dev/null
  echo 'PostgreSQL 17 logical restore, role and RLS smoke passed; production migration still requires product-level rehearsal.'
}
# Run a client inside the isolated network. Root and app credentials are synthetic.
probe_s3() {
  local image=$1 network=$2 host=$3 bucket=$4 key=$5 app_user=$6 app_password=$7 phase=$8
  docker run --rm --network "$network" --entrypoint /bin/sh \
    -e "STORAGE_HOST=$host" -e "STORAGE_BUCKET=$bucket" -e "OBJECT_KEY=$key" \
    -e "APP_USER=$app_user" -e "APP_PASSWORD=$app_password" -e "PHASE=$phase" "$image" -ec '
      export NO_PROXY="$STORAGE_HOST" no_proxy="$STORAGE_HOST"
      i=0
      until mc alias set app "http://$STORAGE_HOST:9000" "$APP_USER" "$APP_PASSWORD" >/dev/null 2>&1; do
        i=$((i+1)); [ "$i" -lt 60 ] || exit 1; sleep 2
      done
      if [ "$PHASE" = seed ]; then
        printf "%s" migration-proof | mc pipe "app/$STORAGE_BUCKET/$OBJECT_KEY" >/dev/null
      fi
      expected=migration-proof
      if [ "$PHASE" = post-provision ]; then expected=new-write-proof; fi
      [ "$(mc cat "app/$STORAGE_BUCKET/$OBJECT_KEY")" = "$expected" ]
      if [ "$PHASE" = restored ]; then
        printf "%s" new-write-proof | mc pipe "app/$STORAGE_BUCKET/$OBJECT_KEY" >/dev/null
        [ "$(mc cat "app/$STORAGE_BUCKET/$OBJECT_KEY")" = new-write-proof ]
      fi
      if printf "%s" forbidden | mc pipe "app/$STORAGE_BUCKET/forbidden.txt" >/dev/null 2>&1; then
        echo "Unexpected access outside application policy" >&2; exit 1
      fi'
}
verify_storage() {
  local product old new host network source copy bucket key root_user root_password app_user app_password
  docker pull "$new_s3" >/dev/null
  # Verify the source release from the binary, not only its image tag.
  local version scan_rc=0
  version=$(docker run --rm --network none --entrypoint /usr/bin/silo "$new_s3" --version)
  printf '%s\n' "$version"
  grep -F 'RELEASE.2026-11-12T00-00-00Z' <<< "$version"
  grep -F '44e848fedf8c' <<< "$version"
  # The upstream advisory is still visible in raw Trivy. Do not let it prevent
  # the independent compatibility rehearsal, but retain the failing exit code.
  bash .github/scripts/scan-images.sh "$new_s3" || scan_rc=$?
  docker pull "$old_s3" >/dev/null
  for product in order cash booking; do
    old="$prefix-$product-old"; new="$prefix-$product-new"
    network="$prefix-$product"; source="$prefix-$product-source"; copy="$prefix-$product-copy"
    root_password=$(secret); app_password=$(secret)
    root_user=fixture-root; app_user=fixture-app
    case "$product" in
      order) host=order-minio; bucket=order-fixture; key=tenant/menu/probe ;;
      cash) host=minio; bucket=cash-fixture; key=tenant/receipts/probe ;;
      booking) host=booking-minio; bucket=booking-private; key=tenant/probe.webp; root_user=booking-root; app_user=booking-app ;;
    esac
    create_network "$network"
    create_volume "$source"; create_volume "$copy"
    create_container "$old" --network "$network" --network-alias "$host" \
      -e "MINIO_ROOT_USER=$root_user" -e "MINIO_ROOT_PASSWORD=$root_password" -e MINIO_BROWSER=off \
      -v "$source:/data" "$old_s3" server /data
    docker run --rm --network "$network" --entrypoint /bin/sh \
      -e "STORAGE_HOST=$host" -e "STORAGE_BUCKET=$bucket" \
      -e "MINIO_ROOT_USER=$root_user" -e "MINIO_ROOT_PASSWORD=$root_password" \
      -e "STORAGE_ACCESS_KEY=$app_user" -e "STORAGE_SECRET_KEY=$app_password" -e "STORAGE_PASSWORD=$app_password" \
      --mount "type=bind,src=$PWD/apps/$product/infra/storage-init.sh,dst=/fixture-init.sh,readonly" "$old_s3" /fixture-init.sh
    probe_s3 "$old_s3" "$network" "$host" "$bucket" "$key" "$app_user" "$app_password" seed
    docker stop "$old" >/dev/null
    # Remove the stopped fixture container to release its DNS alias. Named volume stays intact.
    docker rm "$old" >/dev/null
    containers=("${containers[@]:0:${#containers[@]}-1}")
    # Copy the entire quiescent fixture volume, including hidden IAM metadata.
    docker run --rm --network none --user 0:0 --entrypoint /bin/sh \
      -v "$source:/from:ro" -v "$copy:/to" "$old_s3" -ec 'cp -a /from/. /to/'
    create_container "$new" --network "$network" --network-alias "$host" \
      -e "MINIO_ROOT_USER=$root_user" -e "MINIO_ROOT_PASSWORD=$root_password" -e MINIO_BROWSER=off \
      -v "$copy:/data" "$new_s3" server /data
    # Prove existing app credentials and IAM work before any new provisioning.
    probe_s3 "$new_s3" "$network" "$host" "$bucket" "$key" "$app_user" "$app_password" restored
    docker run --rm --network "$network" --entrypoint /bin/sh \
      -e "STORAGE_HOST=$host" -e "STORAGE_BUCKET=$bucket" \
      -e "MINIO_ROOT_USER=$root_user" -e "MINIO_ROOT_PASSWORD=$root_password" \
      -e "STORAGE_ACCESS_KEY=$app_user" -e "STORAGE_SECRET_KEY=$app_password" -e "STORAGE_PASSWORD=$app_password" \
      --mount "type=bind,src=$PWD/apps/$product/infra/storage-init.sh,dst=/fixture-init.sh,readonly" "$new_s3" /fixture-init.sh
    probe_s3 "$new_s3" "$network" "$host" "$bucket" "$key" "$app_user" "$app_password" post-provision
    docker stop "$new" >/dev/null
    docker rm "$new" >/dev/null
    containers=("${containers[@]:0:${#containers[@]}-1}")
    # Roll back by starting the unmodified original volume, not by downgrading
    # the candidate's mutated metadata. This checks the rollback boundary.
    create_container "$old" --network "$network" --network-alias "$host" \
      -e "MINIO_ROOT_USER=$root_user" -e "MINIO_ROOT_PASSWORD=$root_password" -e MINIO_BROWSER=off \
      -v "$source:/data" "$old_s3" server /data
    probe_s3 "$old_s3" "$network" "$host" "$bucket" "$key" "$app_user" "$app_password" rollback
    docker stop "$old" >/dev/null
    echo "$product: Silo fixture cutover, scoped IAM and original-volume rollback passed."
  done
  if (( scan_rc != 0 )); then
    echo 'Storage compatibility passed; raw security scan remains blocking.' >&2
    return "$scan_rc"
  fi
}
verify_scanner() {
  local name="$prefix-scanner" ready=0
  # Rebuild the official patch release with the fixed Alpine packages reported
  # by the Cash CI artifact. Keep the image's original entrypoint and healthcheck.
  scanner_image="$prefix-scanner:local"
  docker build --pull --no-cache -t "$scanner_image" - <<'DOCKERFILE'
FROM clamav/clamav:1.5.5@sha256:cc5dfc094ba3afcec914ce00a860e9263d24ac6625131fc69c943cdd2bae5f56
RUN apk add --no-cache 'busybox>=1.37.0-r32' 'busybox-binsh>=1.37.0-r32' 'ssl_client>=1.37.0-r32' 'libcrypto3>=3.5.10-r0' 'libssl3>=3.5.10-r0'
DOCKERFILE
  bash .github/scripts/scan-images.sh "$scanner_image"
  # Use the image's bundled signatures without network access; never reuse
  # a production signature volume or disable application malware scanning.
  create_container "$name" --network none -e CLAMAV_NO_FRESHCLAMD=true -e CLAMD_STARTUP_TIMEOUT=300 "$scanner_image"
  for ((i=0;i<90;i++)); do
    if [[ $(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$name") == healthy ]]; then ready=1; break; fi
    sleep 2
  done
  [[ $ready == 1 ]] || { echo 'Candidate ClamAV daemon failed readiness.' >&2; return 1; }
  printf '%s\n' 'clean synthetic fixture' | docker exec -i "$name" clamdscan --stream -
  docker stop "$name" >/dev/null
  echo 'Candidate ClamAV daemon and clean-stream scan passed.'
}
# Each component scans its actual candidate before running expensive fixtures.
if [[ $mode == storage || $mode == all ]]; then verify_storage; fi
# PostgreSQL remediation is deferred; only explicit postgres selection tests DHI.
if [[ $mode == postgres ]]; then verify_postgres; fi
if [[ $mode == scanner || $mode == all ]]; then verify_scanner; fi
echo 'Candidate smoke and security scan passed. This is not production migration approval.'
