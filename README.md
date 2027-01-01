# PanelDeck

An open-source, multi-session desktop browser built with Electron. Organize unlimited game/website accounts into **workspaces**, each account running in its own isolated browser session (separate cookies, storage, and cache) inside side-by-side panels.

> **Independent project:** PanelDeck is an independent MIT-licensed project and is not affiliated with or endorsed by any third-party product. All features are free and local — no license keys, activation servers, paywalls, mandatory updates, telemetry, or sponsored content.

![PanelDeck workspace grid](docs/screenshots/workspace-grid.png)

## Screenshots

| Settings | Reminders |
| --- | --- |
| ![Settings](docs/screenshots/settings.png) | ![Reminders](docs/screenshots/reminders.png) |

![Spreadsheet](docs/screenshots/spreadsheet.png)

## Features

- **Workspaces & accounts**
  - Multiple workspaces with custom name, color, icon and default URL.
  - Each account gets an isolated persistent Chromium session (`persist:<accountId>`) with independent login, cookies and cache.
  - Duplicate / move / delete accounts and workspaces, clear cache or full session data.
- **Panel layouts**
  - Auto grid, single panel (focus), columns, rows, and free-form movable/resizable panels (drag the header, resize from the bottom-right corner).
  - Per-account zoom (50%–200%) and optional **desktop resolution mode**.
  - Last visited URL is restored per account on next launch.
- **Browser toolbar**
  - Back / forward / reload / home, address bar with search fallback, "Open in all accounts", bookmarks.
  - Offline indicator, mute per panel / mute all, fullscreen, clean screen (zen) mode with edge-hover controls.
- **Reminders (alarms)**
  - One-off, daily, weekly, weekday and interval reminders with priority, notes, linked account and native desktop notifications.
  - Quick timer, snooze, complete, and an in-app alert card with "Go to window".
- **Spreadsheet**
  - Local multi-sheet spreadsheet with an Excel-like formula engine (`SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `IF`, `ROUND`, `ABS`, `LEN`, `CONCAT`, `UPPER`, `LOWER`, comparisons/arithmetic) plus Portuguese/Spanish aliases.
  - CSV/JSON import and CSV export, autosaved locally.
- **Extensions**
  - Install unpacked Chromium extensions (Manifest V2 or V3) from a folder; they load into every account session.
  - Enable/disable, reload, remove, managed copy in the app data folder.
- **Downloads**
  - Per-session download tracking with progress, cancel, open folder, custom downloads folder or "ask where to save".
- **Lite mode / performance**
  - Reduce site animations, FPS caps for visible/hidden panels, reduced canvas resolution, and background throttling options.
- **Localization**
  - English, Português (Brasil) and Español, auto-detected from the system language.
- **Auto-updates**
  - Windows and Linux AppImage builds check GitHub Releases automatically (at startup and every 4 hours) and offer **Settings → Updates → Restart and install** when a new version is downloaded.
  - macOS builds are currently unsigned, so automatic updates are disabled there; download new DMGs manually.
- **Privacy**
  - Everything is stored locally on your machine.

## Getting started

Requirements: Node.js 20+ (built with Node 24) and npm.

```bash
npm install
npm run build
npm start
```

For development with hot-reloading renderer:

```bash
npm run dev
```

> Some npm versions block dependency install scripts by default. If Electron's binary is missing after `npm install`, run `node node_modules/electron/install.js`.

## Development workflow

Branch, pull-request, CI and release steps are documented in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md). Every PR must pass the GitHub Actions CI workflow (typecheck, tests and build) before merge.

## Scripts

| Script | Description |
| --- | --- |
| `npm start` | Build and launch the app |
| `npm run dev` | Vite dev server + esbuild watch + Electron |
| `npm run build` | Bundle main/preload with esbuild and renderer with Vite into `out/` |
| `npm run typecheck` | TypeScript type check |
| `npm test` / `npm run test:watch` | Run Vitest suite (or watch mode) |
| `npm run pack` | Build unpacked app with electron-builder |
| `npm run dist` / `dist:win` / `dist:mac` / `dist:linux` / `dist:all` | Build installers |

## Architecture

```
src/
  main/            Electron main process (TypeScript, bundled with esbuild)
    index.ts       Window, IPC handlers, shortcuts, lifecycle
    sessions.ts    Per-account persistent sessions, Chrome-like UA/client hints, permissions, cookie persistence
    panels.ts      WebContentsView management, bounds, visibility, layouts, viewport zoom
    viewport.ts    Desktop-mode page zoom calculation
    workspaces.ts  Workspace/account/bookmark data + import/export merge
    settings.ts    Settings schema + normalization
    downloads.ts   Download tracking
    extensions.ts  Unpacked extension manager (managed copies + per-session loading)
    reminders.ts   Reminder scheduler + notifications
    spreadsheet.ts Spreadsheet storage and import/export dialogs
    store.ts       Atomic JSON store + rotating file logger
  preload/
    index.ts       Typed contextBridge API exposed as window.panelDeck
    panel.ts       Panel preload: lite mode (reduced motion, FPS cap, resolution), interaction events
  renderer/
    index.html
    src/           React 19 UI (sidebar, top bar, panel grid, settings, reminders, spreadsheet, ...)
  shared/          Shared types, URL helpers, recurrence helpers
build/             App icon sources (SVG/PNG/ICNS)
resources/
  extensions/chrome-identity/   Small helper extension adding window.chrome surface expected by some sites
```

- Browser panels are native `WebContentsView`s owned by the main process; the React renderer only draws chrome around them and reports viewport bounds.
- Each account uses `session.fromPartition('persist:<id>')`.
- Updates use `electron-updater` with the GitHub Releases provider; release assets must include `latest.yml` (Windows) and `latest-linux.yml` (Linux AppImage) generated by electron-builder.
- IPC is whitelisted; browser panels cannot access the `window.panelDeck` API or Node.js.
- Data is stored as JSON under Electron's `userData` directory: `settings.json`, `workspaces.json`, `reminders.json`, `spreadsheet.json`, `extensions.json`, `extensions/`, `logs/`.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+1…9` | Select panel 1–9 |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / previous panel |
| `Ctrl+Shift+N` | New account |
| `Ctrl+R` / `Ctrl+Shift+R` | Reload / hard reload |
| `Ctrl+L` | Focus address bar |
| `Ctrl+M` / `Ctrl+Shift+M` | Mute panel / mute all |
| `Ctrl+B` | Toggle sidebar |
| `Ctrl+J` | Toggle downloads |
| `Ctrl+Shift+Z` | Clean screen (zen) mode |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom in / out / reset |
| `F11` or `Ctrl+Shift+F` | Fullscreen |
| `Ctrl+,` | Settings |
| `F1` | Shortcuts help |

(`Cmd` on macOS replaces `Ctrl`.)

## License

MIT — see [LICENSE](./LICENSE).
