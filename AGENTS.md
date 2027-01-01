# AGENTS.md

## Project snapshot

PanelDeck is an Electron 45 desktop browser with isolated per-account sessions and workspaces.

- Main process: TypeScript, bundled with esbuild (`src/main`)
- Preload scripts: TypeScript, bundled with esbuild (`src/preload`)
- Renderer: React 19 + Vite 8 (`src/renderer/src`)
- Shared types/helpers: `src/shared`
- Tests: Vitest 5 + jsdom + Testing Library
- Packaging: electron-builder 26
- Node.js 24 and npm are the supported toolchain

Read `docs/DEVELOPMENT.md` before changing workflow or release steps.

## Commands

```bash
npm ci                    # install dependencies
npm run typecheck         # tsc --noEmit
npm test                  # Vitest suite
npm run test:watch        # Vitest watch mode
npm run build             # esbuild main/preload + Vite renderer -> out/
npm run smoke             # real Electron startup smoke test; requires build
npm run dev               # Vite dev server + esbuild watch + Electron
npm start                 # build then launch Electron
```

On headless Linux, run the smoke test with:

```bash
xvfb-run --auto-servernum npm run smoke
```

If Electron's binary is missing after `npm ci`:

```bash
node node_modules/electron/install.js
```

## Architecture and ownership boundaries

- `src/main/index.ts`: BrowserWindow lifecycle, IPC registration, shortcuts, release-safe startup.
- `src/main/panels.ts`: owns native `WebContentsView`s, bounds, visibility, ordering, focus, zoom/viewport.
- `src/main/sessions.ts`: isolated `persist:<accountId>` sessions, UA/client hints, permissions, cookies, identity helper extension.
- `src/main/workspaces.ts` and `settings.ts`: JSON persistence and backward-compatible normalization/migration. New persisted fields must default safely for existing files.
- `src/main/updater.ts`: update checks, popup states, installer launch/restart behavior.
- `src/preload/index.ts`: typed `window.panelDeck` bridge for the renderer only.
- `src/preload/panel.ts`: panel-only preload. Browser panels must never receive Node access or `window.panelDeck`.
- `src/renderer/src`: React chrome only. Native panel content is not rendered in React.
- `src/shared/api.ts`, `types.ts`, `url.ts`, `recurrence.ts`: shared contracts and pure helpers.

### IPC

All renderer/main IPC is explicit and whitelisted in `src/main/index.ts`. When adding IPC:

1. Update `src/shared/api.ts`.
2. Expose it in `src/preload/index.ts`.
3. Validate the sender with `isTrustedSender` in main.
4. Keep panel pages unable to call the main API.
5. Update renderer API typing (`src/renderer/src/api.ts`) and tests.

### Native panels

Panel bounds come from renderer DOM placeholders via `panels:set-bounds`; native views sit above the renderer. Do not try to draw DOM UI over native panels. App-level dialogs/modals must hide panel views through `panels:set-overlay` (already driven by modal/dialog/alert/update-popup state).

### Security invariants

- Keep panel views with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Only http(s) URLs may load in panels; use `isAllowedNavigationUrl`.
- External navigation/popups go through `shell.openExternal` only for http(s).
- Keep permission allowlists explicit in `sessions.ts`; do not widen permissions without tests.
- No telemetry, remote code, or network calls beyond explicit site navigation and updater/release endpoints.

## Important traps

- **Do not call `webContents.disableDeviceEmulation()` on a fresh `WebContentsView`.** Electron 45 segfaults during startup (fixed in 0.1.5). Desktop mode is implemented with page zoom only in `src/main/viewport.ts`; never reintroduce device-emulation calls.
- Desktop mode is per account (`Account.desktopMode`) and must survive reloads/remounts; `normalizeWorkspaceData` must preserve it and default old data to `false`.
- Page zoom is reapplied on mount/navigation/load. Do not move viewport logic back to `enableDeviceEmulation` (`scale` breaks pointer coordinates inside iframes such as Twitch).
- Windows update install must not fire-and-forget the NSIS installer. Spawn the downloaded installer with `--updated /S --force-run`, wait for the process to start, and only then quit; surface launch errors in the UI.
- `autoUpdater.autoInstallOnAppQuit` is intentionally disabled; installation is controlled by the popup/Settings flow.
- Sidebar context menus are portaled to `document.body` and fixed-positioned. Do not move them back inside scroll-clipped `.workspace-list` / `.account-list`.
- Zen top bar/sidebar reveal state belongs to `useZenReveal`; edge zones must only render while chrome is hidden.

