import type {
  PickedDirectoryFile,
  PickedDirectoryResult,
  PlatformFileFilter,
  PlatformNotificationOptions,
  PlatformService,
} from './types';

interface FileSystemPickerWindow extends Window {
  showOpenFilePicker?: (options?: {
    multiple?: boolean;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
  }) => Promise<FileSystemFileHandle>;
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
}

async function readDirectoryRecursively(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
): Promise<PickedDirectoryFile[]> {
  const results: PickedDirectoryFile[] = [];
  const entries = (dirHandle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();

  for await (const handle of entries) {
    const rel = prefix ? `${prefix}/${handle.name}` : handle.name;
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile();
      results.push({
        name: file.name,
        relativePath: rel,
        size: file.size,
        lastModified: file.lastModified,
        file,
      });
    } else if (handle.kind === 'directory') {
      const nested = await readDirectoryRecursively(handle as FileSystemDirectoryHandle, rel);
      results.push(...nested);
    }
  }
  return results;
}

function openFileInputFallback(multiple: boolean, accept?: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = multiple;
    if (accept) input.accept = accept;
    input.onchange = () => {
      resolve(input.files ? Array.from(input.files) : []);
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

function toPickerTypes(filters?: PlatformFileFilter[]) {
  if (!filters || filters.length === 0) return undefined;
  return filters.map((f) => ({
    description: f.name,
    accept: {
      'application/octet-stream': f.extensions.map((ext) =>
        ext.startsWith('.') ? ext : `.${ext}`,
      ),
    },
  }));
}

export const webPlatform: PlatformService = {
  capabilities: {
    isDesktop: false,
    platformLabel: 'Web Browser',
    supportsDirectoryPicker:
      typeof window !== 'undefined' && 'showDirectoryPicker' in window,
    supportsDirectFileWrite:
      typeof window !== 'undefined' && 'showSaveFilePicker' in window,
    supportsBackgroundDaemon: false,
    supportsGlobalShortcuts: false,
  },

  fileSystem: {
    async openFiles(options) {
      const w = window as FileSystemPickerWindow;
      const multiple = options?.multiple ?? false;
      if (w.showOpenFilePicker) {
        try {
          const handles = await w.showOpenFilePicker({
            multiple,
            types: toPickerTypes(options?.filters),
          });
          return Promise.all(handles.map((h) => h.getFile()));
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return [];
          }
          // Fall back cleanly inside sandboxed iframes where showOpenFilePicker is blocked
          return openFileInputFallback(multiple, options?.accept);
        }
      }
      return openFileInputFallback(multiple, options?.accept);
    },

    async saveBlob(blob, suggestedName) {
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = suggestedName;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    async pickDirectory(): Promise<PickedDirectoryResult | null> {
      const w = window as FileSystemPickerWindow;
      if (!w.showDirectoryPicker) {
        return null;
      }
      try {
        const dirHandle = await w.showDirectoryPicker();
        const files = await readDirectoryRecursively(dirHandle);
        return {
          directoryName: dirHandle.name,
          files,
          canWriteDirectly: true,
        };
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return null;
        }
        throw err;
      }
    },
  },

  notifications: {
    isSupported() {
      return typeof window !== 'undefined' && 'Notification' in window;
    },

    getPermission() {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
      }
      return Notification.permission;
    },

    async requestPermission() {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return 'unsupported';
      }
      if (Notification.permission === 'granted') return 'granted';
      return Notification.requestPermission();
    },

    async show(options: PlatformNotificationOptions) {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        return false;
      }
      if (Notification.permission !== 'granted') {
        return false;
      }
      try {
        new Notification(options.title, {
          body: options.body,
          tag: options.tag,
          icon: `${import.meta.env.BASE_URL}pwa-192x192.png`,
          requireInteraction: options.requireInteraction ?? false,
        });
        return true;
      } catch {
        return false;
      }
    },
  },

  backgroundTasks: {
    registerHeartbeat(callback, intervalMs) {
      const id = window.setInterval(callback, intervalMs);
      return () => window.clearInterval(id);
    },
    supportsPersistentDaemon() {
      return false;
    },
  },

  capture: {
    async getDisplayStream(withAudio = false) {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        throw new Error('Screen capture is not supported in this browser.');
      }
      return navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: withAudio,
      });
    },

    async getCameraStream(facingMode = 'environment', deviceId?: string) {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not supported in this browser.');
      }
      if (deviceId) {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: { exact: deviceId },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          return navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: deviceId } },
            audio: false,
          });
        }
      }
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: { facingMode },
            audio: false,
          });
        } catch {
          return navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }
    },

    async getMicrophoneStream() {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }
      return navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
    },
  },
};
