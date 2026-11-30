import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileText,
  PenTool,
  RotateCw,
  Scissors,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import { DropZone } from '../../components/DropZone';
import { formatBytes } from '../../lib/formatters';
import {
  compressPdfWithRasterOption,
  inspectPdfFormFields,
  renderPdfSinglePage,
  renderPdfThumbnails,
  runPdfWorker,
  type DetectedPdfFormField,
  type PdfPageThumbnail,
} from '../../lib/pdfClient';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

type PdfMode =
  | 'merge'
  | 'split'
  | 'compress'
  | 'pages'
  | 'watermark'
  | 'numbers'
  | 'sign'
  | 'forms';

interface LoadedPdfFile {
  id: string;
  file: File;
  name: string;
  size: number;
  buffer: ArrayBuffer;
}

interface PageItem extends PdfPageThumbnail {
  rotation: number;
  deleted: boolean;
}

interface OutputArtifact {
  name: string;
  blob: Blob;
  size: number;
  previewUrl: string;
}

const PDF_TABS: Array<{ id: PdfMode; label: string }> = [
  { id: 'merge', label: 'Merge' },
  { id: 'split', label: 'Split' },
  { id: 'compress', label: 'Compress' },
  { id: 'pages', label: 'Reorder, Rotate & Delete' },
  { id: 'watermark', label: 'Watermark' },
  { id: 'numbers', label: 'Page Numbers' },
  { id: 'sign', label: 'Sign PDF' },
  { id: 'forms', label: 'Fill Forms' },
];

