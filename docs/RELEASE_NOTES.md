# PanelDeck v0.1.4

Clean-room, MIT-licensed multi-session desktop browser with workspaces.

## What's new in 0.1.4

- **Update popup:** when a new version is found, PanelDeck now opens an in-app popup with download progress, a **Later** button, and a **Restart and install** action when the update is ready. Installer failures are shown in the popup instead of closing silently.
- **Reliable Windows restart-to-update:** the updater now waits for the NSIS installer process to actually start before quitting, passes `--updated /S --force-run`, and reports an error if the installer cannot launch. Uncontrolled install-on-quit is disabled so updates are only applied when requested.
- Includes all v0.1.3 fixes: Zen top bar/sidebar hover reveal, saved per-account desktop mode, page-zoom desktop mode fixing clicks inside Twitch/embedded iframes, portaled workspace/account action menus, and the Vitest test suite.
- CI workflow and development workflow documentation (`docs/DEVELOPMENT.md`).
- Auto-update from 0.1.2+ continues to work; metadata (`latest.yml`, `latest-linux.yml`) is included below.

## Downloads

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `PanelDeck-0.1.4-mac-arm64.dmg` | Unsigned |
| macOS (Intel) | `PanelDeck-0.1.4-mac-x64.dmg` | Unsigned |
| Windows (x64) | `PanelDeck-Setup-0.1.4-x64.exe` | NSIS installer, unsigned |
| Linux (x64) | `PanelDeck-0.1.4-linux-x86_64.AppImage` | `chmod +x` and run |

Auto-update metadata assets (required by the app, no need to download manually): `latest.yml`, `latest-linux.yml`.
Checksums: see `SHA256SUMS.txt`.

## Install notes

- **macOS unsigned build:** Gatekeeper will block the first launch. Right-click the app → **Open**, or run:
  ```bash
  xattr -cr "/Applications/PanelDeck.app"
  ```
- **Windows unsigned build:** SmartScreen may warn. Click **More info → Run anyway**.
- **Linux AppImage:** `chmod +x PanelDeck-0.1.4-linux-x86_64.AppImage && ./PanelDeck-0.1.4-linux-x86_64.AppImage`.
- No license key, activation, account or internet connection required. Everything is local.

## Known limitations

- Binaries are not code-signed (no Apple Developer ID / Windows certificate configured).
- macOS automatic updates are disabled on unsigned builds.

## Disclaimer

Independent open-source project. Not affiliated with or endorsed by any third-party product; all trademarks belong to their respective owners.
