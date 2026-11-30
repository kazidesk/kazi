import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  Download,
  FolderInput,
  Monitor,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { formatBytes, formatShortDate } from '../../lib/formatters';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

interface ScannedHashFile {
  id: string;
  file: File;
  relativePath: string;
  size: number;
  lastModified: number;
  sha256: string;
  parentHandle: FileSystemDirectoryHandle | null;
}

interface FsWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

async function sha256Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function collectDirFiles(
  dirHandle: FileSystemDirectoryHandle,
  prefix = '',
): Promise<Array<{ file: File; relativePath: string; parentHandle: FileSystemDirectoryHandle }>> {
  const list: Array<{ file: File; relativePath: string; parentHandle: FileSystemDirectoryHandle }> = [];
  const entries = (dirHandle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
  for await (const handle of entries) {
    const rel = prefix ? `${prefix}/${handle.name}` : handle.name;
    if (handle.kind === 'file') {
      const file = await (handle as FileSystemFileHandle).getFile();
      list.push({ file, relativePath: rel, parentHandle: dirHandle });
    } else if (handle.kind === 'directory') {
      const nested = await collectDirFiles(handle as FileSystemDirectoryHandle, rel);
      list.push(...nested);
    }
  }
  return list;
}

export const DuplicateFinder: React.FC = () => {
  const [hashedFiles, setHashedFiles] = useState<ScannedHashFile[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hasDirAccess, setHasDirAccess] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const scanInputs = async (
    inputs: Array<{ file: File; relativePath: string; parentHandle: FileSystemDirectoryHandle | null }>,
    directWritable: boolean,
  ) => {
    setScanning(true);
    setProgress(0);
    setError(null);
    setStatusMsg(null);
    setSelectedIds(new Set());
    setHasDirAccess(directWritable);

    try {
      const results: ScannedHashFile[] = [];
      for (let i = 0; i < inputs.length; i++) {
        const entry = inputs[i];
        const sha256 = await sha256Hex(entry.file);
        results.push({
          id: crypto.randomUUID(),
          file: entry.file,
          relativePath: entry.relativePath,
          size: entry.file.size,
          lastModified: entry.file.lastModified,
          sha256,
          parentHandle: entry.parentHandle,
        });
        setProgress(Math.round(((i + 1) / inputs.length) * 100));
      }
      setHashedFiles(results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed while hashing files.');
    } finally {
      setScanning(false);
    }
  };

  const pickFolder = async () => {
    setError(null);
    const w = window as FsWindow;
    if (!w.showDirectoryPicker) {
      setError('Direct folder scanning requires Chrome/Edge outside a sandbox or the desktop app. Drop files below instead.');
      return;
    }
    try {
      const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
      const files = await collectDirFiles(handle);
      await scanInputs(files, true);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Folder access was blocked in this embedded browser frame. Drop files below to inspect duplicates.');
    }
  };

  const duplicateGroups = useMemo(() => {
    const map = new Map<string, ScannedHashFile[]>();
    hashedFiles.forEach((f) => {
      const list = map.get(f.sha256) ?? [];
      list.push(f);
      map.set(f.sha256, list);
    });
    return Array.from(map.entries())
      .filter(([, group]) => group.length > 1)
      .sort((a, b) => b[1][0].size * (b[1].length - 1) - a[1][0].size * (a[1].length - 1));
  }, [hashedFiles]);

  const selectedBytes = useMemo(() => {
    return hashedFiles
      .filter((f) => selectedIds.has(f.id))
      .reduce((sum, f) => sum + f.size, 0);
  }, [hashedFiles, selectedIds]);

  const totalReclaimable = useMemo(() => {
    return duplicateGroups.reduce((sum, [, g]) => sum + g[0].size * (g.length - 1), 0);
  }, [duplicateGroups]);

  const autoSelectDuplicates = (keep: 'first' | 'newest') => {
    const next = new Set<string>();
    duplicateGroups.forEach(([, group]) => {
      const sorted = [...group].sort((a, b) =>
        keep === 'newest' ? b.lastModified - a.lastModified : a.lastModified - b.lastModified,
      );
      sorted.slice(1).forEach((item) => next.add(item.id));
    });
    setSelectedIds(next);
  };

  const deleteSelectedFromDisk = async () => {
    const toDelete = hashedFiles.filter((f) => selectedIds.has(f.id));
    if (toDelete.length === 0) return;

    setScanning(true);
    setError(null);
    let deletedCount = 0;
    let savedBytes = 0;

    try {
      for (const item of toDelete) {
        if (item.parentHandle) {
          await item.parentHandle.removeEntry(item.file.name);
          deletedCount++;
          savedBytes += item.size;
        }
      }
      setHashedFiles((prev) => prev.filter((f) => !selectedIds.has(f.id)));
      setSelectedIds(new Set());
      setStatusMsg(`Deleted ${deletedCount} duplicate file(s) and freed ${formatBytes(savedBytes)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete some files from folder.');
    } finally {
      setScanning(false);
    }
  };

  const downloadCleanZip = async () => {
    const kept = hashedFiles.filter((f) => !selectedIds.has(f.id));
    if (kept.length === 0) return;
    setScanning(true);
    try {
      const zip = new JSZip();
      kept.forEach((f) => zip.file(f.relativePath, f.file));
      const blob = await zip.generateAsync({ type: 'blob' });
      await platform.fileSystem.saveBlob(blob, 'deduplicated-files.zip');
      await recordRecentFile('deduplicated-files.zip', 'duplicate-finder', 'Duplicate Finder', blob.size);
      setStatusMsg(
        `Exported deduplicated-files.zip (${kept.length} files kept, ${formatBytes(selectedBytes)} duplicates removed).`,
      );
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Duplicate File Finder
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Verify exact file duplicates locally using SHA-256 Web Crypto hashing and safely reclaim storage space.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Monitor className="h-3.5 w-3.5" />
          <span>Full drive deduplication in desktop version</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={pickFolder}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
        >
          <FolderInput className="h-4 w-4" />
          Scan Folder (with Direct Delete)
        </button>
        <span className="text-xs text-slate-500">or drop files below to find duplicates</span>
      </div>

      <DropZone
        multiple
        compact
        onFiles={(files) =>
          void scanInputs(
            files.map((f) => ({ file: f, relativePath: f.name, parentHandle: null })),
            false,
          )
        }
        title="Drop files to hash with SHA-256"
        subtitle="Identical contents are grouped together regardless of filename."
      />

      {scanning && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Computing SHA-256 digests...</span>
            <span className="font-mono tabular-nums">{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {hashedFiles.length > 0 && !scanning && (
        <div className="space-y-4">
          {/* Summary Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap gap-6 text-xs">
              <div>
                <span className="text-slate-500">Scanned</span>
                <p className="font-mono text-base font-semibold tabular-nums">{hashedFiles.length} files</p>
              </div>
              <div>
                <span className="text-slate-500">Duplicate Groups</span>
                <p className="font-mono text-base font-semibold tabular-nums">{duplicateGroups.length}</p>
              </div>
              <div>
                <span className="text-slate-500">Potential Savings</span>
                <p className="font-mono text-base font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                  {formatBytes(totalReclaimable)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Selected to Remove</span>
                <p className="font-mono text-base font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  {selectedIds.size} ({formatBytes(selectedBytes)})
                </p>
              </div>
            </div>

            {duplicateGroups.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => autoSelectDuplicates('newest')}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  Auto-Select (Keep Newest)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
                >
                  Clear
                </button>
                {hasDirAccess && (
                  <button
                    type="button"
                    disabled={selectedIds.size === 0}
                    onClick={deleteSelectedFromDisk}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Selected ({selectedIds.size})
                  </button>
                )}
                <button
                  type="button"
                  onClick={downloadCleanZip}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Clean ZIP
                </button>
              </div>
            )}
          </div>

          {duplicateGroups.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              <CopyCheck className="mx-auto mb-2 h-6 w-6 text-emerald-600" />
              No duplicate files found across the {hashedFiles.length} hashed file(s).
            </div>
          ) : (
            <div className="space-y-4">
              {duplicateGroups.map(([hash, group]) => (
                <div
                  key={hash}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2 text-xs dark:border-slate-800">
                    <span className="font-mono text-slate-500">
                      SHA-256: {hash.slice(0, 16)}...
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {group.length} copies · {formatBytes(group[0].size)} each
                    </span>
                  </div>
                  <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    {group.map((item) => {
                      const checked = selectedIds.has(item.id);
                      return (
                        <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                })
                              }
                            />
                            <span className={`truncate font-mono ${checked ? 'line-through text-red-600 dark:text-red-400' : ''}`}>
                              {item.relativePath}
                            </span>
                          </label>
                          <span className="shrink-0 font-mono text-slate-500 tabular-nums">
                            {formatShortDate(new Date(item.lastModified).toISOString().slice(0, 10))}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