export const PdfStudio: React.FC = () => {
  const [mode, setMode] = useState<PdfMode>('merge');
  const [files, setFiles] = useState<LoadedPdfFile[]>([]);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<OutputArtifact[]>([]);

  // Split state
  const [splitMode, setSplitMode] = useState<'every' | 'ranges'>('every');
  const [splitRanges, setSplitRanges] = useState('1-2, 3');

  // Compress state
  const [compressLevel, setCompressLevel] = useState<'low' | 'medium' | 'high'>('medium');

  // Pages (reorder/rotate/delete) state
  const [pages, setPages] = useState<PageItem[]>([]);
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Watermark state
  const [watermarkType, setWatermarkType] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmFontSize, setWmFontSize] = useState(44);
  const [wmOpacity, setWmOpacity] = useState(0.25);
  const [wmRotation, setWmRotation] = useState(45);
  const [wmColor, setWmColor] = useState('#1E293B');
  const [wmPosition, setWmPosition] = useState<'diagonal' | 'center' | 'top-right' | 'bottom-right'>('diagonal');
  const [wmImageFile, setWmImageFile] = useState<{ buffer: ArrayBuffer; mime: string; name: string } | null>(null);
  const [wmImageScale, setWmImageScale] = useState(0.35);

  // Page numbers state
  const [numFormat, setNumFormat] = useState<'number' | 'x-of-y' | 'page-x-of-y'>('page-x-of-y');
  const [numPosition, setNumPosition] = useState<'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right'>('bottom-center');
  const [numStart, setNumStart] = useState(1);
  const [numFontSize, setNumFontSize] = useState(11);
  const [numMargin, setNumMargin] = useState(24);

  // Sign state
  const [signMethod, setSignMethod] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedSignature, setTypedSignature] = useState('Alex Morgan');
  const [sigColor, setSigColor] = useState('#0F172A');
  const [sigUploadedUrl, setSigUploadedUrl] = useState<string | null>(null);
  const [signPageIndex, setSignPageIndex] = useState(0);
  const [signTotalPages, setSignTotalPages] = useState(1);
  const [signPagePreview, setSignPagePreview] = useState<{ dataUrl: string; width: number; height: number } | null>(null);
  const [sigPlacement, setSigPlacement] = useState({ xRatio: 0.62, yRatio: 0.78, widthRatio: 0.25 });
  const signCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);

  // Forms state
  const [formFields, setFormFields] = useState<DetectedPdfFormField[]>([]);
  const [formValues, setFormValues] = useState<Record<string, string | boolean>>({});
  const [flattenForm, setFlattenForm] = useState(false);

  // Cleanup object URLs on unmount/reset
  useEffect(() => {
    return () => {
      outputs.forEach((o) => URL.revokeObjectURL(o.previewUrl));
    };
  }, [outputs]);

  const clearOutputs = () => {
    outputs.forEach((o) => URL.revokeObjectURL(o.previewUrl));
    setOutputs([]);
  };

  const resetAll = () => {
    clearOutputs();
    setFiles([]);
    setPages([]);
    setFormFields([]);
    setFormValues({});
    setSignPagePreview(null);
    setError(null);
    setProgress(0);
    setProgressMsg('');
  };

  const handleModeChange = (nextMode: PdfMode) => {
    setMode(nextMode);
    clearOutputs();
    setError(null);
    setProgress(0);
    if (nextMode !== 'merge' && files.length > 1) {
      setFiles((prev) => prev.slice(0, 1));
    }
  };

  const loadFiles = async (incoming: File[]) => {
    setError(null);
    clearOutputs();
    const pdfs = incoming.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (pdfs.length === 0) {
      setError('Please select valid PDF (.pdf) files.');
      return;
    }

    try {
      const loaded: LoadedPdfFile[] = await Promise.all(
        pdfs.map(async (f) => ({
          id: crypto.randomUUID(),
          file: f,
          name: f.name,
          size: f.size,
          buffer: await f.arrayBuffer(),
        })),
      );

      if (mode === 'merge') {
        setFiles((prev) => [...prev, ...loaded]);
      } else {
        setFiles([loaded[0]]);
      }
    } catch {
      setError('Could not read the selected PDF file. Please verify it is not damaged.');
    }
  };

  // Load thumbnails or form/sign preview when primary file or mode changes
  const primaryFile = files[0];

  useEffect(() => {
    let cancelled = false;
    if (!primaryFile) {
      setPages([]);
      setFormFields([]);
      setSignPagePreview(null);
      return;
    }

    if (mode === 'pages') {
      setLoadingThumbs(true);
      setError(null);
      renderPdfThumbnails(primaryFile.buffer, 0.32)
        .then((thumbs) => {
          if (cancelled) return;
          setPages(thumbs.map((t) => ({ ...t, rotation: 0, deleted: false })));
        })
        .catch(() => {
          if (!cancelled) {
            setError('Could not render PDF pages. The file may be encrypted or corrupted.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoadingThumbs(false);
        });
    } else if (mode === 'forms') {
      inspectPdfFormFields(primaryFile.buffer)
        .then(({ fields }) => {
          if (cancelled) return;
          setFormFields(fields);
          const initial: Record<string, string | boolean> = {};
          fields.forEach((f) => {
            if (f.type !== 'unsupported') initial[f.name] = f.value;
          });
          setFormValues(initial);
        })
        .catch(() => {
          if (!cancelled) {
            setError('Unable to inspect form fields inside this PDF.');
          }
        });
    } else if (mode === 'sign') {
      renderPdfSinglePage(primaryFile.buffer, signPageIndex, 560)
        .then((res) => {
          if (cancelled) return;
          setSignPagePreview({ dataUrl: res.dataUrl, width: res.width, height: res.height });
          setSignTotalPages(res.totalPages);
          if (signPageIndex >= res.totalPages) {
            setSignPageIndex(0);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setError('Could not render PDF page preview for signing.');
          }
        });
    }

    return () => {
      cancelled = true;
    };
  }, [primaryFile, mode, signPageIndex]);

  const createArtifactsFromWorker = async (
    items: Array<{ name: string; buffer: ArrayBuffer }>,
    toolSuffix: string,
  ) => {
    const built: OutputArtifact[] = items.map((item) => {
      const blob = new Blob([item.buffer], { type: 'application/pdf' });
      return {
        name: item.name,
        blob,
        size: blob.size,
        previewUrl: URL.createObjectURL(blob),
      };
    });
    setOutputs(built);
    const totalSize = built.reduce((acc, b) => acc + b.size, 0);
    await recordRecentFile(
      built.length === 1 ? built[0].name : `${built.length} split PDFs`,
      'pdf-studio',
      `PDF ${toolSuffix}`,
      totalSize,
    );
  };

  // Signature drawing handlers
  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const endDraw = () => {
    isDrawingRef.current = false;
  };

  const clearDrawCanvas = () => {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const buildSignaturePng = async (): Promise<{ buffer: ArrayBuffer; aspectRatio: number }> => {
    if (signMethod === 'draw') {
      const canvas = signCanvasRef.current;
      if (!canvas) throw new Error('Signature pad is not ready.');
      const ctx = canvas.getContext('2d');
      const pixels = ctx?.getImageData(0, 0, canvas.width, canvas.height).data;
      const hasInk = pixels ? Array.from(pixels).some((v, idx) => idx % 4 === 3 && v > 0) : false;
      if (!hasInk) throw new Error('Please draw your signature first.');
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to export signature.'))), 'image/png'),
      );
      return { buffer: await blob.arrayBuffer(), aspectRatio: canvas.width / canvas.height };
    }

    if (signMethod === 'type') {
      if (!typedSignature.trim()) throw new Error('Please type your signature.');
      const canvas = document.createElement('canvas');
      canvas.width = 480;
      canvas.height = 140;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable.');
      ctx.fillStyle = sigColor;
      ctx.font = 'italic 48px Georgia, "Times New Roman", serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(typedSignature.trim(), 20, 72, 440);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to render typed signature.'))), 'image/png'),
      );
      return { buffer: await blob.arrayBuffer(), aspectRatio: canvas.width / canvas.height };
    }

    if (!sigUploadedUrl) throw new Error('Please upload a signature image (PNG or JPG).');
    const img = new Image();
    img.src = sigUploadedUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to read uploaded signature image.'));
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 400;
    canvas.height = img.naturalHeight || 150;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to convert signature.'))), 'image/png'),
    );
    return { buffer: await blob.arrayBuffer(), aspectRatio: canvas.width / canvas.height };
  };

  const handleProcess = async () => {
    setError(null);
    clearOutputs();

    if (files.length === 0) {
      setError('Please upload a PDF file first.');
      return;
    }

    setProcessing(true);
    setProgress(8);
    setProgressMsg('Preparing PDF...');

    try {
      const id = crypto.randomUUID();

      if (mode === 'merge') {
        if (files.length < 2) {
          throw new Error('Add at least two PDF files to merge.');
        }
        const res = await runPdfWorker(
          {
            id,
            action: 'merge',
            files: files.map((f) => ({ name: f.name, buffer: f.buffer.slice(0) })),
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        await createArtifactsFromWorker(res.outputs, 'Merge');
      } else if (mode === 'split') {
        const res = await runPdfWorker(
          {
            id,
            action: 'split',
            buffer: primaryFile.buffer.slice(0),
            mode: splitMode,
            ranges: splitRanges,
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        await createArtifactsFromWorker(res.outputs, 'Split');
      } else if (mode === 'compress') {
        const compressedBuf = await compressPdfWithRasterOption(
          primaryFile.buffer,
          compressLevel,
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        const baseName = primaryFile.name.replace(/\.pdf$/i, '');
        await createArtifactsFromWorker(
          [{ name: `${baseName}-compressed.pdf`, buffer: compressedBuf }],
          'Compress',
        );
      } else if (mode === 'pages') {
        const activePages = pages.filter((p) => !p.deleted);
        if (activePages.length === 0) {
          throw new Error('At least one page must remain in the document.');
        }
        const res = await runPdfWorker(
          {
            id,
            action: 'transform-pages',
            buffer: primaryFile.buffer.slice(0),
            pages: activePages.map((p) => ({
              originalIndex: p.pageIndex,
              rotation: p.rotation,
            })),
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        const baseName = primaryFile.name.replace(/\.pdf$/i, '');
        await createArtifactsFromWorker(
          [{ name: `${baseName}-edited.pdf`, buffer: res.outputs[0].buffer }],
          'Page Edit',
        );
      } else if (mode === 'watermark') {
        if (watermarkType === 'text' && !wmText.trim()) {
          throw new Error('Enter watermark text.');
        }
        if (watermarkType === 'image' && !wmImageFile) {
          throw new Error('Upload a PNG or JPG image to use as a watermark.');
        }
        const res = await runPdfWorker(
          {
            id,
            action: 'watermark',
            buffer: primaryFile.buffer.slice(0),
            watermarkType,
            text: wmText,
            fontSize: wmFontSize,
            colorHex: wmColor,
            opacity: wmOpacity,
            rotation: wmRotation,
            position: wmPosition,
            imageBytes: wmImageFile?.buffer.slice(0),
            imageMime: wmImageFile?.mime,
            imageScale: wmImageScale,
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        const baseName = primaryFile.name.replace(/\.pdf$/i, '');
        await createArtifactsFromWorker(
          [{ name: `${baseName}-watermarked.pdf`, buffer: res.outputs[0].buffer }],
          'Watermark',
        );
      } else if (mode === 'numbers') {
        const res = await runPdfWorker(
          {
            id,
            action: 'page-numbers',
            buffer: primaryFile.buffer.slice(0),
            format: numFormat,
            position: numPosition,
            startNumber: numStart,
            fontSize: numFontSize,
            margin: numMargin,
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        const baseName = primaryFile.name.replace(/\.pdf$/i, '');
        await createArtifactsFromWorker(
          [{ name: `${baseName}-numbered.pdf`, buffer: res.outputs[0].buffer }],
          'Page Numbers',
        );
      } else if (mode === 'sign') {
        const { buffer: sigPng, aspectRatio } = await buildSignaturePng();
        const res = await runPdfWorker(
          {
            id,
            action: 'sign',
            buffer: primaryFile.buffer.slice(0),
            pageIndex: signPageIndex,
            signaturePng: sigPng,
            xRatio: sigPlacement.xRatio,
            yRatio: sigPlacement.yRatio,
            widthRatio: sigPlacement.widthRatio,
            aspectRatio,
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        const baseName = primaryFile.name.replace(/\.pdf$/i, '');
        await createArtifactsFromWorker(
          [{ name: `${baseName}-signed.pdf`, buffer: res.outputs[0].buffer }],
          'Sign',
        );
      } else if (mode === 'forms') {
        if (formFields.length === 0) {
          throw new Error('This PDF contains no fillable AcroForm fields.');
        }
        const res = await runPdfWorker(
          {
            id,
            action: 'fill-form',
            buffer: primaryFile.buffer.slice(0),
            values: formValues,
            flatten: flattenForm,
          },
          (p, m) => {
            setProgress(p);
            setProgressMsg(m);
          },
        );
        const baseName = primaryFile.name.replace(/\.pdf$/i, '');
        await createArtifactsFromWorker(
          [{ name: `${baseName}-filled.pdf`, buffer: res.outputs[0].buffer }],
          'Fill Form',
        );
      }

      setProgress(100);
      setProgressMsg('Complete');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while processing this PDF.');
    } finally {
      setProcessing(false);
    }
  };

  const downloadAllAsZip = async () => {
    const zip = new JSZip();
    outputs.forEach((item) => {
      zip.file(item.name, item.blob);
    });
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    await platform.fileSystem.saveBlob(zipBlob, 'split-pdfs.zip');
  };

  const moveMergeFile = (idx: number, dir: -1 | 1) => {
    setFiles((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const movePageItem = (from: number, to: number) => {
    if (from === to || to < 0 || to >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            PDF Studio
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Merge, split, compress, edit pages, watermark, number, sign, and fill PDF forms 100% locally.
          </p>
        </div>
        {files.length > 0 && (
          <button
            type="button"
            onClick={resetAll}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Start Over
          </button>
        )}
      </div>

      {/* Mode Selector */}
      <div
        role="tablist"
        aria-label="PDF Operations"
        className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-slate-800 dark:bg-slate-900"
      >
        {PDF_TABS.map((tab) => {
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleModeChange(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 1. Drag-and-Drop Zone */}
      {(files.length === 0 || mode === 'merge') && (
        <DropZone
          accept="application/pdf,.pdf"
          multiple={mode === 'merge'}
          compact={files.length > 0}
          onFiles={loadFiles}
          title={
            mode === 'merge'
              ? files.length > 0
                ? 'Drop more PDFs to append to merge queue'
                : 'Drop two or more PDF files here'
              : 'Drop a PDF file here or click to browse'
          }
          subtitle="All pages are processed in your browser with pdf-lib and pdf.js. Files never leave your device."
        />
      )}

      {/* Selected file summary / Merge queue */}
      {files.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {mode === 'merge' ? `Merge Queue (${files.length} files)` : 'Selected Document'}
            </h2>
            {mode !== 'merge' && (
              <button
                type="button"
                onClick={resetAll}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
              >
                Change file
              </button>
            )}
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {files.map((f, idx) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                    {f.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {formatBytes(f.size)}
                  </span>
                </div>
                {mode === 'merge' && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveMergeFile(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                      aria-label={`Move ${f.name} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveMergeFile(idx, 1)}
                      disabled={idx === files.length - 1}
                      className="rounded p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                      aria-label={`Move ${f.name} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((item) => item.id !== f.id))}
                      className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      aria-label={`Remove ${f.name}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 2. Mode Options */}
      {primaryFile && mode === 'split' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Split Options
          </h2>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setSplitMode('every')}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                splitMode === 'every'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Every Page (1 PDF per page)
            </button>
            <button
              type="button"
              onClick={() => setSplitMode('ranges')}
              className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                splitMode === 'ranges'
                  ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              Custom Page Ranges
            </button>
          </div>
          {splitMode === 'ranges' && (
            <div>
              <label
                htmlFor="split-ranges"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Comma-separated page ranges (creates one PDF per range)
              </label>
              <input
                id="split-ranges"
                type="text"
                value={splitRanges}
                onChange={(e) => setSplitRanges(e.target.value)}
                placeholder="e.g. 1-3, 4-5, 6"
                className="mt-1.5 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          )}
        </div>
      )}

      {primaryFile && mode === 'compress' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Compression Profile
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                id: 'low' as const,
                title: 'Lossless Structure',
                desc: 'Keeps crisp selectable text & vectors while compacting object streams.',
              },
              {
                id: 'medium' as const,
                title: 'Balanced (Recommended)',
                desc: 'Optimizes scanned & image-heavy PDFs at 150 DPI for email sharing.',
              },
              {
                id: 'high' as const,
                title: 'Maximum Savings',
                desc: 'Smallest file size (100 DPI) ideal for WhatsApp and low-bandwidth uploads.',
              },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCompressLevel(opt.id)}
                className={`rounded-xl border p-4 text-left transition-colors ${
                  compressLevel === opt.id
                    ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/60'
                }`}
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {opt.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {opt.desc}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {primaryFile && mode === 'pages' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Page Thumbnails ({pages.filter((p) => !p.deleted).length} active of {pages.length})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag thumbnails to reorder, or use the rotate and delete controls on each page.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 })))
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCw className="h-3.5 w-3.5" />
              Rotate All +90°
            </button>
          </div>

          {loadingThumbs ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Rendering page thumbnails...
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {pages.map((p, idx) => (
                <div
                  key={`${p.pageNumber}-${idx}`}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null) {
                      movePageItem(dragIndex, idx);
                      setDragIndex(null);
                    }
                  }}
                  className={`flex flex-col rounded-xl border p-2.5 transition-colors ${
                    p.deleted
                      ? 'border-red-300 bg-red-50/40 opacity-60 dark:border-red-900 dark:bg-red-950/20'
                      : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-900">
                    <img
                      src={p.dataUrl}
                      alt={`Page ${p.pageNumber}`}
                      style={{ transform: `rotate(${p.rotation}deg)` }}
                      className="max-h-full max-w-full object-contain transition-transform duration-150"
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-mono tabular-nums">
                      P.{p.pageNumber} {p.rotation > 0 ? `(${p.rotation}°)` : ''}
                    </span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPages((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, rotation: (item.rotation + 90) % 360 } : item,
                            ),
                          )
                        }
                        className="rounded p-1 hover:bg-slate-200 dark:hover:bg-slate-800"
                        title="Rotate 90°"
                        aria-label={`Rotate page ${p.pageNumber}`}
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPages((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, deleted: !item.deleted } : item,
                            ),
                          )
                        }
                        className={`rounded p-1 ${
                          p.deleted
                            ? 'text-blue-600 hover:bg-blue-50 dark:text-blue-400'
                            : 'text-red-600 hover:bg-red-50 dark:text-red-400'
                        }`}
                        title={p.deleted ? 'Restore page' : 'Delete page'}
                        aria-label={p.deleted ? `Restore page ${p.pageNumber}` : `Delete page ${p.pageNumber}`}
                      >
                        {p.deleted ? <Undo2 className="h-3.5 w-3.5" /> : <Trash2 className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {primaryFile && mode === 'watermark' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWatermarkType('text')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
                watermarkType === 'text'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Text Watermark
            </button>
            <button
              type="button"
              onClick={() => setWatermarkType('image')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
                watermarkType === 'image'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              Image Watermark
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {watermarkType === 'text' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Watermark Text
                  </label>
                  <input
                    type="text"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Font Size ({wmFontSize}pt)
                  </label>
                  <input
                    type="range"
                    min={16}
                    max={96}
                    value={wmFontSize}
                    onChange={(e) => setWmFontSize(Number(e.target.value))}
                    className="mt-2.5 w-full"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Text Color
                  </label>
                  <input
                    type="color"
                    value={wmColor}
                    onChange={(e) => setWmColor(e.target.value)}
                    className="mt-1 h-9 w-20 cursor-pointer rounded border border-slate-300 bg-white p-1 dark:border-slate-700 dark:bg-slate-950"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2 space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Watermark Image (PNG or JPG)
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const buffer = await file.arrayBuffer();
                    setWmImageFile({ buffer, mime: file.type, name: file.name });
                  }}
                  className="block text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium dark:text-slate-300 dark:file:bg-slate-800"
                />
                {wmImageFile && (
                  <p className="text-xs text-slate-500">Loaded: {wmImageFile.name}</p>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Image Scale ({Math.round(wmImageScale * 100)}%)
                  </label>
                  <input
                    type="range"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={wmImageScale}
                    onChange={(e) => setWmImageScale(Number(e.target.value))}
                    className="mt-1 w-full max-w-xs"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Position
              </label>
              <select
                value={wmPosition}
                onChange={(e) => setWmPosition(e.target.value as typeof wmPosition)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="diagonal">Diagonal Center</option>
                <option value="center">Center</option>
                <option value="top-right">Top Right</option>
                <option value="bottom-right">Bottom Right</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Opacity ({Math.round(wmOpacity * 100)}%)
              </label>
              <input
                type="range"
                min={0.05}
                max={0.9}
                step={0.05}
                value={wmOpacity}
                onChange={(e) => setWmOpacity(Number(e.target.value))}
                className="mt-2.5 w-full"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Rotation ({wmRotation}°)
              </label>
              <input
                type="range"
                min={-90}
                max={90}
                step={5}
                value={wmRotation}
                onChange={(e) => setWmRotation(Number(e.target.value))}
                className="mt-2.5 w-full"
              />
            </div>
          </div>
        </div>
      )}

      {primaryFile && mode === 'numbers' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Page Numbering Options
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Format
              </label>
              <select
                value={numFormat}
                onChange={(e) => setNumFormat(e.target.value as typeof numFormat)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="page-x-of-y">Page 1 of N</option>
                <option value="x-of-y">1 / N</option>
                <option value="number">1, 2, 3...</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Position
              </label>
              <select
                value={numPosition}
                onChange={(e) => setNumPosition(e.target.value as typeof numPosition)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-center">Top Center</option>
                <option value="top-right">Top Right</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Start From
              </label>
              <input
                type="number"
                min={1}
                value={numStart}
                onChange={(e) => setNumStart(Math.max(1, Number(e.target.value)))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Font Size / Margin
              </label>
              <div className="mt-1 flex gap-2">
                <input
                  type="number"
                  min={8}
                  max={24}
                  value={numFontSize}
                  onChange={(e) => setNumFontSize(Number(e.target.value))}
                  aria-label="Font size"
                  className="w-1/2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="number"
                  min={10}
                  max={72}
                  value={numMargin}
                  onChange={(e) => setNumMargin(Number(e.target.value))}
                  aria-label="Margin"
                  className="w-1/2 rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {primaryFile && mode === 'sign' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              1. Create Signature
            </h2>

            <div className="flex gap-1.5">
              {(['draw', 'type', 'upload'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSignMethod(m)}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                    signMethod === m
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {signMethod === 'draw' && (
              <div className="space-y-2">
                <canvas
                  ref={signCanvasRef}
                  width={400}
                  height={150}
                  onPointerDown={startDraw}
                  onPointerMove={moveDraw}
                  onPointerUp={endDraw}
                  onPointerLeave={endDraw}
                  className="w-full touch-none rounded-lg border border-slate-300 bg-white cursor-crosshair"
                />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Ink:</span>
                    {['#0F172A', '#1D4ED8', '#047857'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSigColor(c)}
                        style={{ backgroundColor: c }}
                        className={`h-5 w-5 rounded-full border-2 ${
                          sigColor === c ? 'border-blue-500 scale-110' : 'border-transparent'
                        }`}
                        aria-label={`Ink color ${c}`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={clearDrawCanvas}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    Clear Pad
                  </button>
                </div>
              </div>
            )}

            {signMethod === 'type' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={typedSignature}
                  onChange={(e) => setTypedSignature(e.target.value)}
                  placeholder="Type your full name"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex h-24 items-center justify-center rounded-lg border border-slate-200 bg-white px-4">
                  <span
                    style={{ color: sigColor, fontFamily: 'Georgia, serif' }}
                    className="text-3xl italic"
                  >
                    {typedSignature || 'Preview'}
                  </span>
                </div>
              </div>
            )}

            {signMethod === 'upload' && (
              <div className="space-y-2">
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const url = URL.createObjectURL(file);
                    setSigUploadedUrl(url);
                  }}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-xs file:font-medium dark:text-slate-300 dark:file:bg-slate-800"
                />
                {sigUploadedUrl && (
                  <img
                    src={sigUploadedUrl}
                    alt="Uploaded signature"
                    className="h-24 w-full rounded-lg border border-slate-200 bg-white object-contain p-2"
                  />
                )}
              </div>
            )}

            <div className="space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Target Page
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={signPageIndex <= 0}
                    onClick={() => setSignPageIndex((i) => Math.max(0, i - 1))}
                    className="rounded border border-slate-200 px-2 py-0.5 text-xs disabled:opacity-40 dark:border-slate-700"
                  >
                    Prev
                  </button>
                  <span className="font-mono text-xs tabular-nums">
                    {signPageIndex + 1} / {signTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={signPageIndex >= signTotalPages - 1}
                    onClick={() => setSignPageIndex((i) => Math.min(signTotalPages - 1, i + 1))}
                    className="rounded border border-slate-200 px-2 py-0.5 text-xs disabled:opacity-40 dark:border-slate-700"
                  >
                    Next
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Signature Width ({Math.round(sigPlacement.widthRatio * 100)}% of page)
                </label>
                <input
                  type="range"
                  min={0.12}
                  max={0.5}
                  step={0.02}
                  value={sigPlacement.widthRatio}
                  onChange={(e) =>
                    setSigPlacement((prev) => ({ ...prev, widthRatio: Number(e.target.value) }))
                  }
                  className="mt-1 w-full"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2. Click on Page to Place Signature
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Click anywhere on the page preview below to position the signature box.
            </p>
            <div className="mt-3 flex justify-center rounded-lg border border-slate-200 bg-slate-100 p-3 dark:border-slate-800 dark:bg-slate-950">
              {signPagePreview ? (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const xRatio = Math.min(
                      Math.max(0, (e.clientX - rect.left) / rect.width - sigPlacement.widthRatio / 2),
                      1 - sigPlacement.widthRatio,
                    );
                    const yRatio = Math.min(
                      Math.max(0, (e.clientY - rect.top) / rect.height - 0.04),
                      0.9,
                    );
                    setSigPlacement((prev) => ({ ...prev, xRatio, yRatio }));
                  }}
                  className="relative inline-block cursor-crosshair select-none overflow-hidden shadow-sm"
                >
                  <img
                    src={signPagePreview.dataUrl}
                    alt="PDF page preview"
                    className="max-h-[440px] w-auto"
                  />
                  <div
                    style={{
                      left: `${sigPlacement.xRatio * 100}%`,
                      top: `${sigPlacement.yRatio * 100}%`,
                      width: `${sigPlacement.widthRatio * 100}%`,
                    }}
                    className="pointer-events-none absolute flex aspect-[5/2] items-center justify-center rounded border-2 border-dashed border-blue-600 bg-blue-500/15 text-[11px] font-medium text-blue-700"
                  >
                    <PenTool className="mr-1 h-3 w-3" />
                    Signature
                  </div>
                </div>
              ) : (
                <div className="py-16 text-xs text-slate-500">Loading page preview...</div>
              )}
            </div>
          </div>
        </div>
      )}

      {primaryFile && mode === 'forms' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                PDF Form Fields ({formFields.length} detected)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Edit fillable fields locally and optionally flatten them so values become permanent text.
              </p>
            </div>
            {formFields.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={flattenForm}
                  onChange={(e) => setFlattenForm(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Flatten form after filling
              </label>
            )}
          </div>

          {formFields.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              No interactive AcroForm fields were detected in this PDF. You can use <strong>Sign PDF</strong> or <strong>Watermark</strong> to stamp text/signatures onto flat PDFs.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {formFields.map((field) => (
                <div key={field.name}>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {field.name}
                  </label>
                  {field.type === 'text' && (
                    <input
                      type="text"
                      value={String(formValues[field.name] ?? '')}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                  )}
                  {field.type === 'checkbox' && (
                    <label className="mt-2 inline-flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={Boolean(formValues[field.name])}
                        onChange={(e) =>
                          setFormValues((prev) => ({ ...prev, [field.name]: e.target.checked }))
                        }
                      />
                      <span>Checked</span>
                    </label>
                  )}
                  {(field.type === 'dropdown' || field.type === 'radio') && (
                    <select
                      value={String(formValues[field.name] ?? '')}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [field.name]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="">— Select —</option>
                      {field.options?.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3. Process CTA + Progress bar */}
      {files.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex-1 min-w-[200px]">
            {processing ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                  <span>{progressMsg}</span>
                  <span className="font-mono tabular-nums">{progress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className="h-full bg-blue-600 transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ready to process locally in Web Worker.
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={processing}
            onClick={handleProcess}
            className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            <Scissors className="h-4 w-4" />
            {processing ? 'Processing...' : `Apply ${PDF_TABS.find((t) => t.id === mode)?.label}`}
          </button>
        </div>
      )}

      {/* 4. Preview & 5. Download */}
      {outputs.length > 0 && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ready for Download ({outputs.length} {outputs.length === 1 ? 'file' : 'files'})
                </h2>
                {mode === 'compress' && primaryFile && outputs[0] && (
                  <p className="text-xs text-slate-600 tabular-nums dark:text-slate-400">
                    {formatBytes(primaryFile.size)} → {formatBytes(outputs[0].size)} (
                    {Math.max(
                      0,
                      Math.round(((primaryFile.size - outputs[0].size) / primaryFile.size) * 100),
                    )}
                    % smaller)
                  </p>
                )}
              </div>
            </div>

            {outputs.length > 1 && (
              <button
                type="button"
                onClick={downloadAllAsZip}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Download All as ZIP
              </button>
            )}
          </div>

          <ul className="divide-y divide-emerald-200/70 rounded-lg border border-emerald-200 bg-white dark:divide-emerald-900/40 dark:border-emerald-900/40 dark:bg-slate-900">
            {outputs.map((out) => (
              <li key={out.name} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {out.name}
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {formatBytes(out.size)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => platform.fileSystem.saveBlob(out.blob, out.name)}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </li>
            ))}
          </ul>

          {outputs.length === 1 && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
              <iframe
                title="Processed PDF preview"
                src={outputs[0].previewUrl}
                className="h-[420px] w-full"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
