# PanelDeck v0.1.2

Clean-room, MIT-licensed multi-session desktop browser with workspaces.

## What's new in 0.1.2

- **Embedded video and multi-panel rendering fixed on Windows:** disabled Chromium's native window occlusion tracker (`CalculateNativeWinOcclusion`), which could falsely mark sibling panel views as hidden when using the auto grid layout. This throttled games and embedded players — such as the Twitch broadcast window inside Huntera — while a single panel worked fine.
- **Autoplay allowed in panels:** embedded players (e.g. Twitch via `player.twitch.tv`) can start playback without an extra click (`autoplay-policy=no-user-gesture-required`).
- **Global Chrome user agent fallback** applied to every web contents, including popups and nested frames.
- **High performance GPU preference (Windows):** setting restored from the original feature set — registers PanelDeck under Windows "Graphics settings" as high performance; defaults to on and has a toggle in Settings → General.
- Auto-update from 0.1.1+ continues to work; metadata (`latest.yml`, `latest-linux.yml`) is included below.

## Downloads

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `PanelDeck-0.1.2-mac-arm64.dmg` | Unsigned |
| macOS (Intel) | `PanelDeck-0.1.2-mac-x64.dmg` | Unsigned |
| Windows (x64) | `PanelDeck-Setup-0.1.2-x64.exe` | NSIS installer, unsigned |
| Linux (x64) | `PanelDeck-0.1.2-linux-x86_64.AppImage` | `chmod +x` and run |

Auto-update metadata assets (required by the app, no need to download manually): `latest.yml`, `latest-linux.yml`.
Checksums: see `SHA256SUMS.txt`.

## Install notes

- **macOS unsigned build:** Gatekeeper will block the first launch. Right-click the app → **Open**, or run:
  ```bash
  xattr -cr "/Applications/PanelDeck.app"
  ```
- **Windows unsigned build:** SmartScreen may warn. Click **More info → Run anyway**.
- **Linux AppImage:** `chmod +x PanelDeck-0.1.2-linux-x86_64.AppImage && ./PanelDeck-0.1.2-linux-x86_64.AppImage`.
- No license key, activation, account or internet connection required. Everything is local.

## Known limitations

- Binaries are not code-signed (no Apple Developer ID / Windows certificate configured).
- macOS automatic updates are disabled on unsigned builds.

## Disclaimer

Independent open-source project. Not affiliated with or endorsed by any third-party product; all trademarks belong to their respective owners.
