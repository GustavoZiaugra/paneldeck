# PanelDeck v0.1.5

Clean-room, MIT-licensed multi-session desktop browser with workspaces.

## What's new in 0.1.5

- **Critical startup crash fixed:** PanelDeck 0.1.3 and 0.1.4 called `webContents.disableDeviceEmulation()` on freshly-created panel views during startup, which could segfault Electron immediately (no window opened). Desktop mode now uses page zoom only and never invokes device-emulation APIs. **If you are on 0.1.3 or 0.1.4, download and install 0.1.5 manually.**
- **Update popup:** when a new version is found, PanelDeck opens an in-app popup with download progress, **Later**, and **Restart and install** when ready, plus installer error feedback.
- **Reliable Windows restart-to-update:** the updater waits until the NSIS installer process actually starts before quitting, passes `--updated /S --force-run`, and keeps the app open with an error if launch fails. Uncontrolled install-on-quit is disabled.
- Includes all previous fixes: Zen top bar/sidebar hover reveal, saved per-account desktop mode, page-zoom desktop mode fixing clicks inside Twitch/embedded iframes, portaled workspace/account action menus, Vitest coverage, GitHub Actions CI and development workflow docs.
- Auto-update from 0.1.2 and 0.1.5+ continues to work; metadata (`latest.yml`, `latest-linux.yml`) is included below.

## Downloads

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `PanelDeck-0.1.5-mac-arm64.dmg` | Unsigned |
| macOS (Intel) | `PanelDeck-0.1.5-mac-x64.dmg` | Unsigned |
| Windows (x64) | `PanelDeck-Setup-0.1.5-x64.exe` | NSIS installer, unsigned |
| Linux (x64) | `PanelDeck-0.1.5-linux-x86_64.AppImage` | `chmod +x` and run |

Auto-update metadata assets (required by the app, no need to download manually): `latest.yml`, `latest-linux.yml`.
Checksums: see `SHA256SUMS.txt`.

## Install notes

- **macOS unsigned build:** Gatekeeper will block the first launch. Right-click the app → **Open**, or run:
  ```bash
  xattr -cr "/Applications/PanelDeck.app"
  ```
- **Windows unsigned build:** SmartScreen may warn. Click **More info → Run anyway**.
- **Linux AppImage:** `chmod +x PanelDeck-0.1.5-linux-x86_64.AppImage && ./PanelDeck-0.1.5-linux-x86_64.AppImage`.
- No license key, activation, account or internet connection required. Everything is local.

## Known limitations

- Binaries are not code-signed (no Apple Developer ID / Windows certificate configured).
- macOS automatic updates are disabled on unsigned builds.

## Disclaimer

Independent open-source project. Not affiliated with or endorsed by any third-party product; all trademarks belong to their respective owners.
