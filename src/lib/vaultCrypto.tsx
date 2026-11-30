import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { db } from '../store/db';

const PBKDF2_ITERATIONS = 310000;
const VERIFIER_PLAINTEXT = 'kazi-desk-vault-sentinel-v1';
const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes idle

function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function b64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deriveKeyFromPassword(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(password);
  const material = await crypto.subtle.importKey('raw', raw, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptWithVaultKey<T>(
  key: CryptoKey,
  payload: T,
): Promise<{ iv: string; ciphertext: string }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    iv: bytesToB64(iv),
    ciphertext: bytesToB64(new Uint8Array(encrypted)),
  };
}

export async function decryptWithVaultKey<T>(
  key: CryptoKey,
  ivB64: string,
  ciphertextB64: string,
): Promise<T> {
  const iv = b64ToBytes(ivB64);
  const ciphertext = b64ToBytes(ciphertextB64);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ciphertext as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as T;
}

interface VaultContextValue {
  hasMasterSetup: boolean;
  isUnlocked: boolean;
  vaultKey: CryptoKey | null;
  idleSecondsLeft: number;
  setupMasterPassword: (password: string) => Promise<void>;
  unlockVault: (password: string) => Promise<void>;
  lockVault: () => void;
  refreshVaultStatus: () => Promise<void>;
}

const VaultContext = createContext<VaultContextValue>({
  hasMasterSetup: false,
  isUnlocked: false,
  vaultKey: null,
  idleSecondsLeft: 300,
  setupMasterPassword: async () => {},
  unlockVault: async () => {},
  lockVault: () => {},
  refreshVaultStatus: async () => {},
});

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [hasMasterSetup, setHasMasterSetup] = useState(false);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(300);
  const lastActivityRef = useRef<number>(Date.now());

  const refreshVaultStatus = useCallback(async () => {
    const cfg = await db.vaultConfig.get('master');
    setHasMasterSetup(Boolean(cfg));
  }, []);

  useEffect(() => {
    void refreshVaultStatus();
  }, [refreshVaultStatus]);

  const lockVault = useCallback(() => {
    setVaultKey(null);
    setIdleSecondsLeft(300);
  }, []);

  // Track user activity and enforce 5-minute idle auto-lock when unlocked
  useEffect(() => {
    if (!vaultKey) return;
    lastActivityRef.current = Date.now();
    setIdleSecondsLeft(Math.round(AUTO_LOCK_MS / 1000));

    const resetTimer = () => {
      lastActivityRef.current = Date.now();
    };

    const events = ['pointerdown', 'keydown', 'mousemove', 'scroll'] as const;
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const remaining = Math.max(0, Math.ceil((AUTO_LOCK_MS - elapsed) / 1000));
      setIdleSecondsLeft(remaining);
      if (elapsed >= AUTO_LOCK_MS) {
        lockVault();
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      window.clearInterval(interval);
    };
  }, [vaultKey, lockVault]);

  const setupMasterPassword = async (password: string) => {
    if (!password || password.length < 8) {
      throw new Error('Master password must be at least 8 characters long.');
    }
    const existing = await db.vaultConfig.get('master');
    if (existing) {
      throw new Error('A master password is already configured on this device.');
    }

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveKeyFromPassword(password, salt, PBKDF2_ITERATIONS);
    const { iv, ciphertext } = await encryptWithVaultKey(key, VERIFIER_PLAINTEXT);

    await db.vaultConfig.put({
      id: 'master',
      salt: bytesToB64(salt),
      iterations: PBKDF2_ITERATIONS,
      verifierIv: iv,
      verifierCiphertext: ciphertext,
      updatedAt: Date.now(),
    });

    setHasMasterSetup(true);
    setVaultKey(key);
  };

  const unlockVault = async (password: string) => {
    const cfg = await db.vaultConfig.get('master');
    if (!cfg) {
      throw new Error('No master password configured yet.');
    }
    const salt = b64ToBytes(cfg.salt);
    const iterations = Math.max(cfg.iterations || PBKDF2_ITERATIONS, PBKDF2_ITERATIONS);
    const key = await deriveKeyFromPassword(password, salt, iterations);

    try {
      const decrypted = await decryptWithVaultKey<string>(
        key,
        cfg.verifierIv,
        cfg.verifierCiphertext,
      );
      if (decrypted !== VERIFIER_PLAINTEXT) {
        throw new Error('Invalid master password.');
      }
    } catch {
      throw new Error('Incorrect master password.');
    }

    lastActivityRef.current = Date.now();
    setVaultKey(key);
  };

  return (
    <VaultContext.Provider
      value={{
        hasMasterSetup,
        isUnlocked: Boolean(vaultKey),
        vaultKey,
        idleSecondsLeft,
        setupMasterPassword,
        unlockVault,
        lockVault,
        refreshVaultStatus,
      }}
    >
      {children}
    </VaultContext.Provider>
  );
};

export function useVault() {
  return useContext(VaultContext);
}
