import { desktopPlatform } from './desktop';
import type { PlatformService } from './types';
import { webPlatform } from './web';

export type * from './types';

function detectTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

export const platform: PlatformService = detectTauriRuntime()
  ? desktopPlatform
  : webPlatform;
