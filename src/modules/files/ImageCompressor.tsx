import React, { useEffect, useState } from 'react';
import { Download, FileArchive, Image as ImageIcon, ShieldAlert, Trash2 } from 'lucide-react';
import JSZip from 'jszip';
import { DropZone } from '../../components/DropZone';
import { formatBytes } from '../../lib/formatters';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';
import type { ImageJobRequest, ImageJobResponse } from '../../workers/imageWorker';

type PresetId = 'whatsapp' | 'email' | 'passport' | 'web' | 'custom';

interface PresetConfig {
  id: PresetId;
  label: string;
  desc: string;
  maxWidth: number;
  maxHeight: number;
  fitMode: 'contain' | 'cover';
  outputFormat: 'image/jpeg' | 'image/png' | 'image/webp';
  quality: number;
}

const PRESETS: PresetConfig[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    desc: '1600px max · JPEG 75%',
    maxWidth: 1600,
    maxHeight: 1600,
    fitMode: 'contain',
    outputFormat: 'image/jpeg',
    quality: 0.75,
  },
  {
    id: 'email',
    label: 'Email',
    desc: '1200px max · JPEG 70%',
    maxWidth: 1200,
    maxHeight: 1200,
    fitMode: 'contain',
    outputFormat: 'image/jpeg',
    quality: 0.7,
  },
  {
    id: 'passport',
    label: 'Passport Photo',
    desc: '600×600px square crop · JPEG 90%',
    maxWidth: 600,
    maxHeight: 600,
    fitMode: 'cover',
    outputFormat: 'image/jpeg',
    quality: 0.9,
  },
  {
    id: 'web',
    label: 'Web Optimized',
    desc: '1920px max · WebP 82%',
    maxWidth: 1920,
    maxHeight: 1920,
    fitMode: 'contain',
    outputFormat: 'image/webp',
    quality: 0.82,
  },
  {
    id: 'custom',
    label: 'Custom',
    desc: 'Set exact dimensions & quality',
    maxWidth: 1400,
    maxHeight: 1400,
    fitMode: 'contain',
    outputFormat: 'image/jpeg',
    quality: 0.8,
  },
];

interface ProcessedImageItem {
  id: string;
  originalName: string;
  outputName: string;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  blob: Blob;
  previewUrl: string;
}

async function processOnMainThreadFallback(req: ImageJobRequest): Promise<ImageJobResponse> {
  const inputBlob = new Blob([req.buffer], { type: req.mimeType });
  const imgUrl = URL.createObjectURL(inputBlob);
  try {
    const img = new Image();
    img.src = imgUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Invalid image file.'));
    });

    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;
    if (req.fitMode === 'cover') {
      targetW = req.maxWidth;
      targetH = req.maxHeight;
    } else {
      const ratio = Math.min(req.maxWidth / img.naturalWidth, req.maxHeight / img.naturalHeight, 1);
      targetW = Math.max(1, Math.round(img.naturalWidth * ratio));
      targetH = Math.max(1, Math.round(img.naturalHeight * ratio));
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');

    if (req.outputFormat === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }

    if (req.fitMode === 'cover') {
      const scale = Math.max(targetW / img.naturalWidth, targetH / img.naturalHeight);
      const drawW = img.naturalWidth * scale;
      const drawH = img.naturalHeight * scale;
      ctx.drawImage(img, (targetW - drawW) / 2, (targetH - drawH) / 2, drawW, drawH);
    } else {
      ctx.drawImage(img, 0, 0, targetW, targetH);
    }

    const outBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode image.'))),
        req.outputFormat,
        req.outputFormat === 'image/png' ? undefined : req.quality,
      );
    });
    const outBuffer = await outBlob.arrayBuffer();
    const ext =
      req.outputFormat === 'image/png' ? 'png' : req.outputFormat === 'image/webp' ? 'webp' : 'jpg';
    const base = req.name.includes('.') ? req.name.slice(0, req.name.lastIndexOf('.')) : req.name;

    return {
      id: req.id,
      name: req.name,
      outputName: `${base}.${ext}`,
      originalSize: req.buffer.byteLength,
      compressedSize: outBuffer.byteLength,
      width: targetW,
      height: targetH,
      blobBuffer: outBuffer,
      outputFormat: req.outputFormat,
    };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

