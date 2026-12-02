# AURA v2.0.0 — Cross-Platform SQLite Architecture, Android Port & Obsidian-Grade Suite

**AURA v2.0.0** marks the largest architectural and feature release in the suite's history—delivering a rock-solid **SQLite persistence layer**, **end-to-end encrypted Google Drive sync**, a full **native Android ARM64 port**, a **16-combination WCAG-contrast-checked UI overhaul**, **Obsidian-grade multi-tab/split Notes with live HTML+CSS+JS rendering**, **Projects**, **NLP/Recurring Tasks**, and a **desktop Tray + Global Quick Capture window (`Ctrl+Shift+Space`)**.

---

## Highlights Since v1.2.0

### 1. SQLite Storage Engine, Hydration Gate & Sync
* **Native SQLite Persistence (`TauriSqliteDriver`):** All 8 Zustand stores (`settings`, `tasks`, `projects`, `habits`, `journal`, `focus`, `activity`, `sync`) now persist cleanly in SQLite with a deterministic startup hydration gate (`bootstrapAppPersistence()`).
* **Zero-Loss Automatic Migration:** Automatically backs up legacy `localStorage` data to native snapshots before migrating seamlessly to SQLite.
* **Portable `.aura-sync` Bundles & Google Drive Sync:** Export/import full-suite `.aura-sync` packages (settings, stores, and vault notes/assets) or synchronize directly with Google Drive using RFC 8252 OAuth PKCE, optional AES-GCM passphrase encryption, and CRDT conflict resolution.

### 2. Native Android Port & Structural UI Overhaul
* **Android ARM64 APK (`AURA_2.0.0_arm64.apk`):** Full shared Rust + TypeScript build signed with AURA's permanent release keystore (`aura-release.jks`), featuring a 5-tab thumb-zone bottom bar, Android hardware back-button support, and mobile tab/inspector sheets.
* **Custom UI Primitives & 16-Combo Multiverse Contrast:** All 8 canonical theme worlds (`Translucent Cockpit`, `Cyber-CLI 1984`, `Neo-Brutalist Studio`, `Editorial Broadsheet`, `Technical Blueprint`, `8-Bit Arcade`, `Obsidian Monolith`, `Zen Botanical`) in both **Dark** and **Light** modes (`16` combinations) use semantic contrast tokens and custom accessible `Select`, `SegmentedControl`, `Slider`, and `CompactCalendar` controls.
* **Resizable Bento Dashboard + Standalone Widgets:** Resize Dashboard cards across `S`, `M`, `L`, and `Full` widths alongside `@dnd-kit` reordering, with **Weather** and **Calendar** split into independent, proportionally scaling widgets.
* **Clean Viewport Scaling (`80%–150%`):** Decoupled fixed overlays (`Titlebar`, `CommandPalette`, `MiniPlayer`, `MobileNavBar`, Quick Capture modal) from the workspace scale wrapper so Android and high-DPI PC layouts never clip or distort.

### 3. Obsidian-Grade Notes & Live HTML/CSS/JS Vault
* **Hierarchical Collapsible Vault Tree:** Nested folder hierarchy with indent guides, `Expand` / `Collapse` All controls, natural numeric sorting, search-time folder pruning, and HTML/pin badges.
* **Quick Switcher (`Ctrl+O`), Multi-Tab Bar & Split Panes:** Fuzzy-jump across titles, aliases, headings, tags, and paths; manage open tabs (`Ctrl+W`, `Ctrl+Tab`); and edit side-by-side in Split Panes.
* **Collapsible Right Inspector:** Interactive `H1`–`H6` Outline, `[[wiki-link]]` Backlinks & Outgoing Links with line snippets, and Visual Frontmatter Properties editor.
* **Slash Menu (`/`) & Clipboard Image Paste (`Ctrl+V`):** Fast block insertion plus automatic `assets/` binary image saving rendered reliably across Windows and Android.
* **Folder / `.zip` Import & Interactive HTML+CSS+JS Notes:** Import full folders or `.zip` archives preserving `.css`, `.js`, `.json`, fonts, images, and PDFs; preview `.html`/`.htm` notes inside an isolated sandbox (`allow-scripts allow-forms allow-popups allow-modals`, omitting `allow-same-origin`) with local stylesheet/script/image resolution, external CDN support, and `postMessage` vault asset loading + relative note navigation.

### 4. Projects, NLP Quick Capture, Tray & Single-Instance Guard
* **Projects Hub:** Track projects (`Active`, `On Hold`, `Done`, `Archived`), colors, linked task progress, and focus time.
* **Global Hotkey (`Ctrl+Shift+Space`) & Pre-Warmed Quick Capture Window:** Instant always-on-top Quick Note / Quick Task window synchronized live with SQLite so concurrent captures never overwrite main-window state.
* **NLP Task Parser & Recurring Tasks:** Parse dates, times, priorities, `#tags`, `+project`, and schedules (`every day`, `weekdays`, `every week`, `every month`) with double-spawn protection.
* **System Tray & Desktop Single-Instance Guard:** Close-to-tray minimization on Windows (`Minimize to Tray on Close`) and single-instance focus restoration via `tauri-plugin-single-instance`.

---

## Downloads & Integrity

| Platform | Artifact | Format |
| :--- | :--- | :--- |
| **Windows (x64)** | `AURA_2.0.0_x64-setup.exe` | NSIS Installer (Recommended) |
| **Windows (x64)** | `AURA_standalone.exe` | Portable Single Executable |
| **Android (ARM64)** | `AURA_2.0.0_arm64.apk` | Signed Release APK (`CN=AURA, OU=Release`) |
| **Checksums** | `SHA256SUMS.txt` | SHA-256 verification digests for all release binaries |

> **Android Upgrade Note:** If you previously installed a `1.x` APK signed with the Android Debug key, uninstall it once before sideloading `AURA_2.0.0_arm64.apk`. All future releases signed with AURA's permanent `aura-release.jks` certificate will update cleanly in-place.
