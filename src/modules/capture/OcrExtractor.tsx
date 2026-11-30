import React, { useState } from 'react';
import { Check, Copy, Download, ScanText, ShieldAlert } from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { platform } from '../../platform';

export const OcrExtractor: React.FC = () => {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [language, setLanguage] = useState<'eng' | 'fra' | 'eng+fra'>('eng');
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [text, setText] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setImageFile(f);
    setPreviewUrl(URL.createObjectURL(f));
    setText('');
    setError(null);
  };

  const runOcr = async () => {
    if (!imageFile) return;
    setProcessing(true);
    setProgress(0);
    setStatusMsg('Loading OCR engine...');
    setError(null);

    try {
      // Lazy-load tesseract.js only when OCR is triggered
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(language, 1, {
        logger: (m) => {
          if (m.status) setStatusMsg(m.status);
          if (typeof m.progress === 'number') {
            setProgress(Math.round(m.progress * 100));
          }
        },
      });
      const result = await worker.recognize(imageFile);
      setText(result.data.text);
      await worker.terminate();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'OCR failed. On first run, language data is downloaded and cached for offline use.',
      );
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          OCR Text Extractor
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Extract English and French text from images locally using tesseract.js (loaded on demand).
        </p>
      </div>

      <DropZone
        accept="image/*"
        compact={Boolean(imageFile)}
        onFiles={handleFile}
        title={imageFile ? `Loaded: ${imageFile.name}` : 'Drop an image with text here'}
        subtitle="Supports PNG, JPG, WebP, and scanned photos."
      />

      {imageFile && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Document Language
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as typeof language)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="eng">English</option>
              <option value="fra">French (Français)</option>
              <option value="eng+fra">English + French</option>
            </select>
          </div>

          <button
            type="button"
            disabled={processing}
            onClick={runOcr}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <ScanText className="h-4 w-4" />
            {processing ? `Recognizing (${progress}%)...` : 'Extract Text'}
          </button>
        </div>
      )}

      {processing && (
        <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300">
            <span className="capitalize">{statusMsg}</span>
            <span className="font-mono tabular-nums">{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(previewUrl || text) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {previewUrl && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="mb-2 text-xs font-semibold text-slate-500">Source Image</p>
              <img src={previewUrl} alt="OCR source" className="max-h-96 w-full rounded-lg object-contain" />
            </div>
          )}

          <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Extracted Text</p>
              {text && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(text);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium dark:border-slate-700"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void platform.fileSystem.saveBlob(
                        new Blob([text], { type: 'text/plain;charset=utf-8' }),
                        'ocr-extracted.txt',
                      )
                    }
                    className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
                  >
                    <Download className="h-3.5 w-3.5" />
                    .TXT
                  </button>
                </div>
              )}
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={14}
              placeholder="Extracted text will appear here..."
              className="w-full flex-1 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed dark:border-slate-800 dark:bg-slate-950"
            />
          </div>
        </div>
      )}
    </div>
  );
};
