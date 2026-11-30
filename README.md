# Kazi Desk

**Kazi Desk** is an offline-first, 100% client-side productivity toolkit for students, professionals, and small businesses. Every file operation runs directly in the browser using JavaScript, Web Workers, and WebAssembly — user files are never uploaded to any server.

## Architecture

- **`src/platform/`**: Platform abstraction layer (`PlatformService`) isolating file dialogs, directory access, notifications, background tasks, and screen/camera/mic capture.
  - `web.ts`: Browser implementation using the File System Access API (with `<input>` / `<a download>` fallbacks), Web Notifications, and `navigator.mediaDevices`.
  - `desktop.ts`: Tauri v2 stub ready to wire native filesystem, system tray notifications, and background daemons.
- **`src/store/`**:
  - `db.ts`: Dexie.js IndexedDB schema storing notes, to-dos, reminders, focus sessions, semesters, courses, grading scales, recent files, and settings.
  - `backup.ts`: Single-file encrypted backup export/import using PBKDF2-SHA256 (310,000 iterations) and AES-GCM (256-bit).
- **`src/workers/`**:
  - `pdfWorker.ts`: Dedicated Web Worker running `pdf-lib` operations (merge, split, stream compression, page reordering/rotation/deletion, watermarks, page numbers, signatures, AcroForm filling).
  - `imageWorker.ts`: `OffscreenCanvas` Web Worker for non-blocking batch image resizing and compression.
- **`src/modules/`**: Lazy-loaded feature modules organized by category (`files/`, `capture/`, `planning/`, `records/`, `precision/`, `dashboard/`, `settings/`).
- **Offline PWA (`vite-plugin-pwa`)**: Precaches the app shell, assets, and workers so Kazi Desk runs offline after the first load.

## Running Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Wrapping Kazi Desk as a Windows Desktop App with Tauri v2

1. **Install Rust & Prerequisites (Windows)**:
   - Install [Rust](https://rustup.rs/) (`rustup-init.exe`).
   - Ensure Microsoft Edge WebView2 and Visual Studio C++ Build Tools are installed.
2. **Add Tauri CLI & Initialize**:
   ```bash
   npm install -D @tauri-apps/cli
   npx tauri init
   ```
   - Set **Web assets location** (`frontendDist`) to `../dist`.
   - Set **Dev server URL** (`devUrl`) to `http://localhost:3000`.
   - Set **Before dev command** to `npm run dev` and **Before build command** to `npm run build`.
3. **Install Native Tauri Plugins**:
   ```bash
   npm install @tauri-apps/api @tauri-apps/plugin-fs @tauri-apps/plugin-dialog @tauri-apps/plugin-notification @tauri-apps/plugin-global-shortcut
   ```
   Register those plugins in `src-tauri/src/lib.rs` and grant capabilities in `src-tauri/capabilities/default.json`.
4. **Implement `src/platform/desktop.ts`**:
   - Replace the stub delegates in `src/platform/desktop.ts` with calls to `@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs`, and `@tauri-apps/plugin-notification`.
   - `src/platform/index.ts` automatically detects `__TAURI_INTERNALS__` at runtime and switches to `desktopPlatform`.
5. **Build the Windows Installer (`.msi` / `.exe`)**:
   ```bash
   npx tauri build
   ```
   Output installers are written to `src-tauri/target/release/bundle/`.
