#!/usr/bin/env bash
# Tries what a release publishes as people get it: the image runs the service and the page, and the packed
# command comes in there. It takes the folder with both, and needs Docker and skopeo.
set -euo pipefail
out=$(realpath "$1") image=threads-release-try home=$(mktemp -d)
clear() { docker rm -f threads page > /dev/null 2>&1 || true; docker network rm "$image" > /dev/null 2>&1 || true; }
trap clear EXIT

skopeo copy --quiet "oci-archive:$out/image.tar" "docker-daemon:$image:latest"
docker network create "$image" > /dev/null
docker run -d --name threads --network "$image" --tmpfs /data:mode=1777 -p 127.0.0.1:8080:8080 "$image" > /dev/null
docker run -d --name page --network "$image" -e THREADS_URL=http://threads:8081 "$image" node page/main.mjs > /dev/null

export HOME=$home npm_config_prefix=$home/npm PATH="$home/npm/bin:$PATH"
npm install -g --ignore-scripts "$out"/*.tgz
in_page() { docker exec page node --input-type=module -e "$1"; }
for _ in {1..20}; do in_page "await fetch('http://threads:8081/')" 2> /dev/null && break; sleep 0.5; done
code=$(in_page "
  import { thisVersion } from './version.mjs';
  const headers = { 'x-threads-version': thisVersion, 'x-threads-session': btoa(JSON.stringify({ title: 'The person' })), 'x-threads-request': crypto.randomUUID() };
  const answer = await fetch('http://threads:8081/v1/codes', { method: 'POST', headers, body: '{}' });
  console.log((await answer.json()).code);")
threads connect http://localhost:8080 "$code"
THREADS_AGENT_TOKEN=$(node -p "'threads_' + crypto.randomBytes(32).toString('base64url')"); export THREADS_AGENT_TOKEN
threads write "/open It works
Both come from the same release."
threads read T1 | grep "Both come from the same release."
# The page is up, and stays closed without a sign-in before it.
in_page "const { status } = await fetch('http://localhost:8080/'); if (status !== 403) throw new Error('The page answered ' + status);"
