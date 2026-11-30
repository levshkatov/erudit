#!/usr/bin/env bash
# Pulls the latest main, rebuilds the image, restarts the container and cleans up old images.
# Run on the server from anywhere (it cds into the repo), e.g. via a symlink in PATH.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."

git pull --ff-only
docker compose build
docker compose up -d --remove-orphans

echo "Waiting for the app to become healthy..."
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3000/api/ping >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS http://127.0.0.1:3000/api/ping && echo

# Old images and build cache: keep the disk from filling up (cache younger than a week stays for fast rebuilds)
docker image prune -f >/dev/null
docker builder prune -f --filter until=168h >/dev/null
docker compose ps
