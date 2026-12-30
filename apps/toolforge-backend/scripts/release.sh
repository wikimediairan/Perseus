#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
mode=$1
id=$2
base=/data/project/perseus
live=$base/www/js
releases=$base/www/.perseus-releases
stage=$releases/$id
backup=$releases/previous-$id
mkdir -p "$releases"
exec 9>"$releases/lock"
flock -n 9 || { echo "A release is already in progress" >&2; exit 1; }

health() {
  curl -fsS --max-time 10 https://perseus.toolforge.org/v1/health 2>/dev/null |
    python3 -c 'import json,sys
try:
    data = json.load(sys.stdin)
    if data["ok"] is not True or data["service"] != "perseus-toolforge-backend":
        sys.exit(1)
    print(data["version"])
except (KeyError, ValueError, TypeError):
    sys.exit(1)'
}

running() {
  toolforge jobs show "$1" | grep -E 'Image:|Status:' |
    awk '/Image:.*node22/ {image=1} /Status:.*Running/ {running=1} END {exit !(image && running)}'
}

restart() {
  toolforge jobs restart perseus-api
  toolforge jobs restart perseus-worker
}

worker_start() {
  tail -n 200 "$base/perseus-worker.out" | python3 -c 'import json,re,sys
for line in reversed(sys.stdin.readlines()):
    legacy = re.fullmatch(r"\[perseus-worker\] started as (worker-[a-f0-9]+)", line.strip())
    if legacy:
        print("legacy", legacy[1])
        break
    try:
        entry = json.loads(line)
    except ValueError:
        continue
    if isinstance(entry, dict) and entry.get("event") == "started" and entry.get("service") == "perseus-worker":
        print(entry["version"], entry["workerId"], entry.get("model",""))
        break'
}

verify() {
  local expected=$1 old_worker=$2 version worker
  for attempt in {1..30}; do
    version=$(health) || version=
    worker=$(worker_start) || worker=
    if [[ "$version" == "$expected" ]] &&
      { [[ ! -f "$live/checked-model" ]] || [[ "$worker" == *" $(cat "$live/checked-model")" ]]; } && running perseus-api && running perseus-worker &&
      [[ "$worker" != "$old_worker" && ( "$worker" == "$expected worker-"* || "$worker" == "legacy worker-"* ) ]]; then
      echo "API healthy ($version), both jobs running on node22, worker startup confirmed"
      return 0
    fi
    sleep 4
  done
  echo "Service verification failed" >&2
  return 1
}

prepare() {
  # The login host has no Node. The temporary shell mounts the tool directory.
  cat > "$stage/prepare.sh" <<'INSTALL'
set -eu
cd "$(dirname "$0")"
node -e 'if (process.versions.node.split(".")[0] !== "22") process.exit(1)'
npm ci --omit=dev --ignore-scripts --no-fund --no-audit
node --check dist/api.js
node --check dist/worker.js
node dist/check-model.js > checked-model
test -s checked-model
node --input-type=module -e 'import {DOMParser} from "linkedom"; if (new DOMParser().parseFromString("<p>ok</p>", "text/html").querySelector("p").textContent !== "ok") process.exit(1)'
npm run migrate
touch prepared
INSTALL
  toolforge webservice node22 shell /bin/sh "$stage/prepare.sh" </dev/null 2>&1 |
    grep -E '"event":"(skipped|applied|failed)"|^added [0-9]+ packages|^npm error code [A-Z0-9_]+$|^OpenRouter model, access or routing constraints failed preflight$' || true
  # With log streaming fallback the CLI can return before the pod finishes.
  # Only the success marker written after all checks permits activation.
  for attempt in {1..30}; do
    if [[ -f "$stage/prepared" ]]; then return 0; fi
    sleep 2
  done
  echo "Node 22 setup or migration failed or timed out" >&2
  return 1
}

if [[ "$mode" == --rollback ]]; then
  read -r name expected < "$releases/previous"
  [[ "$name" =~ ^previous-[a-f0-9-]+$ ]]
  stage=$releases/$name
  previous=$(health) || previous=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$live/package.json")
else
  previous=$(health)
  running perseus-api
  running perseus-worker
  expected=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$stage/package.json")
  # Require explicit review of new or modified SQL before running it.
  if [[ "$mode" != --reviewed-migrations ]] && ! diff -qr "$live/migrations" "$stage/migrations" >/dev/null; then
    echo "Migration files differ. Review SQL before using --reviewed-migrations." >&2
    exit 1
  fi
  if [[ ! -f "$stage/prepared" ]]; then prepare; fi
fi
[[ -f "$stage/dist/api.js" && -f "$stage/dist/worker.js" && -d "$stage/node_modules" ]]

restore() {
  trap - ERR HUP INT TERM
  echo "Restoring $backup" >&2
  if [[ -d "$live" ]]; then mv -T "$live" "$stage"; fi
  mv -T "$backup" "$live"
  local worker
  worker=$(worker_start)
  restart
  verify "$previous" "$worker"
  exit 1
}

old_worker=$(worker_start)
mv -T "$live" "$backup"
trap restore ERR HUP INT TERM
mv -T "$stage" "$live"
restart
verify "$expected" "$old_worker"
printf '%s %s\n' "$(basename "$backup")" "$previous" > "$releases/$id.pointer"
mv -T "$releases/$id.pointer" "$releases/previous"
trap - ERR HUP INT TERM
echo "Previous release saved in $backup"
