# PanelDeck v0.1.0

First public release. Clean-room, MIT-licensed multi-session desktop browser with workspaces.

## Artifacts

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `PanelDeck-0.1.0-mac-arm64.dmg` / `.zip` | Unsigned |
| macOS (Intel) | `PanelDeck-0.1.0-mac-x64.dmg` / `.zip` | Unsigned |
| Windows (x64) | `PanelDeck-Setup-0.1.0-x64.exe` | NSIS installer, unsigned |
| Windows (x64 portable) | `PanelDeck-0.1.0-win-x64.zip` | Unzip and run |
| Linux (x64) | `PanelDeck-0.1.0-linux-x86_64.AppImage` | `chmod +x` and run |
| Linux (x64 portable) | `PanelDeck-0.1.0-linux-x64.tar.gz` | Extract and run `paneldeck` |

Checksums: see `SHA256SUMS.txt`.

## Install notes

- **macOS unsigned build:** Gatekeeper will block the first launch. Right-click the app → **Open**, or run:
  ```bash
  xattr -cr "/Applications/PanelDeck.app"
  ```
- **Windows unsigned build:** SmartScreen may warn. Click **More info → Run anyway**.
- **Linux AppImage:** `chmod +x PanelDeck-0.1.0-linux-x86_64.AppImage && ./PanelDeck-0.1.0-linux-x86_64.AppImage`.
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
- No auto-update feed configured.

## Disclaimer

Independent open-source project. Not affiliated with or endorsed by any third-party product; all trademarks belong to their respective owners.
