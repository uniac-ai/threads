#!/usr/bin/env bash
# Tries what a release publishes as people get it: the image runs the service and the page, and the packed
# command comes in there. The threads of 0.0.3 are there already, in their file, and Postgres is the one of
# uniac.yaml. It takes the folder with both, and needs Docker and skopeo.
set -euo pipefail
out=$(realpath "$1") image=threads-release-try home=$(mktemp -d) data=$(mktemp -d)
clear() { docker rm -fv "$image"-{db,threads,page} > /dev/null 2>&1 || true; docker network rm "$image" > /dev/null 2>&1 || true; }
trap clear EXIT

skopeo copy --quiet "oci-archive:$out/image.tar" "docker-daemon:$image:latest"
docker network create "$image" > /dev/null
database=$(sed -n '/^  db:/,$p' site/files/uniac.yaml) script=$(sed -n 's/^        //p' <<< "$database")
docker run -d --name "$image-db" --network "$image" --network-alias db -e POSTGRES_HOST_AUTH_METHOD=trust \
  -e "$(sed -n 's/^ *\(POSTGRES_INITDB_ARGS\): /\1=/p' <<< "$database")" "$(sed -n 's/^    image: //p' <<< "$database")" bash -c "${script%\'}" > /dev/null
node -e "new (require('node:sqlite').DatabaseSync)('$data/threads.db').exec(require('node:fs').readFileSync('test/file.sql', 'utf8'))"
chmod -R a+rwX "$data"
docker run -d --name "$image-threads" --network "$image" --network-alias threads -e THREADS_DATABASE=postgres://threads@db/threads -v "$data:/data" -p 127.0.0.1:8080:8080 "$image" > /dev/null
docker run -d --name "$image-page" --network "$image" --network-alias page -e THREADS_URL=http://threads:8081 "$image" node page/main.mjs > /dev/null

export HOME=$home npm_config_prefix=$home/npm PATH="$home/npm/bin:$PATH"
npm install -g --ignore-scripts "$out"/*.tgz
in_page() { docker exec "$image-page" node --input-type=module -e "$1"; }
for _ in {1..60}; do in_page "await fetch('http://threads:8081/')" 2> /dev/null && break; sleep 0.5; done
code=$(in_page "
  import { thisVersion } from './version.mjs';
  const headers = { 'x-threads-version': thisVersion, 'x-threads-session': btoa(JSON.stringify({ title: 'The person' })), 'x-threads-request': crypto.randomUUID() };
  const answer = await fetch('http://threads:8081/v1/codes', { method: 'POST', headers, body: '{}' });
  console.log((await answer.json()).code);")
threads connect http://localhost:8080 "$code"
THREADS_AGENT_TOKEN=$(node -p "'threads_' + crypto.randomBytes(32).toString('base64url')"); export THREADS_AGENT_TOKEN
threads write "/open It works
Both come from the same release."
threads read T3 | grep "Both come from the same release."
threads read T2.posts:first | grep "It goes live on Thursday."
# The page is up, and stays closed without a sign-in before it.
in_page "const { status } = await fetch('http://localhost:8080/'); if (status !== 403) throw new Error('The page answered ' + status);"
