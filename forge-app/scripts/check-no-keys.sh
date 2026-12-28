#!/bin/sh
# Builds the app as it would be released, with made-up keys in every setting
# that ever held one, and fails if any key ends up inside it.
# Run from forge-app: npm run check:keys
# The build stays in the system's temporary folder, which macOS clears itself.
set -eu
OUT=$(mktemp -d)
export EXPO_PUBLIC_GEMINI_API_KEY=canary-key-123
export EXPO_PUBLIC_OPENAI_API_KEY=canary-key-123
export GEMINI_API_KEY=canary-key-123
if ! npx expo export --platform ios --no-bytecode --output-dir "$OUT" > "$OUT.log" 2>&1; then
  tail -20 "$OUT.log"
  exit 2
fi
if ! grep -rqa "what forge knows" "$OUT/_expo"; then
  echo "couldn't read the built app, so this proves nothing"
  exit 2
fi
if grep -rqaE "canary-key-123|AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9_-]{30,}" "$OUT/_expo"; then
  echo "FOUND a key inside the app"
  exit 1
fi
echo "no keys inside the app"
