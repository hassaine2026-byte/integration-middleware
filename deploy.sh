#!/usr/bin/env bash
# Deploy the Integration Middleware app to Vercel once the project exists.
#
# Usage:
#   ./deploy.sh [project-name]
#
# The project name defaults to "integration-middleware". The Vercel project
# must already exist (created in the Vercel dashboard under Hass Team), and
# the Blob store must be connected to it so BLOB_READ_WRITE_TOKEN is set.
#
# How it works:
#   1. Uploads every source file with the vercel upload_file tool (base64
#      per file, excluding node_modules, .next, .git, and data/).
#   2. Collects each file's SHA1 and size from the upload step.
#   3. Creates a production deployment with create_deployment, passing the
#      uploaded files by reference ({file, sha, size}).
#
# Requires: /opt/hatch/bin/vercel, sha1sum, base64, jq.

set -euo pipefail

PROJECT_NAME="${1:-integration-middleware}"
TEAM_ID="team_O5zTuRW8Nh16kZius23M6qhR"
VERCEL_BIN="${VERCEL_BIN:-/opt/hatch/bin/vercel}"
APP_DIR="$(cd "$(dirname "$0")" && pwd)"

cd "$APP_DIR"

echo "Deploying project: $PROJECT_NAME (team $TEAM_ID)"

# --- Step 1: upload every source file, collect sha + size. ---
FILES_JSON="$(mktemp)"
echo "[]" > "$FILES_JSON"

# List source files, skipping build output, dependencies, git data, and
# local table files (data/ is local-only and gitignored).
while IFS= read -r -d '' file; do
  rel="${file#./}"
  sha="$(sha1sum "$file" | awk '{print $1}')"
  size="$(stat -c%s "$file")"
  b64="$(base64 -w0 "$file")"

  args="$(jq -n \
    --arg teamId "$TEAM_ID" \
    --arg digest "$sha" \
    --argjson size "$size" \
    --arg body "$b64" \
    '{teamId: $teamId, xVercelDigest: $digest, contentLength: $size, requestBody: $body}')"

  "$VERCEL_BIN" call-tool --name upload_file --arguments-json "$args" > /dev/null

  FILES_JSON="$(jq --arg file "$rel" --arg sha "$sha" --argjson size "$size" \
    '. + [{file: $file, sha: $sha, size: $size}]' "$FILES_JSON" \
    > "$FILES_JSON.tmp" && mv "$FILES_JSON.tmp" "$FILES_JSON" && echo "$FILES_JSON")"
  echo "  uploaded $rel (sha1 $sha, $size bytes)"
done < <(find . -type f \
  -not -path "./node_modules/*" \
  -not -path "./.next/*" \
  -not -path "./.git/*" \
  -not -path "./data/*" \
  -print0 | sort -z)

# --- Step 2: create the production deployment from the uploaded files. ---
DEPLOY_ARGS="$(jq -n \
  --arg teamId "$TEAM_ID" \
  --arg name "$PROJECT_NAME" \
  --slurpfile files "$FILES_JSON" \
  '{teamId: $teamId, requestBody: {name: $name, target: "production", projectSettings: {framework: "nextjs"}, files: $files[0]}}')"

echo "Creating production deployment..."
"$VERCEL_BIN" call-tool --name create_deployment --arguments-json "$DEPLOY_ARGS"

rm -f "$FILES_JSON" "$FILES_JSON.tmp"
echo "Done."