export const ImageCompressor: React.FC = () => {
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [presetId, setPresetId] = useState<PresetId>('whatsapp');
  const [maxWidth, setMaxWidth] = useState(1600);
  const [maxHeight, setMaxHeight] = useState(1600);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [outputFormat, setOutputFormat] = useState<'image/jpeg' | 'image/png' | 'image/webp'>('image/jpeg');
  const [quality, setQuality] = useState(0.75);

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<ProcessedImageItem[]>([]);

  useEffect(() => {
    return () => {
      results.forEach((r) => URL.revokeObjectURL(r.previewUrl));
    };
  }, [results]);

  const selectPreset = (preset: PresetConfig) => {
    setPresetId(preset.id);
    if (preset.id !== 'custom') {
      setMaxWidth(preset.maxWidth);
      setMaxHeight(preset.maxHeight);
      setFitMode(preset.fitMode);
      setOutputFormat(preset.outputFormat);
      setQuality(preset.quality);
    }
  };

  const handleFiles = (files: File[]) => {
    setError(null);
    const images = files.filter((f) => f.type.startsWith('image/'));
    if (images.length === 0) {
      setError('Please select valid image files (JPG, PNG, or WebP).');
      return;
    }
    setSourceFiles((prev) => [...prev, ...images]);
  };

  const runBatchCompression = async () => {
    if (sourceFiles.length === 0) return;
    setError(null);
    results.forEach((r) => URL.revokeObjectURL(r.previewUrl));
    setResults([]);
    setProcessing(true);
    setProgress(0);

    const processed: ProcessedImageItem[] = [];
    const useWorker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
    const worker = useWorker
      ? new Worker(new URL('../../workers/imageWorker.ts', import.meta.url), { type: 'module' })
      : null;

    try {
      for (let i = 0; i < sourceFiles.length; i++) {
        const file = sourceFiles[i];
        const buffer = await file.arrayBuffer();
        const req: ImageJobRequest = {
          id: crypto.randomUUID(),
          name: file.name,
          buffer,
          mimeType: file.type || 'image/jpeg',
          maxWidth,
          maxHeight,
          fitMode,
          outputFormat,
          quality,
        };

        let res: ImageJobResponse;
        if (worker) {
          res = await new Promise<ImageJobResponse>((resolve, reject) => {
            const onMsg = (ev: MessageEvent<ImageJobResponse>) => {
              if (ev.data.id !== req.id) return;
              worker.removeEventListener('message', onMsg);
              if (ev.data.error) {
                reject(new Error(ev.data.error));
              } else {
                resolve(ev.data);
              }
            };
            worker.addEventListener('message', onMsg);
            worker.postMessage(req, [req.buffer]);
          }).catch(async (err) => {
            if (err instanceof Error && err.message === 'OFFSCREEN_UNSUPPORTED') {
              return processOnMainThreadFallback({
                ...req,
                buffer: await file.arrayBuffer(),
              });
            }
            throw err;
          });
        } else {
          res = await processOnMainThreadFallback(req);
        }

        const outBlob = new Blob([res.blobBuffer], { type: res.outputFormat });
        processed.push({
          id: res.id,
          originalName: res.name,
          outputName: res.outputName,
          originalSize: res.originalSize,
          compressedSize: res.compressedSize,
          width: res.width,
          height: res.height,
          blob: outBlob,
          previewUrl: URL.createObjectURL(outBlob),
        });
        setProgress(Math.round(((i + 1) / sourceFiles.length) * 100));
      }

      setResults(processed);
      const totalCompressed = processed.reduce((acc, item) => acc + item.compressedSize, 0);
      await recordRecentFile(
        processed.length === 1 ? processed[0].outputName : `${processed.length} compressed images`,
        'image-compressor',
        'Image Compressor',
        totalCompressed,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress one or more images.');
    } finally {
      worker?.terminate();
      setProcessing(false);
    }
  };

  const downloadAllZip = async () => {
    const zip = new JSZip();
    results.forEach((item) => {
      zip.file(item.outputName, item.blob);
    });
    const blob = await zip.generateAsync({ type: 'blob' });
    await platform.fileSystem.saveBlob(blob, 'kazi-compressed-images.zip');
  };

  const totalOrig = results.reduce((s, r) => s + r.originalSize, 0);
  const totalNew = results.reduce((s, r) => s + r.compressedSize, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Image Compressor &amp; Resizer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Batch compress JPG, PNG, and WebP images offline with ready-made presets and ZIP export.
          </p>
        </div>
        {sourceFiles.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setSourceFiles([]);
              results.forEach((r) => URL.revokeObjectURL(r.previewUrl));
              setResults([]);
              setError(null);
            }}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Clear Queue
          </button>
        )}
      </div>

      {/* 1. Drag-and-Drop */}
      <DropZone
        accept="image/jpeg,image/png,image/webp"
        multiple
        compact={sourceFiles.length > 0}
        onFiles={handleFiles}
        title="Drop images here or click to select batch"
        subtitle="Supports JPG, PNG, and WebP. Processed in a background Web Worker."
      />

      {/* Queued files */}
      {sourceFiles.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Queued Images ({sourceFiles.length})
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {sourceFiles.map((f, idx) => (
              <div
                key={`${f.name}-${idx}`}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                <ImageIcon className="h-3.5 w-3.5 text-slate-500" />
                <span className="max-w-[160px] truncate">{f.name}</span>
                <span className="font-mono text-slate-500 tabular-nums">{formatBytes(f.size)}</span>
                <button
                  type="button"
                  onClick={() => setSourceFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-slate-400 hover:text-red-600"
                  aria-label={`Remove ${f.name}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Options / Presets */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Select Preset
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(p)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  presetId === p.id
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{p.label}</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{p.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Max Width (px)
            </label>
            <input
              type="number"
              min={64}
              max={6000}
              value={maxWidth}
              onChange={(e) => {
                setPresetId('custom');
                setMaxWidth(Math.max(64, Number(e.target.value)));
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Max Height (px)
            </label>
            <input
              type="number"
              min={64}
              max={6000}
              value={maxHeight}
              onChange={(e) => {
                setPresetId('custom');
                setMaxHeight(Math.max(64, Number(e.target.value)));
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Output Format
            </label>
            <select
              value={outputFormat}
              onChange={(e) => {
                setPresetId('custom');
                setOutputFormat(e.target.value as typeof outputFormat);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="image/jpeg">JPEG (.jpg)</option>
              <option value="image/webp">WebP (.webp)</option>
              <option value="image/png">PNG (.png)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Quality ({Math.round(quality * 100)}%)
            </label>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              disabled={outputFormat === 'image/png'}
              value={quality}
              onChange={(e) => {
                setPresetId('custom');
                setQuality(Number(e.target.value));
              }}
              className="mt-2.5 w-full disabled:opacity-40"
            />
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3. Process */}
      {sourceFiles.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex-1 min-w-[200px]">
            {processing ? (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>Compressing batch...</span>
                  <span className="font-mono tabular-nums">{progress}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {sourceFiles.length} {sourceFiles.length === 1 ? 'image' : 'images'} ready to process.
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={processing}
            onClick={runBatchCompression}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {processing ? 'Compressing...' : 'Compress Images'}
          </button>
        </div>
      )}

      {/* 4. Preview & 5. Download */}
      {results.length > 0 && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Compressed Results ({results.length})
              </h2>
              <p className="mt-0.5 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-400">
                {formatBytes(totalOrig)} → {formatBytes(totalNew)} (
                {totalOrig > 0 ? Math.max(0, Math.round(((totalOrig - totalNew) / totalOrig) * 100)) : 0}
                % saved)
              </p>
            </div>
            <button
              type="button"
              onClick={downloadAllZip}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <FileArchive className="h-4 w-4" />
              Download All as ZIP
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((item) => {
              const savedPct =
                item.originalSize > 0
                  ? Math.round(((item.originalSize - item.compressedSize) / item.originalSize) * 100)
                  : 0;
              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800"
                >
                  <div>
                    <div className="aspect-video overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-950">
                      <img
                        src={item.previewUrl}
                        alt={item.outputName}
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <p className="mt-2.5 truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.outputName}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                      {item.width}×{item.height} · {formatBytes(item.originalSize)} →{' '}
                      {formatBytes(item.compressedSize)} ({savedPct >= 0 ? `-${savedPct}%` : `+${Math.abs(savedPct)}%`})
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => platform.fileSystem.saveBlob(item.blob, item.outputName)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
