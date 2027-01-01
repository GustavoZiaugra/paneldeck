# Development workflow

PanelDeck uses a pull-request workflow with GitHub Actions CI. Do not push feature or fix commits directly to `main`.

## Requirements

- Node.js 24 and npm
- Git
- GitHub CLI (`gh`) for opening and checking pull requests

Install dependencies and verify the baseline locally:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## Branch and pull request workflow

1. Start from an up-to-date `main` and create a branch:

   ```bash
   git checkout main
   git pull --ff-only
   git checkout -b fix/short-description
   ```

2. Make the change and add or update tests. Run the same checks CI runs:

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

3. Commit, push the branch and open a pull request:

   ```bash
   git push -u origin fix/short-description
   gh pr create --fill
   ```

4. Wait for CI. The workflow in `.github/workflows/ci.yml` runs on every pull request and every push to `main`, on Node.js 24, and executes:

   - `npm ci` and Electron binary setup
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `xvfb-run --auto-servernum npm run smoke` (real Electron startup smoke test)

   Check it from the terminal with:

   ```bash
   gh pr checks --watch
   ```

5. **Only merge when CI is green.** If a check fails, fix the branch and push again until all checks pass. Merge only the verified PR, then update local `main`:

   ```bash
   gh pr merge --squash --delete-branch
   git checkout main
   git pull --ff-only
   ```

Do not use admin bypass or merge with failing/pending checks. Repository maintainers can also enable branch protection for `main` requiring the `Typecheck, test and build` check before merge.

## Test coverage

Tests use Vitest (`vitest.config.ts`). Node tests cover main-process logic; renderer tests use jsdom.

| Suite | Covers |
| --- | --- |
| `src/main/viewport.test.ts` | Desktop-mode page zoom calculation |
| `src/main/panels.test.ts` | Panel mount/viewport behavior, desktop mode, navigation reapply |
| `src/main/workspaces.test.ts` | Workspace data normalization, `desktopMode` migration/import |
| `src/main/updater.test.ts` | Update states, Windows installer launch/error handling, Linux fallback |
| `src/renderer/src/hooks/useZenReveal.test.tsx` | Zen edge-hover reveal state machine |
| `src/renderer/src/components/Sidebar.test.tsx` | Portaled workspace/account menus |
| `src/renderer/src/components/UpdatePopup.test.tsx` | Update popup visibility and actions |
| `scripts/smoke.mjs` | Real Electron startup: launches the app with a temp userData dir, waits for panels to mount and checks the process stays alive |

Run `npm test` for a single pass or `npm run test:watch` while developing. Run `npm run smoke` after `npm run build` to exercise the real Electron startup path (on headless Linux use `xvfb-run --auto-servernum npm run smoke`).

## Release process

1. Bump `version` in `package.json` and `package-lock.json`:

   ```bash
   npm version 0.1.x --no-git-tag-version
   ```

2. Update `docs/RELEASE_NOTES.md`.
3. Run typecheck, tests and build on the release branch and merge via a green PR.
4. Tag and push the release tag:

   ```bash
   git tag -a v0.1.x -m "PanelDeck v0.1.x"
   git push origin v0.1.x
   ```

5. Build release artifacts (`npm run build`, then electron-builder for macOS arm64/x64, Windows x64 NSIS and Linux x64 AppImage). On macOS, build the two DMG architectures separately to avoid concurrent `hdiutil` failures:

   ```bash
   npx electron-builder --mac dmg:arm64 --publish never
   npx electron-builder --mac dmg:x64 --publish never
   npx electron-builder --linux AppImage:x64 --publish never
   npx electron-builder --win nsis:x64 --publish never
   ```

6. Create a `release/` folder with the installers, `latest.yml`, `latest-linux.yml`, `RELEASE_NOTES.md`, and a `SHA256SUMS.txt` file; verify the DMGs with `hdiutil verify`.
7. Publish the GitHub Release with the artifacts and notes, for example:

   ```bash
   gh release create v0.1.x release/latest.yml release/latest-linux.yml \
     release/PanelDeck-* release/SHA256SUMS.txt \
     --title "PanelDeck v0.1.x" --notes-file docs/RELEASE_NOTES.md --latest
   ```

The `latest.yml` and `latest-linux.yml` assets are required for in-app auto-updates. macOS automatic updates are disabled for unsigned builds.
