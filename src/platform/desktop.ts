import type { PlatformService } from './types';
import { webPlatform } from './web';

/**
 * Tauri Desktop Platform Stub
 * -----------------------------------------------------------------------------
 * When packaging Kazi Desk as a native Windows/macOS/Linux desktop application
 * with Tauri v2, replace these delegates with the official Tauri plugins:
 *
 * - File dialogs & direct disk access:
 *     @tauri-apps/plugin-dialog (open, save)
 *     @tauri-apps/plugin-fs (readFile, writeFile, readDir, mkdir, rename)
 * - Native OS notifications & system tray alarms:
 *     @tauri-apps/plugin-notification (isPermissionGranted, sendNotification)
 * - Background daemon / folder sync / autostart:
 *     Rust commands invoked via @tauri-apps/api/core (`invoke`)
 * - Global keyboard shortcuts:
 *     @tauri-apps/plugin-global-shortcut
 *
 * See README.md for full step-by-step Tauri wrapping instructions.
 */
export const desktopPlatform: PlatformService = {
  ...webPlatform,
  capabilities: {
    isDesktop: true,
    platformLabel: 'Tauri Desktop',
    supportsDirectoryPicker: true,
    supportsDirectFileWrite: true,
    supportsBackgroundDaemon: true,
    supportsGlobalShortcuts: true,
  },
  backgroundTasks: {
    ...webPlatform.backgroundTasks,
    supportsPersistentDaemon() {
      return true;
    },
  },
};
