# PanelDeck v0.1.3

Clean-room, MIT-licensed multi-session desktop browser with workspaces.

## What's new in 0.1.3

- **Clean screen (Zen) mode reveal fixed:** the top bar and sidebar now stay visible while the pointer is over them, instead of flickering and closing as soon as the cursor leaves the edge hover strip. This also fixes reopening the sidebar over large browser panels.
- Reveal strips are only active while the corresponding chrome is hidden; leaving the revealed top bar or sidebar collapses it cleanly.
- Disabling Zen or auto-reveal now resets any active reveal state.
- **Desktop mode saved per account:** the desktop resolution toggle on each panel now persists with the account, so reopened accounts and workspaces keep desktop mode without clicking it again.
- **Desktop mode interaction fixed:** desktop mode now uses standard page zoom instead of Chromium device emulation scaling, fixing offset clicks inside embedded iframes and players such as the Twitch window. Zoom is reapplied after navigations.
- **Workspace and account action menus fixed:** the `...` menu next to a workspace (e.g. `Main — 3 de 3 abertas`) and account action menus now render in a fixed portal instead of being clipped by the scrollable sidebar list, and close on outside click, Escape or resize.
- **Test suite added:** Vitest coverage for Zen reveal state, workspace data migration/import, panel viewport/desktop mode behavior, and sidebar portal menus (`npm test`).
- Auto-update from 0.1.2+ continues to work; metadata (`latest.yml`, `latest-linux.yml`) is included below.

## Downloads

| Platform | File | Notes |
| --- | --- | --- |
| macOS (Apple Silicon) | `PanelDeck-0.1.3-mac-arm64.dmg` | Unsigned |
| macOS (Intel) | `PanelDeck-0.1.3-mac-x64.dmg` | Unsigned |
| Windows (x64) | `PanelDeck-Setup-0.1.3-x64.exe` | NSIS installer, unsigned |
| Linux (x64) | `PanelDeck-0.1.3-linux-x86_64.AppImage` | `chmod +x` and run |

Auto-update metadata assets (required by the app, no need to download manually): `latest.yml`, `latest-linux.yml`.
Checksums: see `SHA256SUMS.txt`.

## Install notes

- **macOS unsigned build:** Gatekeeper will block the first launch. Right-click the app → **Open**, or run:
  ```bash
  xattr -cr "/Applications/PanelDeck.app"
  ```
- **Windows unsigned build:** SmartScreen may warn. Click **More info → Run anyway**.
- **Linux AppImage:** `chmod +x PanelDeck-0.1.3-linux-x86_64.AppImage && ./PanelDeck-0.1.3-linux-x86_64.AppImage`.
- No license key, activation, account or internet connection required. Everything is local.

## Known limitations

- Binaries are not code-signed (no Apple Developer ID / Windows certificate configured).
- macOS automatic updates are disabled on unsigned builds.

## Disclaimer

Independent open-source project. Not affiliated with or endorsed by any third-party product; all trademarks belong to their respective owners.
