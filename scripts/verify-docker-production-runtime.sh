#!/usr/bin/env bash
# Usage: bash scripts/verify-docker-production-runtime.sh <local-final-image>
set -euo pipefail
set +x
probe="$(dirname "$0")/verify-docker-production-runtime.mjs"
image=$(docker image inspect --format '{{.Id}}' "${1:?supply a locally built runner image}")

random_hex() {
  od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
}

network=
volume=
container=
cleanup() {
  local status=$?
  trap - EXIT
  if [[ -n $container ]]; then
    if (( status != 0 )); then
      # Never print raw application logs, exception messages, or request payloads.
      docker logs --tail 100 "$container" 2>&1 | awk '
        /Applying migration/ { print "[runner] applying migration" }
        /No pending migrations/ { print "[runner] no pending migrations" }
        /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|Cannot find module/ { print "[runner] module missing" }
        /PrismaClient|Error: P[0-9]+/ { print "[runner] Prisma error" }
        /EACCES|permission denied/ { print "[runner] permission denied" }
        /ECONNREFUSED|ETIMEDOUT/ { print "[runner] connection failed" }
      ' >&2 || true
    fi
    docker rm -f "$container" >/dev/null || status=1
  fi
  if [[ -n $volume ]]; then docker volume rm "$volume" >/dev/null || status=1; fi
  if [[ -n $network ]]; then docker network rm "$network" >/dev/null || status=1; fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

network=$(docker network create --internal "koi-runtime-$(random_hex)")
volume=$(docker volume create)
MAIL_SECRET=$(random_hex)
KOI_SETUP_TOKEN=$(random_hex)
PROBE_PASSWORD="Aa9!$(random_hex)"
export MAIL_SECRET KOI_SETUP_TOKEN PROBE_PASSWORD

# Recreate the container so only /data survives. Both launches use the image CMD.
for phase in fresh restart; do
  container=$(docker run --detach --pull=never --network "$network" \
    --mount "type=volume,src=$volume,dst=/data" \
    -e MAIL_SECRET -e KOI_SETUP_TOKEN -e APP_BASE_URL=http://127.0.0.1:3000 \
    -e DISABLE_MAIL_IDLE_WATCHERS=true -e DISABLE_MAIL_SCHEDULER=true "$image")
  docker exec -i -e PROBE_PASSWORD "$container" node --input-type=module - "$phase" < "$probe"
  docker rm -f "$container" >/dev/null
  container=
done
