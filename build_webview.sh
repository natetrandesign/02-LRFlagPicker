#!/bin/bash
# Build LR Pick Flagger (pywebview edition) as a double-clickable .app
# Usage: bash build_webview.sh
#
# NOTE: py2app cannot byte-compile inside the iCloud-synced project folder
# (path has spaces + ~ chars, which breaks its build step). So we copy the
# sources to a clean local temp dir, build there, then install to /Applications.

set -e

# Resolve project dir = location of this script (works regardless of iCloud path)
PROJ="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD="/private/tmp/lrpf_build"

echo "Checking dependencies..."
pip3 install pywebview py2app --quiet

echo "Staging sources in $BUILD ..."
rm -rf "$BUILD"
mkdir -p "$BUILD"
cp "$PROJ/LR_Pick_Flagger_webview.py" \
   "$PROJ/LR_Pick_Flagger.icns" \
   "$PROJ/setup_webview.py" \
   "$PROJ/LR Pick Flagger (standalone).html" \
   "$BUILD/"

echo "Building .app..."
cd "$BUILD"
python3 setup_webview.py py2app 2>&1 | tail -5

echo ""
if [ -d "$BUILD/dist/LR Pick Flagger.app" ]; then
  echo "Ad-hoc signing app (required on macOS 12+)..."
  codesign --deep --force --sign - "$BUILD/dist/LR Pick Flagger.app" 2>&1
  echo "Removing quarantine flag..."
  xattr -cr "$BUILD/dist/LR Pick Flagger.app" 2>/dev/null || true

  echo "Installing to /Applications..."
  rm -rf "/Applications/LR Pick Flagger.app"
  cp -R "$BUILD/dist/LR Pick Flagger.app" "/Applications/"
  xattr -cr "/Applications/LR Pick Flagger.app" 2>/dev/null || true

  echo "✓ Done! Installed at: /Applications/LR Pick Flagger.app"
  echo "  Launch from Launchpad / Applications folder."
else
  echo "✗ Build failed — check output above."
  exit 1
fi
