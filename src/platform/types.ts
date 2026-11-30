export interface PlatformFileFilter {
  name: string;
  extensions: string[];
}

export interface PickedDirectoryFile {
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
  file: File;
}

export interface PickedDirectoryResult {
  directoryName: string;
  files: PickedDirectoryFile[];
  canWriteDirectly: boolean;
}

export interface PlatformNotificationOptions {
  title: string;
  body?: string;
  tag?: string;
  requireInteraction?: boolean;
}

export interface PlatformCapabilities {
  isDesktop: boolean;
  platformLabel: 'Web Browser' | 'Tauri Desktop';
  supportsDirectoryPicker: boolean;
  supportsDirectFileWrite: boolean;
  supportsBackgroundDaemon: boolean;
  supportsGlobalShortcuts: boolean;
}

export interface PlatformService {
  readonly capabilities: PlatformCapabilities;

  fileSystem: {
    openFiles: (options?: {
      multiple?: boolean;
      accept?: string;
      filters?: PlatformFileFilter[];
    }) => Promise<File[]>;
    saveBlob: (blob: Blob, suggestedName: string) => Promise<void>;
    pickDirectory: () => Promise<PickedDirectoryResult | null>;
  };

  notifications: {
    isSupported: () => boolean;
    getPermission: () => NotificationPermission | 'unsupported';
    requestPermission: () => Promise<NotificationPermission | 'unsupported'>;
    show: (options: PlatformNotificationOptions) => Promise<boolean>;
  };

  backgroundTasks: {
    registerHeartbeat: (callback: () => void, intervalMs: number) => () => void;
    supportsPersistentDaemon: () => boolean;
  };

  capture: {
    getDisplayStream: (withAudio?: boolean) => Promise<MediaStream>;
    getCameraStream: (facingMode?: 'user' | 'environment', deviceId?: string) => Promise<MediaStream>;
    getMicrophoneStream: () => Promise<MediaStream>;
  };
}
