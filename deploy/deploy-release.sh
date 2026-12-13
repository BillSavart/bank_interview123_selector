#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
: "${WEB_IMAGE:?Expected a web image}" "${API_IMAGE:?Expected an API image}"
compose=(docker compose -f deploy/docker-compose.yml --env-file deploy/.env)

# The Cloudflare Origin CA is private to the edge. Pin the installed origin
# certificate's public key for requests sent directly to this VM over loopback.
origin_pin="sha256//$(openssl x509 -in deploy/certs/origin.pem -pubkey -noout \
  | openssl pkey -pubin -outform DER | openssl dgst -sha256 -binary | openssl base64 -A)"

check_status() {
  local host=$1 path=$2 expected=$3 status='' attempt
  # web has no compose healthcheck and docker-proxy accepts :443 before Caddy
  # finishes binding TLS, causing curl (35) SSL_ERROR_SYSCALL which --retry-connrefused
  # does not retry. Retry transient transport / 502-504 errors briefly while failing
  # immediately on wrong deterministic statuses (e.g. broken admin isolation).
  for attempt in 1 2 3 4 5 6; do
    if status=$(curl --silent --show-error --connect-timeout 3 --max-time 6 \
      --noproxy '*' \
      --resolve "$host:443:127.0.0.1" --insecure --pinnedpubkey "$origin_pin" \
      --output /dev/null --write-out '%{http_code}' "https://$host$path"); then
      if [[ $status == "$expected" ]]; then
        return 0
      fi
      if [[ $status != 502 && $status != 503 && $status != 504 ]]; then
        printf '%s%s returned %s, expected %s\n' "$host" "$path" "$status" "$expected" >&2
        return 1
      fi
    fi
    sleep 1
  done
  printf '%s%s failed verification (last status: %s, expected %s)\n' "$host" "$path" "${status:-transport-error}" "$expected" >&2
  return 1
}

verify_origin() {
  local mode=$1 web_id domain_env site_host admin_host
  web_id=$("${compose[@]}" ps -q web) || return 1
  domain_env=$(docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$web_id") || return 1
  site_host=$(sed -n 's/^DOMAIN=//p' <<<"$domain_env")
  admin_host=$(sed -n 's/^ADMIN_DOMAIN=//p' <<<"$domain_env")
  check_status "$site_host" /api/health 200 && check_status "$admin_host" /api/health 200 || return 1
  if [[ $mode == release ]]; then
    check_status "$admin_host" / 200 && check_status "$site_host" /api/admin/calendar 404 \
      && check_status "$site_host" /api/sync-calendar 404 \
      && check_status "$admin_host" /api/admin/calendar 401 || return 1
  fi
}

verify_database() {
  "${compose[@]}" exec -T api node -e '
    console.log(`Node ${process.version}`);
    if (["1", "true"].includes(process.env.USE_SQLITE)) {
      const db = require("better-sqlite3")(process.env.DB_FILE, { readonly: true });
      const result = db.pragma("quick_check", { simple: true });
      db.close();
      if (result !== "ok") throw new Error("SQLite quick_check failed");
      console.log("SQLite quick_check ok");
    }
  ' </dev/null || return 1
  if [[ -n $pause_snapshot ]]; then
    "${compose[@]}" exec -T api node --input-type=commonjs - verify "$pause_snapshot" <deploy/feature-pause.cjs || return 1
  fi
}

prior_api=$("${compose[@]}" ps --all -q api)
prior_web=$("${compose[@]}" ps --all -q web)
if [[ -n $prior_api && -n $prior_web ]]; then
  prior_api_image=$(docker inspect --format '{{.Image}}' "$prior_api")
  prior_web_image=$(docker inspect --format '{{.Image}}' "$prior_web")
fi

"${compose[@]}" pull
# Only snapshot the transition from the old image, not each scheduled rebuild.
# If either copy fails, set -e stops the release before replacing any container.
pause_snapshot=''
if [[ -n $prior_web && -z $prior_api ]]; then
  echo 'Existing site has no API container to verify. Release stopped before switch.' >&2
  exit 1
fi
if [[ -n $prior_api ]] && ! docker exec "$prior_api" test -f /app/src/data/publicFeatures.ts; then
  pause_snapshot="/data/backups/pre-feature-pause-$(date -u +%Y%m%dT%H%M%SZ)-$$.db"
  docker exec -i "$prior_api" node --input-type=commonjs - backup "$pause_snapshot" <deploy/feature-pause.cjs
  host_snapshot="sqlite-backups/${pause_snapshot##*/}"
  mkdir -p -m 700 sqlite-backups
  docker cp "$prior_api:$pause_snapshot" "$host_snapshot"
  chmod 600 "$host_snapshot"
  digest=$(docker exec "$prior_api" sha256sum "$pause_snapshot" | cut -d' ' -f1)
  printf '%s  %s\n' "$digest" "$host_snapshot" | sha256sum -c -
fi

if "${compose[@]}" up -d --wait --wait-timeout 90 && verify_origin release && verify_database; then
  echo 'Origin HTTPS, API health, and admin isolation verified.'
else
  if [[ -z ${prior_api_image:-} || -z ${prior_web_image:-} ]]; then
    echo 'Release failed and there is no previous pair of images.' >&2
  elif API_IMAGE="$prior_api_image" WEB_IMAGE="$prior_web_image" \
    "${compose[@]}" up -d --wait --wait-timeout 90 && verify_origin rollback; then
    echo 'Release failed. The previous images were restored and origin health verified.' >&2
  else
    echo 'Release failed and rollback did not pass verification.' >&2
  fi
  exit 1
fi
