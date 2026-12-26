#!/usr/bin/env bash
# Лежит на сервере как /usr/local/bin/skyisland-deploy.
# SSH-ключ GitHub может запустить только этот скрипт, вместо команды он передаёт хэш коммита.
set -euo pipefail

sha="${SSH_ORIGINAL_COMMAND:-}"
if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Expected a commit hash" >&2
  exit 1
fi

cd "${APP_DIR:-/opt/skyisland}"
git fetch --quiet origin main
if ! git merge-base --is-ancestor "$sha" origin/main; then
  echo "Commit $sha is not in main" >&2
  exit 1
fi

git reset --quiet --hard "$sha"
docker compose up -d --build --wait --wait-timeout 90
echo "Deployed $sha"
