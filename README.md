<div align="center">

  <img src="./assets/icon.png" alt="AURA Logo" width="128" style="border-radius: 24px;" />

  # AURA v2.0.0
  ### *Local-First Knowledge Vault, Obsidian-Grade Notes, SQLite Persistence & Cross-Platform Productivity Suite*

  [![React 19](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
  [![Tauri v2](https://img.shields.io/badge/Tauri_v2-24C8D8?style=for-the-badge&logo=tauri&logoColor=white)](https://tauri.app/)
  [![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](https://www.sqlite.org/)
  [![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Android APK](https://img.shields.io/badge/Android-ARM64_Release-3DDC84?style=for-the-badge&logo=android&logoColor=white)](#%EF%B8%8F-downloads--installation)
  [![License: MIT](https://img.shields.io/badge/License-MIT-10b981.svg?style=for-the-badge)](./LICENSE)

  **A cross-platform (Windows + Android) productivity workspace combining a customizable Bento Dashboard, Drift-Immune Pomodoro Timer, Natural-Language & Recurring Tasks, Projects Hub, Procedural Web Audio Synthesis, End-to-End Encrypted Google Drive Sync, SQLite Storage, an Obsidian-Grade Markdown/HTML Vault with Mind Maps, and the 16-Combination Multiverse Visual Engine.**

  [Downloads](#-downloads--installation) • [Dashboard & Power Features](#-bento-dashboard-projects--quick-capture) • [Obsidian-Grade Vault](#-obsidian-grade-notes--live-htmlcssjs-vault) • [Android Port](#-native-android-companion) • [Multiverse Visual Engine](#-multiverse-visual-engine-16-combinations) • [Storage & Sync](#-sqlite-persistence--e2ee-sync) • [Local Development](#-local-development)

</div>

---

<div align="center">
  <img src="./screenshots/pc-dashboard.png" alt="AURA v2.0.0 Windows Desktop Dashboard" width="100%" style="border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,0.4);" />
  <p><em>AURA v2.0.0 Bento Dashboard: Customizable drag-and-drop & resizable cards, independent Weather and Calendar widgets, Productivity Score telemetry, Quick Capture bar, and native frameless window chrome.</em></p>
</div>

---

## ⚡ Downloads & Installation

AURA v2.0.0 ships as native lightweight binaries for **Windows (x64)** and **Android (ARM64)** powered by **Tauri v2**, native OS WebViews, and Rust.

👉 **[Download the Latest Release (v2.0.0)](https://github.com/kleeeoss/aura-productivity-suite/releases/latest)**

| Platform | Asset | Format | Notes |
| :--- | :--- | :--- | :--- |
| **Windows (x64)** | [`AURA_2.0.0_x64-setup.exe`](https://github.com/kleeeoss/aura-productivity-suite/releases/download/v2.0.0/AURA_2.0.0_x64-setup.exe) | NSIS Installer | **Recommended for PC.** Installs Start Menu & Desktop shortcuts, system tray integration, and global Quick Capture shortcut. |
| **Windows (x64)** | [`AURA_standalone.exe`](https://github.com/kleeeoss/aura-productivity-suite/releases/download/v2.0.0/AURA_standalone.exe) | Portable EXE | Zero-install single executable for direct execution or portable drives. |
| **Android (ARM64)** | [`AURA_2.0.0_arm64.apk`](https://github.com/kleeeoss/aura-productivity-suite/releases/download/v2.0.0/AURA_2.0.0_arm64.apk) | Signed Release APK | Signed with the permanent AURA release keystore (`CN=AURA, OU=Release`). Verify integrity against `SHA256SUMS.txt`. |

> **Android Upgrade Note:** v2.0.0 introduces a permanent release signing certificate (`aura-release.jks`). If upgrading from a prior debug-signed 1.x preview build, uninstall the old debug APK once before installing v2.0.0; future v2.x releases upgrade cleanly in-place.

---

## 🚀 What's New in AURA v2.0.0

AURA v2.0.0 is a ground-up platform upgrade over v1.2.0 spanning three major engineering milestones:

1. **SQLite Persistence, Boot Gate & Encrypted Cloud Sync:** Eliminated fragile synchronous `localStorage` primary writes in favor of Rust-backed SQLite storage (`TauriSqliteDriver`), atomic startup migration (`sqliteMigration.ts`), portable `.aura-sync` archive export/import, and Google Drive OAuth PKCE synchronization with CRDT conflict resolution.
2. **Structural UI Overhaul & Full Android Port:** Rebuilt core UI primitives, contrast-checked all 16 Theme × Mode palettes (`8` theme worlds × Light/Dark), added an independently resizable Bento Dashboard with separate Weather & Calendar cards, and shipped a complete native Android APK with thumb-zone navigation.
3. **Obsidian-Grade Notes & Desktop Power Features:** Added collapsible hierarchical vault tree navigation, `Ctrl+O` Fuzzy Quick Switcher, Multi-Tab & Split Pane editing, Collapsible Right Inspector (Outline + Backlinks + Visual Frontmatter), `/` Slash Commands, Clipboard Image Paste, whole-folder & `.zip` imports with live interactive CSS/JS/HTML note rendering, a dedicated Projects workspace, NLP task parsing with recurring schedules, desktop System Tray residency, single-instance protection, and an always-ready Global Quick Capture window (`Ctrl+Shift+Space`).

---

## 📚 Obsidian-Grade Notes & Live HTML/CSS/JS Vault

<div align="center">
  <img src="./screenshots/pc-notes.png" alt="AURA v2.0.0 Notes Workspace with Collapsible Tree, Multi-Tabs, CodeMirror 6 and KaTeX" width="100%" style="border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,0.4);" />
  <p><em>Obsidian-Grade Notes Workspace: Hierarchical collapsible vault explorer with indent guides, open note tab bar, Ctrl+O Quick Switcher, Split Pane editing, Right Inspector, offline KaTeX math, and interactive Mind Maps.</em></p>
</div>

### 🔑 Core Vault & Editor Capabilities
- **Obsidian-Style Hierarchical Vault Tree (`VaultTreeExplorer`):** Deeply nested directory tree with collapsed-by-default folders, vertical indent guides, natural numeric sorting, Expand/Collapse All toggle, search pruning with automatic ancestor expansion, and `HTML` / `Pin` / `Star` badges.
- **Quick Switcher (`Ctrl+O`):** Fuzzy search across note titles, folder paths, frontmatter aliases, tags, and Markdown headings with `Enter` to open or `Ctrl+Enter`/`Shift+Enter` to open directly into a Split Pane.
- **Multi-Tab Bar & Desktop Split View:** Manage multiple open `.md` and `.html` documents with dirty-save indicators, `Ctrl+W` / `Ctrl+Tab` navigation, and side-by-side Split Panes (`Split Pane`).
- **Collapsible Right Inspector:**
  - **Outline:** Live clickable `H1`–`H6` heading tree synchronized with scroll offsets.
  - **Backlinks & Outgoing Links:** Vault-wide `[[wiki-link]]` scanner displaying surrounding line context snippets.
  - **Visual Frontmatter Properties:** Cleanly edit YAML frontmatter (`tags`, `aliases`, `status`, custom fields) without disturbing document content.
- **Slash Command Palette (`/`) & Clipboard Image Paste (`Ctrl+V`):** Type `/` for headings, callouts, checklists, tables, fenced code blocks, dividers, or ISO date stamps; paste clipboard images directly into vault `assets/` with automatic MIME-safe cross-platform `Blob` URL rendering on Windows and Android.
- **Whole-Folder / `.zip` Import & Full HTML/CSS/JS Rendering:** Import individual `.md`/`.txt`/`.html`/`.zip` files or entire nested folders (`webkitdirectory`) including companion stylesheets, scripts, JSON datasets, fonts, images, and PDFs. `.html` / `.htm` notes render cleanly inside an isolated sandbox (`allow-scripts allow-forms allow-popups allow-modals`, without `allow-same-origin`) that resolves local relative CSS `@import` / `url(...)`, `defer` scripts, images, relative `fetch(...)`/`XHR` calls, anchor scrolling, and sibling note links.
- **Interactive Mind Map Extension:** Toggle any Markdown note into an interactive SVG radial/hierarchical Mind Map with bi-directional outline synchronization, collision-free layout, drag positioning, zoom/pan, and wiki-link navigation.
- **Atomic File Writes & `.trash/` Recovery:** All disk writes stage through temporary files before atomic rename alongside a Rust `notify-debouncer-mini` filesystem watcher for live external sync (Obsidian, VS Code, Git).

---

## 🧩 Bento Dashboard, Projects & Quick Capture

<div align="center">
  <img src="./screenshots/pc-projects-quicknote.png" alt="AURA v2.0.0 Projects Workspace and Floating Quick Capture Window" width="100%" style="border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,0.4);" />
  <p><em>Projects Hub & Pre-Warmed Quick Capture Window: Manage multi-task projects alongside a frameless always-on-top Quick Note / Quick Task capture window summoned globally with Ctrl+Shift+Space.</em></p>
</div>

### 🛠 Suite Power Workflows
- **Resizable Bento Dashboard:** Drag-and-drop widget reordering (`@dnd-kit`), per-card span controls (`S` / `M` / `L` / `Full`), visibility toggles, and independent **Weather** and **Calendar** cards that scale proportionally to any crop.
- **Projects Workspace (`Projects`):** Organize tasks into color-coded projects tracked across `Active`, `On Hold`, `Done`, and `Archived` statuses with live progress indicators and focus hour rollups.
- **Always-Ready Quick Capture (`Ctrl+Shift+Space`) & System Tray:**
  - Pre-warmed frameless capture window on desktop with Always-on-Top pin control and live SQLite synchronization so concurrent edits between windows never overwrite each other.
  - Captures directly into `Quick Notes/Inbox.md`, standalone Markdown notes, or NLP-parsed tasks.
  - **System Tray & Single-Instance Guard:** Closing the main window minimizes cleanly to the Windows tray when *Minimize to Tray on Close* is enabled; relaunching AURA focuses the running tray instance instead of spawning a duplicate process.
- **Natural-Language Task Parser & Recurring Schedules:** Parse natural dates (`today`, `tomorrow`, `next mon`), clock times (`5pm`, `14:30`), priorities (`!high`, `p1`), tags (`#study`), projects (`+capstone`), and recurrence (`every day`, `weekdays`, `every week`, `every month`), with double-spawn-safe completion rules.

---

## 📱 Native Android Companion

<div align="center">

| **Android Dashboard** | **Android Vault & Offline KaTeX** |
| :---: | :---: |
| <img src="./screenshots/android-dashboard.png" alt="AURA Android Dashboard" width="320" style="border-radius: 12px;" /> | <img src="./screenshots/android-notes-or-tasks.png" alt="AURA Android Notes Reader with Offline KaTeX" width="320" style="border-radius: 12px;" /> |
| *Responsive Bento Cockpit & 5-Tab Thumb-Zone Bottom Bar* | *Offline Mathematical Rendering, Folder Tree, `.zip` Import & HTML+CSS+JS Preview* |

</div>

- **Full Feature Parity on ARM64:** Shared Rust backend (`vault.rs`, SQLite persistence, Google Drive sync, `.aura-sync` packages) compiled directly for `aarch64-linux-android`.
- **Mobile-First Navigation & Scaling:** Fixed bottom navigation bar (`Dashboard`, `Notes`, `Tasks`, `Focus`, `More`), Android hardware back-button support, mobile open-tabs drawer, and viewport-safe UI scaling (`80%–150%`).

---

## 🌌 Multiverse Visual Engine (16 Combinations)

<div align="center">
  <img src="./screenshots/pc-multiverse.png" alt="AURA Multiverse Visual Engine Settings" width="100%" style="border-radius: 12px; box-shadow: 0 12px 32px rgba(0,0,0,0.4);" />
  <p><em>Multiverse Visual Engine: 8 canonical theme worlds × Dark and Light modes (16 WCAG-contrast-verified palettes), live Visual Matrix Specimen, 4-tier typography customization, custom accent colors, and UI scaling.</em></p>
</div>

Every theme world coordinates geometry, borders, shadows, textures, motion timing, and theme-native telemetry across **8 Canonical Worlds × 2 Color Modes (16 combinations)**:

- **Translucent Cockpit** — *Aerospace Flight HUD with frosted surfaces & orbital progress arcs*
- **Terminal / Cyber-CLI 1984** — *VT220 phosphor console with zero-latency step transitions & ASCII meters*
- **Neo-Brutalist Studio** — *High-contrast 3px solid borders, hard 4px offset shadows & segmented blocks*
- **Editorial Broadsheet** — *Serif literary sanctuary with hairline rules & warm paper grain*
- **Technical Blueprint** — *CAD coordinate grid with dashed drafting lines & caliper telemetry*
- **8-Bit Arcade** — *Retro stepped pixel frames & XP/HP heart bars*
- **Obsidian Monolith** — *True `#000000` OLED nocturnal workspace with crisp laser borders*
- **Zen Botanical** — *Wabi-sabi organic pebble radii with water-basin ripple focus rings*

---

## 🔒 SQLite Persistence & E2EE Sync

- **SQLite State Engine + Boot Gate:** All 8 Zustand application stores (`settings`, `tasks`, `projects`, `habits`, `journal`, `focus`, `activity`, `sync`) hydrate deterministically through `bootstrapAppPersistence()` with zero silent fallbacks before rendering the workspace.
- **Zero-Loss Upgrade Migration:** Upgrading from v1.x safely snapshots legacy `localStorage` data inside the app data directory via Rust before migrating cleanly into SQLite.
- **Google Drive Sync & Portable `.aura-sync` Bundles:** Optional local-password passphrase encryption (WebCrypto PBKDF2 + AES-GCM), CRDT conflict resolution, and offline-capable `.aura-sync` full-suite archive export/import including settings, SQLite stores, and vault Markdown/HTML assets.

---

## ✨ Core Suite Modules

| Module | Key Highlights |
| :--- | :--- |
| **Dashboard** | Customizable Bento Grid, Productivity Score, Focus Today, Target Tasks, Daily Overview, separate Weather (30m cache + offline fallback) & Calendar widgets, Recent Activity Feed |
| **Focus Suite** | Drift-immune `Date.now()` timestamp timer, theme-adaptive telemetry, Focus Spaces (`Deep Code`, `Study Sprint`, `Flow`), HTML5 audio visualizer, procedural White/Pink/Brownian noise synthesis, Spotify/YouTube Mini-Player |
| **Tasks & Projects** | Kanban + List workflows, Task Details Drawer, NLP quick parsing, recurring tasks, project grouping & progress rollups |
| **Notes & Mind Map** | Plain `.md` & `.html` local vault, collapsible tree explorer, `Ctrl+O` Switcher, multi-tabs & Split Panes, Outline/Backlinks/Frontmatter Inspector, `/` slash menu, clipboard images, SVG Mind Map |
| **Habits & Journal** | Timezone-safe calendar streaks, achievement tracking, structured daily reflections & mood tags |
| **Statistics** | 90-day Deep Work contribution heatmap, focus category breakdowns, Week/Month/Year segmented trends |

---

## 🏛 Cross-Platform Architecture Matrix

| Target | Toolchain | Output Location | Notes |
| :--- | :--- | :--- | :--- |
| **Windows Desktop (x64)** | Tauri v2 + Rust + WebView2 | `Builds/Tauri/` | NSIS Setup EXE & Portable Standalone EXE; System Tray, Global Hotkey, Single-Instance Guard |
| **Android (ARM64)** | Tauri v2 + NDK + Gradle | `Builds/Android/` | Signed `arm64-v8a` APK (`tauri/custom-protocol`), SQLite storage, responsive bottom nav |
| **Web SPA** | Vite 8 + React 19 + TS | `dist/` | Used for browser development and automated CI validation |

---

## 💻 Local Development

### Prerequisites
- [Node.js](https://nodejs.org/) v22+
- [Rust & Cargo](https://www.rust-lang.org/tools/install) (with MSVC Build Tools on Windows)
- **For Android builds:** Java JDK 21 LTS, Android SDK (API 34–36) + Build-Tools, Android NDK (side-by-side), and `rustup target add aarch64-linux-android`

### Common Commands
```bash
# Install dependencies
npm install

# Start Vite dev server
npm run dev

# Launch desktop Tauri development app
npm run tauri dev

# Verify version parity across package.json, tauri.conf.json, Cargo.toml
npm run verify-version

# Run Oxlint checks
npm run lint

# Run Vitest unit & integration test suite
npm test

# Run Rust backend unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Build production web bundle (outputs dist/)
npm run build

# Build Windows NSIS Setup + Standalone EXE (outputs Builds/Tauri/)
npm run dist:tauri

# Build release-signed Android APK (outputs Builds/Android/)
npm run dist:android

# Build both Windows and Android release targets sequentially
npm run dist:all
```

> 📖 For an architectural narrative of AURA's evolution and past iterations, see [`iterations.md`](./iterations.md) and [`CHANGELOG.md`](./CHANGELOG.md).

---

## 🤝 Contributing & License

Issues and pull requests are welcome at [kleeeoss/aura-productivity-suite](https://github.com/kleeeoss/aura-productivity-suite/issues).

Licensed under the **MIT License** — see [`LICENSE`](./LICENSE).
