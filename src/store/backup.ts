import { db, ensureDbInitialized } from './db';

const PBKDF2_ITERATIONS = 310000;

interface EncryptedBackupEnvelope {
  format: 'kazi-desk-backup';
  version: 1 | 2;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-GCM';
  exportedAt: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

type BackupTablesPayload = Record<string, unknown[]>;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function exportEncryptedBackup(password: string): Promise<Blob> {
  if (!password || password.length < 6) {
    throw new Error('Please choose a backup passphrase of at least 6 characters.');
  }
  await ensureDbInitialized();

  const payload: BackupTablesPayload = {};
  for (const table of db.tables) {
    // Skip raw large binary Blobs in JSON export
    if (table.name === 'audioRecordings' || table.name === 'ebookFiles') continue;
    payload[table.name] = await table.toArray();
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(password, salt, PBKDF2_ITERATIONS);

  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded,
  );

  const envelope: EncryptedBackupEnvelope = {
    format: 'kazi-desk-backup',
    version: 2,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-GCM',
    exportedAt: Date.now(),
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };

  return new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json',
  });
}

export async function importEncryptedBackup(file: File, password: string): Promise<{ restoredCount: number }> {
  if (!password) {
    throw new Error('Enter the passphrase used when creating this backup.');
  }

  let envelope: Partial<EncryptedBackupEnvelope>;
  try {
    const raw = await file.text();
    envelope = JSON.parse(raw) as Partial<EncryptedBackupEnvelope>;
  } catch {
    throw new Error('This file is not a valid Kazi Desk backup file.');
  }

  if (
    envelope.format !== 'kazi-desk-backup' ||
    (envelope.version !== 1 && envelope.version !== 2) ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    throw new Error('Unsupported or corrupted Kazi Desk backup file.');
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);
  const iterations = Math.max(envelope.iterations || PBKDF2_ITERATIONS, 310000);
  const key = await deriveAesKey(password, salt, iterations);

  let decryptedBytes: ArrayBuffer;
  try {
    decryptedBytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource,
    );
  } catch {
    throw new Error('Incorrect passphrase or tampered backup file.');
  }

  const payload = JSON.parse(new TextDecoder().decode(decryptedBytes)) as BackupTablesPayload;

  let restoredCount = 0;
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      if (table.name === 'audioRecordings' || table.name === 'ebookFiles') continue;
      await table.clear();
      const rows = payload[table.name];
      if (Array.isArray(rows) && rows.length > 0) {
        await table.bulkPut(rows);
        if (table.name !== 'settings') {
          restoredCount += rows.length;
        }
      }
    }
  });

  await ensureDbInitialized();
  return { restoredCount };
}
