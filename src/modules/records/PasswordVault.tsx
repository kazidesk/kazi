import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { VaultGate } from '../../components/VaultGate';
import { formatDateTime } from '../../lib/formatters';
import { decryptWithVaultKey, encryptWithVaultKey, useVault } from '../../lib/vaultCrypto';
import { db } from '../../store/db';

interface DecryptedVaultEntry {
  id: string;
  title: string;
  username: string;
  password: string;
  url: string;
  category: string;
  notes: string;
  updatedAt: number;
}

function generateSecurePassword(opts: {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
}): string {
  let pool = '';
  if (opts.lower) pool += 'abcdefghijkmnopqrstuvwxyz';
  if (opts.upper) pool += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  if (opts.digits) pool += '23456789';
  if (opts.symbols) pool += '!@#$%^&*-_=+?';
  if (!pool) pool = 'abcdefghijkmnopqrstuvwxyz23456789';

  const arr = new Uint32Array(opts.length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => pool[n % pool.length]).join('');
}

const VaultWorkspace: React.FC = () => {
  const { vaultKey } = useVault();
  const rawRows = useLiveQuery(() => db.vaultEntries.orderBy('updatedAt').reverse().toArray(), [], []);
  const [entries, setEntries] = useState<DecryptedVaultEntry[]>([]);
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add / Edit form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('General');
  const [notes, setNotes] = useState('');

  // Generator controls
  const [genLength, setGenLength] = useState(18);
  const [genUpper, setGenUpper] = useState(true);
  const [genLower, setGenLower] = useState(true);
  const [genDigits, setGenDigits] = useState(true);
  const [genSymbols, setGenSymbols] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!vaultKey) {
      setEntries([]);
      return;
    }
    Promise.all(
      rawRows.map(async (row) => {
        try {
          const data = await decryptWithVaultKey<Omit<DecryptedVaultEntry, 'id' | 'updatedAt'>>(
            vaultKey,
            row.iv,
            row.ciphertext,
          );
          return {
            id: row.id,
            ...data,
            updatedAt: row.updatedAt,
          };
        } catch {
          return null;
        }
      }),
    ).then((list) => {
      if (!cancelled) {
        setEntries(list.filter((item): item is DecryptedVaultEntry => item !== null));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [rawRows, vaultKey]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.url.toLowerCase().includes(q),
    );
  }, [entries, search]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setUsername('');
    setPassword('');
    setUrl('');
    setCategory('General');
    setNotes('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey || !title.trim() || !password) return;

    const payload = {
      title: title.trim(),
      username: username.trim(),
      password,
      url: url.trim(),
      category: category.trim() || 'General',
      notes: notes.trim(),
    };
    const { iv, ciphertext } = await encryptWithVaultKey(vaultKey, payload);
    const id = editingId ?? crypto.randomUUID();

    await db.vaultEntries.put({
      id,
      iv,
      ciphertext,
      updatedAt: Date.now(),
    });
    resetForm();
  };

  const handleEdit = (item: DecryptedVaultEntry) => {
    setEditingId(item.id);
    setTitle(item.title);
    setUsername(item.username);
    setPassword(item.password);
    setUrl(item.url);
    setCategory(item.category);
    setNotes(item.notes);
  };

  const copyText = async (id: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Add/Edit + Password Generator */}
      <div className="space-y-5 lg:col-span-5">
        <form
          onSubmit={handleSave}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit Credential' : 'Add Credential'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-500 hover:underline"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Service / Label
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. University Portal"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category
              </label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Work, Banking, Study"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Username / Email
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="name@domain.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Password
              </label>
              <button
                type="button"
                onClick={() =>
                  setPassword(
                    generateSecurePassword({
                      length: genLength,
                      upper: genUpper,
                      lower: genLower,
                      digits: genDigits,
                      symbols: genSymbols,
                    }),
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                <RefreshCw className="h-3 w-3" />
                Generate
              </button>
            </div>
            <input
              type="text"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter or generate password"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Website URL (optional)
            </label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notes (optional)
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
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {editingId ? 'Save Changes' : 'Save Encrypted Entry'}
          </button>
        </form>

        {/* Password Generator Settings */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Password Generator
          </h2>
          <div>
            <div className="flex justify-between text-xs text-slate-600 dark:text-slate-400">
              <span>Length</span>
              <span className="font-mono tabular-nums">{genLength} characters</span>
            </div>
            <input
              type="range"
              min={8}
              max={48}
              value={genLength}
              onChange={(e) => setGenLength(Number(e.target.value))}
              className="mt-1 w-full"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={genUpper} onChange={(e) => setGenUpper(e.target.checked)} />
              Uppercase (A–Z)
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={genLower} onChange={(e) => setGenLower(e.target.checked)} />
              Lowercase (a–z)
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={genDigits} onChange={(e) => setGenDigits(e.target.checked)} />
              Numbers (0–9)
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={genSymbols} onChange={(e) => setGenSymbols(e.target.checked)} />
              Symbols (!@#$...)
            </label>
          </div>
        </div>
      </div>

      {/* Right: Stored Entries */}
      <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Saved Credentials ({entries.length})
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search vault..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {entries.length === 0
              ? 'No saved passwords yet. Add your first credential on the left.'
              : 'No matching entries found.'}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((item) => {
              const revealed = Boolean(revealedIds[item.id]);
              return (
                <li key={item.id} className="p-4 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <span>{item.title}</span>
                        <span className="text-xs font-normal text-slate-400">· {item.category}</span>
                      </div>
                      {item.username && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">{item.username}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void db.vaultEntries.delete(item.id)}
                        aria-label={`Delete ${item.title}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
                    <span className="flex-1 truncate font-mono text-xs text-slate-800 dark:text-slate-200">
                      {revealed ? item.password : '••••••••••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="rounded p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                      aria-label={revealed ? 'Hide password' : 'Reveal password'}
                    >
                      {revealed ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(item.id, item.password)}
                      className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                    >
                      {copiedId === item.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedId === item.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  {(item.url || item.notes) && (
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                      {item.url && <span>{item.url}</span>}
                      {item.notes && <span>{item.notes}</span>}
                      <span>Updated {formatDateTime(item.updatedAt)}</span>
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

export const PasswordVault: React.FC = () => {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Password Vault
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Zero-knowledge local credential storage encrypted with AES-GCM and PBKDF2. Auto-locks after 5 minutes idle.
        </p>
      </div>

      <VaultGate
        title="Password Vault Locked"
        subtitle="Encrypted locally in IndexedDB with Web Crypto AES-GCM."
      >
        <VaultWorkspace />
      </VaultGate>
    </div>
  );
};
