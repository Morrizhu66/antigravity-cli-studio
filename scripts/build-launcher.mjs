import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const appDir = path.join(rootDir, 'launcher', 'Antigravity CLI Studio.app');
const contentsDir = path.join(appDir, 'Contents');
const macOsDir = path.join(contentsDir, 'MacOS');
const resourcesDir = path.join(contentsDir, 'Resources');

fs.mkdirSync(macOsDir, { recursive: true });
fs.mkdirSync(resourcesDir, { recursive: true });

const icnsSrc = path.join(rootDir, 'assets', 'AppIcon.icns');
const icnsDst = path.join(resourcesDir, 'AppIcon.icns');
if (fs.existsSync(icnsSrc)) {
  fs.copyFileSync(icnsSrc, icnsDst);
}

const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>Antigravity CLI Studio</string>
  <key>CFBundleExecutable</key>
  <string>AntigravityCLIStudio</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundleIdentifier</key>
  <string>com.antigravity.cli.studio</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Antigravity CLI Studio</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>CFBundleVersion</key>
  <string>1</string>
  <key>LSMinimumSystemVersion</key>
  <string>12.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`;

fs.writeFileSync(path.join(contentsDir, 'Info.plist'), infoPlist, 'utf8');

const escapedRoot = rootDir.replace(/"/g, '\\"');
const launcherScript = `#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="${escapedRoot}"
LOG_DIR="$HOME/.gemini/antigravity-cli-studio"
mkdir -p "$LOG_DIR"
LOG_FILE="$LOG_DIR/launcher.log"

export PATH="$HOME/.gemini/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.nvm/versions/node/v22.22.0/bin:$PATH"

ELECTRON_BIN="$PROJECT_DIR/node_modules/.bin/electron"
MAIN_ENTRY="$PROJECT_DIR/dist-electron/main.cjs"

if [ ! -x "$ELECTRON_BIN" ]; then
  echo "[$(date)] Electron binary missing at $ELECTRON_BIN" >> "$LOG_FILE"
  osascript -e 'display alert "Antigravity CLI Studio" message "未找到 Electron 运行时，请先在项目目录运行 npm install & npm run build。"'
  exit 1
fi

if [ ! -f "$MAIN_ENTRY" ]; then
  echo "[$(date)] dist-electron/main.cjs missing, building..." >> "$LOG_FILE"
  (cd "$PROJECT_DIR" && npm run build) >> "$LOG_FILE" 2>&1
fi

nohup "$ELECTRON_BIN" "$MAIN_ENTRY" "$@" </dev/null >> "$LOG_FILE" 2>&1 &
`;

const execPath = path.join(macOsDir, 'AntigravityCLIStudio');
fs.writeFileSync(execPath, launcherScript, 'utf8');
fs.chmodSync(execPath, 0o755);

console.log(`Built macOS launcher bundle at: ${appDir}`);