## Testing rules

- Add or update tests for every bug fix and behavior change.
- Main-process tests live next to code as `*.test.ts`; mock `electron` / `electron-updater` with `vi.mock`.
- Renderer component/hook tests use `// @vitest-environment jsdom` and Testing Library.
- Persistence changes need migration/import tests.
- UI changes need tests for visible state and actions; update popup tests live in `UpdatePopup.test.tsx`.
- Startup/main-process lifecycle changes must keep `npm run smoke` passing.
- Do not weaken assertions to make tests pass; fix the behavior.

Run before every commit/PR:

```bash
npm run typecheck
npm test
npm run build
npm run smoke
```

## Git, PR and CI rules

- Never push directly to `main`.
- Create a branch from updated `main` (`fix/...`, `feat/...`, `test/...`, `ci/...`, `docs/...`).
- Open a pull request with `gh pr create` (or the GitHub UI).
- Wait for CI with `gh pr checks --watch`.
- **Merge only when CI is green. Never bypass with admin override.**
- If CI fails, fix the branch and push again.
- CI (`.github/workflows/ci.yml`) runs typecheck, Vitest, production build and the real Electron smoke test under `xvfb`.
- After merge, update local `main` with `git pull --ff-only`.
- Development workflow and branch protection guidance live in `docs/DEVELOPMENT.md`.

## Release workflow

Only release from a clean, merged `main` with green CI.

1. Bump version with `npm version X.Y.Z --no-git-tag-version`.
2. Update `docs/RELEASE_NOTES.md`.
3. Verify locally and merge via a green PR.
4. Tag and push:
   ```bash
   git tag -a vX.Y.Z -m "PanelDeck vX.Y.Z"
   git push origin vX.Y.Z
   ```
5. Build artifacts on macOS, one architecture at a time to avoid `hdiutil` races:
   ```bash
   npm run build
   npx electron-builder --mac dmg:arm64 --publish never
   npx electron-builder --mac dmg:x64 --publish never
   npx electron-builder --linux AppImage:x64 --publish never
   npx electron-builder --win nsis:x64 --publish never
   ```
6. Put installers, `latest.yml`, `latest-linux.yml`, `RELEASE_NOTES.md` and `SHA256SUMS.txt` in `release/`; verify DMGs with `hdiutil verify`.
7. Publish with `gh release create vX.Y.Z ... --notes-file docs/RELEASE_NOTES.md --latest`.
8. `latest.yml` and `latest-linux.yml` are mandatory for auto-update; macOS unsigned builds do not auto-update.

## Code and documentation conventions

- Keep TypeScript strict; avoid `any` unless at an Electron/native boundary.
- Match existing formatting: 2 spaces, semicolons, single quotes in TS, existing CSS structure.
- New user-facing strings must be added to all three entries in `src/renderer/src/i18n.ts`: English, Português (Brasil), Español.
- Prefer existing components/helpers/styles over new dependencies.
- Keep `README.md`, `docs/DEVELOPMENT.md` and `docs/RELEASE_NOTES.md` in English; user-facing UI is localized.
- Do not edit generated `out/`, `dist/`, `release/` or `node_modules/` by hand; regenerate through scripts.
- Keep changes focused; update tests and docs in the same PR.

## Definition of done

- Behavior matches the request, including backward compatibility for saved JSON data.
- `npm run typecheck`, `npm test`, `npm run build` and `npm run smoke` pass.
- Regression tests added for the fixed case.
- i18n updated when UI text changes.
- PR linked, CI green and merged through the pull-request workflow.
- Release notes updated for user-visible changes.
