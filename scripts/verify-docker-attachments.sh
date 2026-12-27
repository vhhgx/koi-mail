#!/usr/bin/env bash
# Run from the project root with bash scripts/verify-docker-attachments.sh (BuildKit).
set -euo pipefail

# Use current tracked sources, never the developer's local mailbox as a build context.
context=$(mktemp -d ./.mail-build-test.XXXXXXXX)
trap 'rm -rf -- "$context"' EXIT
git_dir=$(git rev-parse --absolute-git-dir)
git ls-files -z | tar -cf - --no-recursion --null -T - | tar -xf - -C "$context"

(
  cd "$context"
  for root in prisma/attachments data/attachments attachments .data prisma/prisma; do
    path="$root/mock-account/mail-attachment-probe.bin"
    mkdir -p "${path%/*}"
    printf 'mock private attachment\n' > "$path"
    git --git-dir="$git_dir" --work-tree=. check-ignore -v -- "$path" | grep -E '^\.gitignore:[0-9]+:[^!]'
  done
)

# Mount the filtered context and every stage filesystem in a disposable test stage.
{
  cat "$context/Dockerfile"
  cat <<'DOCKERFILE'

FROM node:22-bookworm-slim AS verify-attachments
RUN --mount=type=bind,target=/context \
    --mount=type=bind,from=base,target=/base \
    --mount=type=bind,from=deps,target=/deps \
    --mount=type=bind,from=build,target=/build \
    --mount=type=bind,from=production-deps,target=/production-deps \
    --mount=type=bind,from=runner,target=/runner \
    set -eu; \
    test -f /context/prisma/schema.prisma; \
    test -f /runner/app/prisma/schema.prisma; \
    test -f /runner/app/prisma/migrations/migration_lock.toml; \
    test -z "$(find /runner/app/prisma -mindepth 1 -maxdepth 1 ! -name schema.prisma ! -name migrations -print)"; \
    leaks=$(find /context /base /deps /build /production-deps /runner -name mail-attachment-probe.bin -print); \
    if [ -n "$leaks" ]; then echo "$leaks" >&2; exit 1; fi
DOCKERFILE
} | docker build --progress=plain -f - "$context"
