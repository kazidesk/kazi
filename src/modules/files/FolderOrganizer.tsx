import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderInput,
  FolderTree,
  Monitor,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { formatBytes } from '../../lib/formatters';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

interface OrganizeItem {
  id: string;
  file: File;
  targetFolder: string;
}

interface FsWindow extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

const TYPE_EXT_MAP: Array<{ folder: string; exts: string[] }> = [
  {
    folder: 'Documents',
    exts: ['pdf', 'doc', 'docx', 'txt', 'md', 'rtf', 'odt', 'xls', 'xlsx', 'csv', 'ppt', 'pptx'],
  },
  {
    folder: 'Images',
    exts: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'bmp', 'heic', 'ico'],
  },
  {
    folder: 'Videos',
    exts: ['mp4', 'webm', 'mkv', 'mov', 'avi', 'm4v'],
  },
  {
    folder: 'Audio',
    exts: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'],
  },
  {
    folder: 'Archives',
    exts: ['zip', 'rar', '7z', 'tar', 'gz', 'bz2'],
  },
  {
    folder: 'Installers',
    exts: ['exe', 'msi', 'dmg', 'pkg', 'deb', 'rpm', 'apk', 'appimage'],
  },
];

function classifyByType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  for (const group of TYPE_EXT_MAP) {
    if (group.exts.includes(ext)) return group.folder;
  }
  return 'Other';
}

function classifyByDate(lastModified: number): string {
  const d = new Date(lastModified || Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}/${y}-${m}`;
}

export const FolderOrganizer: React.FC = () => {
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [sortMode, setSortMode] = useState<'type' | 'date'>('type');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const plan = useMemo(() => {
    const items: OrganizeItem[] = sourceFiles.map((f) => ({
      id: crypto.randomUUID(),
      file: f,
      targetFolder: sortMode === 'type' ? classifyByType(f.name) : classifyByDate(f.lastModified),
    }));

    const groups = new Map<string, OrganizeItem[]>();
    items.forEach((it) => {
      const list = groups.get(it.targetFolder) ?? [];
      list.push(it);
      groups.set(it.targetFolder, list);
    });

    return {
      items,
      groups: Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [sourceFiles, sortMode]);

  const pickFolder = async () => {
    setError(null);
    setStatusMsg(null);
    const w = window as FsWindow;
    if (!w.showDirectoryPicker) {
      setError('Direct folder moving requires Chrome/Edge outside a sandbox or the desktop app. Drop files below to download an organized ZIP.');
      return;
    }
    try {
      const handle = await w.showDirectoryPicker({ mode: 'readwrite' });
      const topFiles: File[] = [];
      const entries = (handle as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values();
      for await (const entry of entries) {
        if (entry.kind === 'file') {
          topFiles.push(await (entry as FileSystemFileHandle).getFile());
        }
      }
      setDirHandle(handle);
      setSourceFiles(topFiles);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Folder write access is unavailable in this embedded preview frame. Drop files below to download an organized ZIP.');
    }
  };

  const applyOrganizeInFolder = async () => {
    if (!dirHandle || plan.items.length === 0) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setProgress(0);

    try {
      for (let i = 0; i < plan.items.length; i++) {
        const item = plan.items[i];
        const parts = item.targetFolder.split('/').filter(Boolean);
        let targetDir = dirHandle;
        for (const p of parts) {
          targetDir = await targetDir.getDirectoryHandle(p, { create: true });
        }
        const fileHandle = await targetDir.getFileHandle(item.file.name, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(item.file);
        await writable.close();
        await dirHandle.removeEntry(item.file.name);
        setProgress(Math.round(((i + 1) / plan.items.length) * 100));
      }
      setStatusMsg(`Organized ${plan.items.length} file(s) into ${plan.groups.length} subfolder(s).`);
      setSourceFiles([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed while organizing files.');
    } finally {
      setBusy(false);
    }
  };

  const downloadOrganizedZip = async () => {
    if (plan.items.length === 0) return;
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    setProgress(10);
    try {
      const zip = new JSZip();
      plan.items.forEach((it) => {
        zip.file(`${it.targetFolder}/${it.file.name}`, it.file);
      });
      const blob = await zip.generateAsync({ type: 'blob' }, (meta) => {
        setProgress(Math.round(meta.percent));
      });
      await platform.fileSystem.saveBlob(blob, `organized-by-${sortMode}.zip`);
      await recordRecentFile(
        `organized-by-${sortMode}.zip`,
        'folder-organizer',
        'Folder Organizer',
        blob.size,
      );
      setStatusMsg(`Downloaded organized-by-${sortMode}.zip (${plan.items.length} files).`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Folder Organizer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sort cluttered files into clean subfolders by category or date with a full preview before moving.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Monitor className="h-3.5 w-3.5" />
          <span>Full desktop directory move in desktop version</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={pickFolder}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
          >
            <FolderInput className="h-4 w-4" />
            Choose Folder
          </button>
          <span className="text-xs text-slate-500">
            {dirHandle ? `Folder: ${dirHandle.name}` : 'Or drop files below'}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-600 dark:text-slate-300">Sort by:</span>
          <button
            type="button"
            onClick={() => setSortMode('type')}
            className={`rounded-lg border px-3 py-1.5 font-medium ${
              sortMode === 'type'
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            File Type
          </button>
          <button
            type="button"
            onClick={() => setSortMode('date')}
            className={`rounded-lg border px-3 py-1.5 font-medium ${
              sortMode === 'date'
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            Modified Date (YYYY-MM)
          </button>
        </div>
      </div>

      <DropZone
        multiple
        compact
        onFiles={(files) => {
          setDirHandle(null);
          setSourceFiles(files);
          setStatusMsg(null);
        }}
        title="Drop messy files to preview organization"
        subtitle="Classifies into Documents, Images, Videos, Audio, Archives, Installers, or date folders."
      />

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

      {plan.groups.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">
                Preview Tree ({plan.items.length} files → {plan.groups.length} folders)
              </h2>
              <p className="text-xs text-slate-500">Review the destination structure before confirming.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {dirHandle && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={applyOrganizeInFolder}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <FolderTree className="h-3.5 w-3.5" />
                  Confirm &amp; Move Files
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={downloadOrganizedZip}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Download Organized ZIP
              </button>
            </div>
          </div>

          {busy && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {plan.groups.map(([folderName, list]) => {
              const totalSize = list.reduce((s, x) => s + x.file.size, 0);
              return (
                <div
                  key={folderName}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">
                      /{folderName}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {list.length} file(s) · {formatBytes(totalSize)}
                    </span>
                  </div>
                  <ul className="max-h-28 overflow-y-auto space-y-1 text-xs text-slate-600 dark:text-slate-400">
                    {list.map((it) => (
                      <li key={it.id} className="truncate">
                        {it.file.name}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
