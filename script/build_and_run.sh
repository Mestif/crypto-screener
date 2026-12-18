#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FRONTEND_DIR="$ROOT_DIR/frontend"
APP_PATH="$FRONTEND_DIR/dist/CryptoWatcher.app"
OLD_APP_PATH="$FRONTEND_DIR/dist/Crypto Screener.app"
NODE_PATH="$(command -v node)"

if [[ -z "$NODE_PATH" ]]; then
  echo "Node.js not found in PATH" >&2
  exit 1
fi

cd "$FRONTEND_DIR"

pkill -x "CryptoWatcher" 2>/dev/null || true
pkill -x "Crypto Screener" 2>/dev/null || true
pkill -x "CryptoScreener" 2>/dev/null || true
if [[ -f /tmp/CryptoWatcher-native.pid ]]; then
  kill "$(cat /tmp/CryptoWatcher-native.pid)" 2>/dev/null || true
  rm -f /tmp/CryptoWatcher-native.pid
fi
if [[ -f /tmp/crypto-screener-native.pid ]]; then
  kill "$(cat /tmp/crypto-screener-native.pid)" 2>/dev/null || true
  rm -f /tmp/crypto-screener-native.pid
fi
pkill -f "$APP_PATH/Contents/Resources/runtime/node" 2>/dev/null || true
pkill -f "$APP_PATH/Contents/Resources/app/.next/standalone/server.js" 2>/dev/null || true
pkill -f "/tmp/CryptoWatcher-next-.*/server.js" 2>/dev/null || true
pkill -f "/tmp/crypto-screener-next-.*/server.js" 2>/dev/null || true
rm -rf /tmp/CryptoWatcher-next-*
rm -rf /tmp/crypto-screener-next-*

npm run build

rm -rf "$APP_PATH"
rm -rf "$OLD_APP_PATH"
mkdir -p "$APP_PATH/Contents/MacOS" "$APP_PATH/Contents/Resources/app/.next" "$APP_PATH/Contents/Resources/runtime"

clang -fobjc-arc \
  -framework Cocoa \
  -framework WebKit \
  -framework UserNotifications \
  "$FRONTEND_DIR/macos/CryptoScreenerApp.m" \
  -o "$APP_PATH/Contents/MacOS/CryptoWatcher"

cat > "$APP_PATH/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>CryptoWatcher</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>local.cryptowatcher.native</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>CryptoWatcher</string>
  <key>CFBundleDisplayName</key>
  <string>CryptoWatcher</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.20</string>
  <key>CFBundleVersion</key>
  <string>20</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
PLIST

cp "$NODE_PATH" "$APP_PATH/Contents/Resources/runtime/node"
cp "$FRONTEND_DIR/macos/assets/AppIcon-1024.png" "$APP_PATH/Contents/Resources/AppIcon.png"
cp "$FRONTEND_DIR/macos/assets/AppIcon.icns" "$APP_PATH/Contents/Resources/AppIcon.icns"
if [[ -f "$FRONTEND_DIR/app.env" ]]; then
  cp "$FRONTEND_DIR/app.env" "$APP_PATH/Contents/Resources/app.env"
elif [[ -f "$FRONTEND_DIR/.env.local" ]]; then
  cp "$FRONTEND_DIR/.env.local" "$APP_PATH/Contents/Resources/app.env"
fi
cp -R "$FRONTEND_DIR/.next/standalone" "$APP_PATH/Contents/Resources/app/.next/standalone"
mkdir -p "$APP_PATH/Contents/Resources/app/.next/standalone/.next/static"
cp -R "$FRONTEND_DIR/.next/static/." "$APP_PATH/Contents/Resources/app/.next/standalone/.next/static/"
cp -R "$FRONTEND_DIR/public" "$APP_PATH/Contents/Resources/app/.next/standalone/public"
chmod +x "$APP_PATH/Contents/MacOS/CryptoWatcher" "$APP_PATH/Contents/Resources/runtime/node"
xattr -dr com.apple.quarantine "$APP_PATH" 2>/dev/null || true
codesign --force --deep --sign - "$APP_PATH"

if [[ "${1:-}" == "--run" ]]; then
  pkill -x "CryptoWatcher" 2>/dev/null || true
  pkill -x "Crypto Screener" 2>/dev/null || true
  pkill -x "CryptoScreener" 2>/dev/null || true
  if [[ -f /tmp/CryptoWatcher-native.pid ]]; then
    kill "$(cat /tmp/CryptoWatcher-native.pid)" 2>/dev/null || true
    rm -f /tmp/CryptoWatcher-native.pid
  fi
  if [[ -f /tmp/crypto-screener-native.pid ]]; then
    kill "$(cat /tmp/crypto-screener-native.pid)" 2>/dev/null || true
    rm -f /tmp/crypto-screener-native.pid
  fi
  pkill -f "$APP_PATH/Contents/Resources/runtime/node" 2>/dev/null || true
  pkill -f "$APP_PATH/Contents/Resources/app/.next/standalone/server.js" 2>/dev/null || true
  pkill -f "/tmp/CryptoWatcher-next-.*/server.js" 2>/dev/null || true
  pkill -f "/tmp/crypto-screener-next-.*/server.js" 2>/dev/null || true
  rm -rf /tmp/CryptoWatcher-next-*
  rm -rf /tmp/crypto-screener-next-*
  open -n "$APP_PATH"
fi

echo "$APP_PATH"
