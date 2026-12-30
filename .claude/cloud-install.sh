#!/bin/bash
# installs this repo's dependencies on a cloud vm, once per session.
# the setup script installs the pinned pnpm under ~/.local/share/pnpm, whose `pnpm` is a wrapper
# that finds its binary beside its own path — so a symlink to the wrapper breaks, and the binary
# itself is linked instead. it goes in a dir holding nothing else: /usr/local/bin also carries a
# node 20 that would shadow the image's 22 ahead of it, and wrangler refuses 20.
set -uo pipefail
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0

version=$(sed -n 's/.*"packageManager": *"pnpm@\([^"+]*\).*/\1/p' package.json)
pinned="$HOME/.local/share/pnpm/.tools/pnpm-exe/$version/pnpm"
bin="$HOME/.local/share/pnpm-pin"
if [ -x "$pinned" ]; then
	mkdir -p "$bin" && ln -sf "$pinned" "$bin/pnpm"
else
	echo "cloud-install: no pnpm $version at $pinned — the image's own will self-switch"
fi
export PATH="$bin:$PATH"
[ -n "${CLAUDE_ENV_FILE:-}" ] && echo "export PATH=\"$bin:\$PATH\"" >> "$CLAUDE_ENV_FILE"

pnpm install --frozen-lockfile || echo "cloud-install: pnpm install failed"
exit 0
