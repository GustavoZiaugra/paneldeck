# PanelDeck v0.1.1

Clean-room, MIT-licensed multi-session desktop browser with workspaces.

## What's new in 0.1.1

- **Fixed typing focus in panels:** clicking into Account 2/3/4 now accepts keyboard input instead of only allowing typing in the first panel. Interaction events no longer re-add the native view (which stole keyboard focus on Windows), and clicking a panel explicitly focuses its web contents.
- **Panels now report bounds as soon as they finish mounting**, avoiding stale viewport sizes right after startup.
- **Built-in auto-updater (`electron-updater`):**
  - Windows installer and Linux AppImage check GitHub Releases at startup and every 4 hours, download updates in the background, and install from **Settings → Updates → Restart and install**.
  - macOS automatic updates require a signed build, so macOS DMGs are manual downloads for now.
  - Note: v0.1.0 had no updater — installing 0.1.1 once enables automatic updates for all future versions.

## Downloads

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `PanelDeck-0.1.1-mac-arm64.dmg` | Unsigned |
| macOS (Intel) | `PanelDeck-0.1.1-mac-x64.dmg` | Unsigned |
| Windows (x64) | `PanelDeck-Setup-0.1.1-x64.exe` | NSIS installer, unsigned |
| Linux (x64) | `PanelDeck-0.1.1-linux-x86_64.AppImage` | `chmod +x` and run |

Auto-update metadata assets (required by the app, no need to download manually): `latest.yml`, `latest-linux.yml`.
Checksums: see `SHA256SUMS.txt`.

## Install notes

- **macOS unsigned build:** Gatekeeper will block the first launch. Right-click the app → **Open**, or run:
  ```bash
  xattr -cr "/Applications/PanelDeck.app"
  ```
- **Windows unsigned build:** SmartScreen may warn. Click **More info → Run anyway**.
- **Linux AppImage:** `chmod +x PanelDeck-0.1.1-linux-x86_64.AppImage && ./PanelDeck-0.1.1-linux-x86_64.AppImage`.
- No license key, activation, account or internet connection required. Everything is local.

## Highlights

- Workspaces and isolated per-account sessions
- Grid, single, columns, rows and free-form panel layouts
- Reminders with native notifications
- Built-in spreadsheet with formulas and CSV import/export
- Chromium extension manager (MV2/MV3 unpacked)
- Download manager, lite mode, zen mode, 3 languages, custom app icon

## Known limitations

- Binaries are not code-signed (no Apple Developer ID / Windows certificate configured).
- macOS automatic updates are disabled on unsigned builds.

## Disclaimer

Independent open-source project. Not affiliated with or endorsed by any third-party product; all trademarks belong to their respective owners.
