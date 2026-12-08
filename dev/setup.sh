#!/bin/sh
# Builds the plugin, installs it into dev/kaneo/node_modules, and creates
# dev/.env with fresh secrets the first time, adding any it is missing.
set -eu
cd "$(dirname "$0")/.."

if [ ! -f dev/.env ]; then
  umask 077
  printf 'POSTGRES_PASSWORD=%s\nAUTH_SECRET=%s\n' \
    "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > dev/.env
fi
if ! grep -q '^SILO_PASSWORD=' dev/.env; then
  printf 'SILO_PASSWORD=%s\n' "$(openssl rand -hex 24)" >> dev/.env
fi

pnpm build
target=dev/kaneo/node_modules/kaneo-plugin-asana
mkdir -p "$target"
rm -rf "$target/dist"
cp -R package.json dist "$target/"
echo "Installed the plugin into $target"
