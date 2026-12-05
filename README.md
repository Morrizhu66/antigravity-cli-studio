# Antigravity CLI Studio

A native macOS desktop client and launcher for **Antigravity CLI (`agy`)**, built with Electron, React 19, TypeScript, Tailwind CSS, and xterm.js.

## Features

- **ACP Native Chat Workspace**: Connects directly to `agy acp` via JSON-RPC with streaming Markdown rendering, tool-call inspection, permission approvals, elicitation cards, and file/image drag-and-drop.
- **Multi-Workspace & Session Management**: Manage multiple repositories/projects, fork or rewind conversations, and restore workspace snapshots via shadow Git checkpoints.
- **Side Chat (`/btw`)**: Parallel auxiliary chat drawer for quick side questions without interrupting your main session.
- **Built-in PTY Terminal**: Integrated xterm.js terminal (via Python PTY bridge) with one-click `agy` TUI launch and external `Terminal.app` handoff.
- **Unified Ecosystem Views**: Built-in management panels for **MCP Servers**, **Plugins**, **Skills**, and **CLI Settings**.
- **Themes & Typography**: Curated dark/light themes (Obsidian, Catppuccin, Tokyo Night, Rosé Pine, Vesper, Everforest, Claude Warm, Flexoki Light, etc.) with customizable UI & monospace fonts.
- **Command Palette & Menu Bar Tray**: Quick workspace switching (`⌘K`), new conversations (`⌘N`), and macOS menu bar tray integration.

## Prerequisites

- **macOS** (Apple Silicon `arm64` prebuilt installer; Intel `x64` supported via local build)
- **[Antigravity CLI (`agy`)](https://antigravity.google/docs/getting-started)** installed locally (auto-detected from `~/.gemini/bin/agy`, `~/.local/bin/agy`, Homebrew, or `PATH`)
- **Python 3** (`/usr/bin/python3`, included with macOS Command Line Tools) for the built-in PTY terminal

## Installation

### Option 1: Download Prebuilt macOS Installer (Recommended)

1. Go to the [Releases](https://github.com/Morrizhu66/antigravity-cli-studio/releases) page and download the latest `Antigravity-CLI-Studio-*-arm64.dmg` (or `.zip`).
2. Open the `.dmg` and drag **Antigravity CLI Studio.app** into **Applications**.
3. Since this community build is ad-hoc signed (not notarized with an Apple Developer certificate), if macOS Gatekeeper blocks the first launch, run:
   ```bash
   xattr -cr "/Applications/Antigravity CLI Studio.app"
   ```
   and open the app again.

### Option 2: Build from Source

```bash
git clone https://github.com/Morrizhu66/antigravity-cli-studio.git
cd antigravity-cli-studio
npm install

# Run in development mode (Vite + Electron)
npm run dev

# Build local launcher & CLI entry (`agy-ui`)
npm run build
./bin/agy-ui --install

# Package standalone macOS .dmg and .zip into ./release/
npm run dist:mac

# Package for both Apple Silicon (arm64) and Intel (x64)
npm run dist:mac:all
```

## Tech Stack

- **Desktop Shell**: Electron 35 + esbuild (`electron/`)
- **Frontend**: React 19, Vite 6, TypeScript, Tailwind CSS v4, Radix UI, cmdk, lucide-react
- **Terminal**: `@xterm/xterm` + `@xterm/addon-fit` + Python PTY bridge (`electron/pty-bridge.py`)
- **Packaging**: `electron-builder`

## License

[MIT](./LICENSE)
