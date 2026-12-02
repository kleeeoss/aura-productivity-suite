# Changelog

All notable changes to **AURA — The Productivity Suite** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [2.0.0] - 2026-12-02

### Added
- **SQLite Persistence Engine & Boot Hydration Gate (`TauriSqliteDriver`, `bootstrap.ts`):**
  - Replaced primary `localStorage` store persistence with native SQLite via `@tauri-apps/plugin-sql` (`sql:default`, `sql:allow-execute`).
  - Added deterministic boot hydration gating (`bootState.ts`) so vault initialization, sync listeners, and store mutations never overwrite unhydrated storage or render partial defaults on startup failures.
  - Added atomic `localStorage` → SQLite migration (`sqliteMigration.ts` + Rust `write_migration_snapshot`) with automatic pre-migration snapshot backups.
- **Portable `.aura-sync` Archives & Google Drive E2EE Sync (`src/sync/`):**
  - Implemented `AuraPackageExporter` and `AuraPackageImporter` to bundle SQLite state and local vault Markdown/HTML/assets into portable `.aura-sync` archives.
  - Added RFC 8252 OAuth PKCE loopback (`oauth.rs`, `OAuthManager.ts`), Google Drive REST v3 / Changes API client (`GoogleDriveClient.ts`), CRDT merge logic (`crdt.ts`), WebCrypto encryption helpers (`crypto.ts`), `SyncEngine`, and `SyncStatusBadge`.
- **Native Android Companion Port (`scripts/build-android.ps1`):**
  - Added full `aarch64-linux-android` compilation and Gradle APK packaging pipeline (`dist:android`), releasing with a permanent Android release signing configuration (`aura-release.jks` + untracked `keystore.properties`) verified with `apksigner`.
  - Built mobile-first `MobileNavBar`, hardware back-button support, mobile tab sheet, and responsive settings/note/task layouts.
- **Obsidian-Grade Notes Upgrades:**
  - **Hierarchical Collapsible Vault Tree (`VaultTreeExplorer.tsx`):** Nested folder structure with indent guides, Expand/Collapse All controls, search pruning, ancestor auto-expansion, and HTML/pin/favorite badges.
  - **Fuzzy Quick Switcher (`Ctrl+O`, `QuickSwitcherModal.tsx`):** Search titles, aliases, headings, tags, and paths with active-tab or split-pane opening and instant note creation.
  - **Multi-Tab Bar & Split Panes (`NoteTabBar.tsx`):** Concurrent open tabs (`Ctrl+W`, `Ctrl+Tab`, dirty indicators) and desktop side-by-side Split Pane editing.
  - **Collapsible Right Inspector (`NotesInspectorPanel.tsx`):** Interactive heading Outline, `[[wiki-link]]` Backlinks & Outgoing links with snippets, and Visual YAML Frontmatter Properties editor.
  - **Slash Command Menu (`/`, `SlashCommandMenu.tsx`) & Clipboard Image Paste (`Ctrl+V`):** Block insertion popover and binary image embedding to vault `assets/` with MIME-aware cross-platform `Blob` URL previews.
  - **Folder / `.zip` Import & Live HTML/CSS/JS Rendering (`htmlAssetResolver.ts`, `HtmlPreviewFrame.tsx`):** Preserves companion `.css`, `.js`, `.mjs`, `.json`, images, fonts, and PDFs; renders interactive `.html`/`.htm` notes inside an isolated sandbox (`allow-scripts allow-forms allow-popups allow-modals`) with resolved local stylesheets (`@import` / `url()`), `defer` scripts, relative `fetch`/XHR vault bridge, anchor scrolling, and relative note links.
- **Suite Power Features:**
  - **Projects Workspace (`Projects.tsx`, `useProjectStore.ts`):** Project creation, statuses (`active`, `on-hold`, `completed`, `archived`), color tags, and linked task/focus progress rollups.
  - **Pre-Warmed Floating Quick Capture (`QuickCaptureView.tsx`, `Ctrl+Shift+Space`):** Compact frameless always-on-top Quick Note / Quick Task capture window synced safely against SQLite on every open/capture to avoid stale WebView overwrites.
  - **Natural-Language Task Parser & Recurring Tasks (`taskParser.ts`):** Parses dates, times, priorities, tags, projects, and recurring schedules with double-spawn prevention.
  - **Desktop Tray Residency & Single-Instance Guard (`desktop.rs`):** System tray icon + context menu (`Quick Note`, `Open AURA`, `Quit AURA`), *Minimize to Tray on Close*, and `tauri-plugin-single-instance` so relaunching focuses the running main window.

### Changed
- **Structural UI Overhaul & Custom UI Primitives (`src/components/ui/`):** Added accessible `Select`, `SegmentedControl`, `Slider`, `Checkbox`, and `CompactCalendar` primitives plus custom frameless desktop `Titlebar` and collapsible `Sidebar`.
- **16-Combination Multiverse Contrast Verification:** Audited and enforced semantic surface/text tokens across all 8 canonical theme worlds in both Dark and Light modes (`themeContrast.test.ts`).
- **Resizable Bento Dashboard & Widget Separation:** Upgraded Dashboard cards to support `S` / `M` / `L` / `Full` span resizing and separated **Weather** and **Calendar** into independently customizable, fluid-scaling cards.
- **Decoupled UI Scaling Overlay Wrapper:** Anchored `Titlebar`, `CommandPalette`, `MiniPlayer`, `MobileNavBar`, and Quick Capture modals outside the `uiScale` CSS transform container so desktop and mobile scaling (`80%–150%`) never clips viewports or breaks `position: fixed`.

---

## [1.2.0] - 2026-09-25

### Added
- Local-first `.md` Vault Architecture (`IVaultDriver`, `TauriVaultDriver`, atomic writes, `.trash/` recovery, Rust `notify-debouncer-mini` live file watcher).
- CodeMirror 6 Tri-Mode Editor (`Reading`, `Source`, `Split`) with offline KaTeX math rendering, interactive checklists, wiki-links (`[[...]]`), and contained raw HTML blocks.
- Interactive Notes Mind Map extension (`MindMapCanvas.tsx`, `layoutEngine.ts`) with bi-directional Markdown outline sync.
- Drag-and-drop Dashboard Edit Mode powered by `@dnd-kit`.
- Theme-decoupled Focus Spaces (`Deep Code`, `Study Sprint`, `Flow`) and resilient offline Weather caching.

### Removed
- Removed legacy Electron main/preload runtime files in favor of pure Tauri v2.

---

## [1.1.1] - 2026-08-18

### Added
- Multiverse Visual Engine across 10 orthogonal design dimensions and 8 canonical theme worlds (`Translucent Cockpit`, `Cyber-CLI 1984`, `Neo-Brutalist Studio`, `Editorial Broadsheet`, `Technical Blueprint`, `8-Bit Arcade`, `Obsidian Monolith`, `Zen Botanical`).
- Visual Matrix Specimen inspector and theme-adaptive Focus telemetry gauges.
