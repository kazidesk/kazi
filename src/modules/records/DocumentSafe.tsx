import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Download,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { VaultGate } from '../../components/VaultGate';
import { formatBytes, formatShortDate } from '../../lib/formatters';
import { decryptWithVaultKey, encryptWithVaultKey, useVault } from '../../lib/vaultCrypto';
import { platform } from '../../platform';
import { db } from '../../store/db';

interface SafeDocumentPayload {
  title: string;
  docType: 'ID / Passport' | 'Certificate' | 'Transcript' | 'Receipt' | 'Contract' | 'Other';
  tags: string[];
  notes: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  base64Data: string;
}

interface DecryptedSafeDocument extends SafeDocumentPayload {
  id: string;
  expiryDate: string | null;
  createdAt: number;
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBlob(b64: string, mime: string): Blob {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

const SafeWorkspace: React.FC = () => {
  const { vaultKey } = useVault();
  const rows = useLiveQuery(() => db.safeDocuments.orderBy('updatedAt').reverse().toArray(), [], []);
  const [docs, setDocs] = useState<DecryptedSafeDocument[]>([]);
  const [search, setSearch] = useState('');

  // Upload form
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<SafeDocumentPayload['docType']>('ID / Passport');
  const [tagsRaw, setTagsRaw] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!vaultKey) {
      setDocs([]);
      return;
    }
    Promise.all(
      rows.map(async (r) => {
        try {
          const payload = await decryptWithVaultKey<SafeDocumentPayload>(
            vaultKey,
            r.iv,
            r.ciphertext,
          );
          return {
            id: r.id,
            ...payload,
            expiryDate: r.expiryDate,
            createdAt: r.createdAt,
          };
        } catch {
          return null;
        }
      }),
    ).then((list) => {
      if (!cancelled) {
        setDocs(list.filter((d): d is DecryptedSafeDocument => d !== null));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [rows, vaultKey]);

  const handleStoreDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey || !title.trim() || !file) return;
    setSaving(true);
    try {
      const buf = await file.arrayBuffer();
      const payload: SafeDocumentPayload = {
        title: title.trim(),
        docType,
        tags: tagsRaw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        notes: notes.trim(),
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
        base64Data: arrayBufferToBase64(buf),
      };
      const { iv, ciphertext } = await encryptWithVaultKey(vaultKey, payload);
      const now = Date.now();
      await db.safeDocuments.put({
        id: crypto.randomUUID(),
        iv,
        ciphertext,
        expiryDate: expiryDate || null,
        createdAt: now,
        updatedAt: now,
      });

      setTitle('');
      setTagsRaw('');
      setExpiryDate('');
      setNotes('');
      setFile(null);
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.docType.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        d.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [docs, search]);

  const todayMs = Date.now();

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Store Document Form */}
      <form
        onSubmit={handleStoreDocument}
        className="space-y-3.5 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Store Encrypted Document
        </h2>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Document Title
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. National ID, Degree Transcript"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Type
            </label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value as SafeDocumentPayload['docType'])}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="ID / Passport">ID / Passport</option>
              <option value="Certificate">Certificate</option>
              <option value="Transcript">Transcript</option>
              <option value="Receipt">Receipt</option>
              <option value="Contract">Contract</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Expiry Date (optional)
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Tags (comma-separated)
          </label>
          <input
            type="text"
            value={tagsRaw}
            onChange={(e) => setTagsRaw(e.target.value)}
            placeholder="travel, academic, tax"
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Attach File (PDF, Image, Scan)
          </label>
          <input
            type="file"
            required
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium dark:text-slate-300 dark:file:bg-slate-800"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
            Notes / Reference Numbers
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          {saving ? 'Encrypting & Storing...' : 'Encrypt & Store Document'}
        </button>
      </form>

      {/* Safe Documents List */}
      <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Stored Documents ({docs.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, tags, notes..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {docs.length === 0
              ? 'No documents stored yet. Upload IDs, certificates, or receipts to encrypt them locally.'
              : 'No matching documents found.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((d) => {
              const expiryMs = d.expiryDate ? new Date(`${d.expiryDate}T23:59:00`).getTime() : null;
              const daysUntilExpiry = expiryMs
                ? Math.ceil((expiryMs - todayMs) / (1000 * 60 * 60 * 24))
                : null;
              const isExpired = daysUntilExpiry !== null && daysUntilExpiry < 0;
              const isExpiringSoon =
                daysUntilExpiry !== null && daysUntilExpiry >= 0 && daysUntilExpiry <= 30;

              return (
                <li key={d.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {d.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {d.docType} · {d.fileName} ·{' '}
                          <span className="font-mono tabular-nums">{formatBytes(d.fileSize)}</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void platform.fileSystem.saveBlob(
                            base64ToBlob(d.base64Data, d.mimeType),
                            d.fileName,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download
                      </button>
                      <button
                        type="button"
                        onClick={() => void db.safeDocuments.delete(d.id)}
                        aria-label={`Delete ${d.title}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {(d.expiryDate || d.tags.length > 0 || d.notes) && (
                    <div className="flex flex-wrap items-center gap-2 pl-7 text-xs text-slate-500 dark:text-slate-400">
                      {d.expiryDate && (
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isExpired
                              ? 'text-red-600 dark:text-red-400'
                              : isExpiringSoon
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {(isExpired || isExpiringSoon) && (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          )}
                          {isExpired
                            ? `Expired ${formatShortDate(d.expiryDate)}`
                            : `Expires ${formatShortDate(d.expiryDate)} (${daysUntilExpiry}d)`}
                        </span>
                      )}
                      {d.tags.length > 0 && (
                        <>
                          {d.expiryDate && <span aria-hidden="true">·</span>}
                          <span>{d.tags.map((t) => `#${t}`).join(' ')}</span>
                        </>
                      )}
                      {d.notes && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{d.notes}</span>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export const DocumentSafe: React.FC = () => {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Document Safe
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Encrypt IDs, certificates, transcripts, and receipts with expiry tracking and full-text search.
        </p>
      </div>

      <VaultGate
        title="Document Safe Locked"
        subtitle="Protected by the same AES-GCM master password as your Password Vault."
      >
        <SafeWorkspace />
      </VaultGate>
    </div>
  );
};
