import React, { useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { formatBytes } from '../../lib/formatters';
import { getPdfJs } from '../../lib/pdfClient';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

type ConverterMode = 'images-to-pdf' | 'pdf-to-images' | 'docx' | 'spreadsheet' | 'markdown';

async function imageFileToPngBytes(file: File): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode image "${file.name}".`));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 1;
    canvas.height = img.naturalHeight || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image conversion failed.'))), 'image/png');
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

function sanitizeHtmlFragment(rawHtml: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const blockedTags = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta'];
  blockedTags.forEach((tag) => {
    doc.querySelectorAll(tag).forEach((el) => el.remove());
  });
  doc.querySelectorAll('*').forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'src') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return doc.body.innerHTML;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapTextLines(
  text: string,
  maxWidth: number,
  font: { widthOfTextAtSize: (s: string, size: number) => number },
  size: number,
): string[] {
  const clean = text.replace(/\r/g, '');
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      // Strip characters outside WinAnsi safely for StandardFonts
      const safeCandidate = candidate.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
      if (font.widthOfTextAtSize(safeCandidate, size) <= maxWidth) {
        current = safeCandidate;
      } else {
        if (current) lines.push(current);
        current = word.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

async function generateTextPdf(title: string, bodyText: string): Promise<Blob> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  const regular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  page.drawText(title.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'), {
    x: margin,
    y,
    size: 15,
    font: bold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 26;

  const lines = wrapTextLines(bodyText, maxWidth, regular, 10.5);
  for (const line of lines) {
    if (y < margin + 20) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
    if (line === '') {
      y -= 8;
      continue;
    }
    const isHeading = /^#{1,3}\s/.test(line);
    const display = isHeading ? line.replace(/^#{1,3}\s+/, '') : line;
    page.drawText(display, {
      x: margin,
      y,
      size: isHeading ? 12.5 : 10.5,
      font: isHeading ? bold : regular,
      color: rgb(0.12, 0.16, 0.24),
    });
    y -= isHeading ? 18 : 15;
  }

  const bytes = await pdfDoc.save();
  return new Blob([bytes.slice().buffer], { type: 'application/pdf' });
}

export const FormatConverters: React.FC = () => {
  const [mode, setMode] = useState<ConverterMode>('images-to-pdf');
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Images -> PDF
  const [imgFiles, setImgFiles] = useState<File[]>([]);
  const [pageLayout, setPageLayout] = useState<'fit-a4' | 'original'>('fit-a4');

  // PDF -> Images
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [imgFormat, setImgFormat] = useState<'png' | 'jpeg'>('png');
  const [pdfPreviews, setPdfPreviews] = useState<string[]>([]);

  // DOCX
  const [docxFile, setDocxFile] = useState<File | null>(null);
  const [docxText, setDocxText] = useState('');
  const [docxHtml, setDocxHtml] = useState('');

  // Spreadsheet (Excel <-> CSV -> PDF)
  const [sheetFile, setSheetFile] = useState<File | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState<string>('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);

  // Markdown / Text
  const [mdTitle, setMdTitle] = useState('Document Notes');
  const [mdText, setMdText] = useState(
    '# Meeting Summary\n\n- Action item 1: Finalize quarterly budget.\n- Action item 2: Share timeline with team.\n\nAll conversion happens offline in your browser.',
  );

  const resetMessages = () => {
    setError(null);
    setStatusMsg(null);
    setProgress(0);
  };

  const convertImagesToPdf = async () => {
    if (imgFiles.length === 0) return;
    setBusy(true);
    resetMessages();
    try {
      const { PDFDocument } = await import('pdf-lib');
      const doc = await PDFDocument.create();
      for (let i = 0; i < imgFiles.length; i++) {
        const f = imgFiles[i];
        let embedded;
        if (f.type === 'image/jpeg' || /\.jpe?g$/i.test(f.name)) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          embedded = await doc.embedJpg(bytes);
        } else {
          const pngBytes = f.type === 'image/png' ? new Uint8Array(await f.arrayBuffer()) : await imageFileToPngBytes(f);
          embedded = await doc.embedPng(pngBytes);
        }

        if (pageLayout === 'original') {
          const p = doc.addPage([embedded.width, embedded.height]);
          p.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
        } else {
          const a4W = 595.28;
          const a4H = 841.89;
          const margin = 24;
          const maxW = a4W - margin * 2;
          const maxH = a4H - margin * 2;
          const scale = Math.min(maxW / embedded.width, maxH / embedded.height, 1);
          const drawW = embedded.width * scale;
          const drawH = embedded.height * scale;
          const p = doc.addPage([a4W, a4H]);
          p.drawImage(embedded, {
            x: (a4W - drawW) / 2,
            y: (a4H - drawH) / 2,
            width: drawW,
            height: drawH,
          });
        }
        setProgress(Math.round(((i + 1) / imgFiles.length) * 100));
      }
      const bytes = await doc.save();
      const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' });
      await platform.fileSystem.saveBlob(blob, 'images-converted.pdf');
      await recordRecentFile('images-converted.pdf', 'converters', 'Format Converters', blob.size);
      setStatusMsg(`Converted ${imgFiles.length} image(s) into images-converted.pdf.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert images to PDF.');
    } finally {
      setBusy(false);
    }
  };

  const convertPdfToImagesZip = async () => {
    if (!pdfFile) return;
    setBusy(true);
    resetMessages();
    setPdfPreviews([]);
    try {
      const pdfjs = await getPdfJs();
      const buf = await pdfFile.arrayBuffer();
      const task = pdfjs.getDocument({ data: buf });
      const pdf = await task.promise;
      const zip = new JSZip();
      const previews: string[] = [];

      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const vp = page.getViewport({ scale: 2.0 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          const mime = imgFormat === 'png' ? 'image/png' : 'image/jpeg';
          const blob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob(
              (b) => (b ? resolve(b) : reject(new Error('Failed to render page.'))),
              mime,
              0.92,
            );
          });
          zip.file(`page-${String(i).padStart(3, '0')}.${imgFormat === 'png' ? 'png' : 'jpg'}`, blob);
          if (i <= 4) {
            previews.push(canvas.toDataURL('image/jpeg', 0.55));
          }
        }
        setProgress(Math.round((i / pdf.numPages) * 90));
      }
      await task.destroy();
      setPdfPreviews(previews);
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const base = pdfFile.name.replace(/\.pdf$/i, '');
      await platform.fileSystem.saveBlob(zipBlob, `${base}-pages.zip`);
      await recordRecentFile(`${base}-pages.zip`, 'converters', 'Format Converters', zipBlob.size);
      setProgress(100);
      setStatusMsg(`Exported ${pdf.numPages} page(s) as ${imgFormat.toUpperCase()} images in ZIP.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF rendering failed.');
    } finally {
      setBusy(false);
    }
  };

  const loadDocx = async (file: File) => {
    resetMessages();
    setDocxFile(file);
    try {
      const mammoth = await import('mammoth');
      const buffer = await file.arrayBuffer();
      const [rawRes, htmlRes] = await Promise.all([
        mammoth.extractRawText({ arrayBuffer: buffer.slice(0) }),
        mammoth.convertToHtml({ arrayBuffer: buffer.slice(0) }),
      ]);
      setDocxText(rawRes.value);
      setDocxHtml(sanitizeHtmlFragment(htmlRes.value));
      setStatusMsg(`Loaded "${file.name}". Preview and choose PDF or HTML export below.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read .docx file.');
    }
  };

  const loadSpreadsheet = async (file: File, chosenSheet?: string) => {
    resetMessages();
    setSheetFile(file);
    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      setSheetNames(wb.SheetNames);
      const target = chosenSheet && wb.SheetNames.includes(chosenSheet) ? chosenSheet : wb.SheetNames[0];
      setActiveSheet(target);
      const ws = wb.Sheets[target];
      const rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false }) as string[][];
      setSheetRows(rows.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : [])));
      setStatusMsg(`Parsed sheet "${target}" (${rows.length} rows).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read spreadsheet.');
    }
  };

  const exportSpreadsheet = async (target: 'xlsx' | 'csv' | 'pdf') => {
    if (sheetRows.length === 0 || !sheetFile) return;
    setBusy(true);
    resetMessages();
    const base = sheetFile.name.replace(/\.(xlsx|xls|csv)$/i, '');
    try {
      if (target === 'xlsx' || target === 'csv') {
        const XLSX = await import('xlsx');
        const ws = XLSX.utils.aoa_to_sheet(sheetRows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, activeSheet || 'Sheet1');
        if (target === 'csv') {
          const csv = XLSX.utils.sheet_to_csv(ws);
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          await platform.fileSystem.saveBlob(blob, `${base}.csv`);
          await recordRecentFile(`${base}.csv`, 'converters', 'Format Converters', blob.size);
        } else {
          const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
          const blob = new Blob([out], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          await platform.fileSystem.saveBlob(blob, `${base}.xlsx`);
          await recordRecentFile(`${base}.xlsx`, 'converters', 'Format Converters', blob.size);
        }
        setStatusMsg(`Exported ${base}.${target}.`);
      } else {
        const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        const pageW = 841.89; // A4 landscape for tables
        const pageH = 595.28;
        const margin = 36;
        const maxCols = Math.max(1, Math.min(8, ...sheetRows.slice(0, 20).map((r) => r.length)));
        const colW = (pageW - margin * 2) / maxCols;

        let page = pdfDoc.addPage([pageW, pageH]);
        let y = pageH - margin;
        page.drawText(`${base} (${activeSheet})`.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?'), {
          x: margin,
          y,
          size: 13,
          font: bold,
          color: rgb(0.06, 0.09, 0.16),
        });
        y -= 22;

        for (let rIdx = 0; rIdx < sheetRows.length; rIdx++) {
          if (y < margin + 18) {
            page = pdfDoc.addPage([pageW, pageH]);
            y = pageH - margin;
          }
          const row = sheetRows[rIdx];
          for (let c = 0; c < maxCols; c++) {
            const raw = (row[c] ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
            const trimmed = raw.length > 22 ? `${raw.slice(0, 20)}..` : raw;
            page.drawText(trimmed, {
              x: margin + c * colW,
              y,
              size: 8.5,
              font: rIdx === 0 ? bold : font,
              color: rgb(0.15, 0.18, 0.25),
            });
          }
          y -= 15;
          if (rIdx === 0) {
            page.drawLine({
              start: { x: margin, y: y + 10 },
              end: { x: pageW - margin, y: y + 10 },
              thickness: 0.7,
              color: rgb(0.8, 0.84, 0.9),
            });
          }
        }
        const bytes = await pdfDoc.save();
        const blob = new Blob([bytes.slice().buffer], { type: 'application/pdf' });
        await platform.fileSystem.saveBlob(blob, `${base}-table.pdf`);
        await recordRecentFile(`${base}-table.pdf`, 'converters', 'Format Converters', blob.size);
        setStatusMsg(`Exported formatted PDF table (${sheetRows.length} rows).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Spreadsheet export failed.');
    } finally {
      setBusy(false);
    }
  };

  const mdLines = useMemo(() => mdText.split('\n'), [mdText]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Format Converters
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Convert Images ↔ PDF, Word (.docx) → PDF/HTML, Excel/CSV tables, and Text/Markdown → PDF offline.
        </p>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {[
          { id: 'images-to-pdf' as const, label: 'Images → PDF', icon: ImageIcon },
          { id: 'pdf-to-images' as const, label: 'PDF → Images', icon: FileText },
          { id: 'docx' as const, label: 'Word (.docx) → PDF/HTML', icon: ArrowLeftRight },
          { id: 'spreadsheet' as const, label: 'Excel / CSV → PDF', icon: FileSpreadsheet },
          { id: 'markdown' as const, label: 'Text / Markdown → PDF', icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMode(item.id);
                resetMessages();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                mode === item.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {busy && progress > 0 && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div className="h-full bg-blue-600 transition-all" style={{ width: `${progress}%` }} />
        </div>
      )}

      {/* 1. Images -> PDF */}
      {mode === 'images-to-pdf' && (
        <div className="space-y-4">
          <DropZone
            accept="image/jpeg,image/png,image/webp"
            multiple
            onFiles={(files) => setImgFiles((prev) => [...prev, ...files])}
            title="Drop JPG, PNG, or WebP images"
            subtitle="Each image becomes one page in the generated PDF."
          />
          {imgFiles.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs">
                  <span className="font-semibold">{imgFiles.length} image(s) queued</span>
                  <select
                    value={pageLayout}
                    onChange={(e) => setPageLayout(e.target.value as 'fit-a4' | 'original')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="fit-a4">Fit centered on A4 pages</option>
                    <option value="original">Match original image dimensions</option>
                  </select>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImgFiles([])}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={convertImagesToPdf}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Convert &amp; Download PDF
                  </button>
                </div>
              </div>
              <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                {imgFiles.map((f, idx) => (
                  <li key={`${f.name}-${idx}`} className="flex items-center justify-between py-2">
                    <span className="truncate">{f.name}</span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-slate-500 tabular-nums">{formatBytes(f.size)}</span>
                      <button
                        type="button"
                        onClick={() => setImgFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-600"
                        aria-label={`Remove ${f.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 2. PDF -> Images */}
      {mode === 'pdf-to-images' && (
        <div className="space-y-4">
          <DropZone
            accept="application/pdf"
            onFiles={(files) => {
              setPdfFile(files[0]);
              setPdfPreviews([]);
            }}
            title="Drop a PDF file to extract pages as images"
            subtitle="Exports every page inside a single ZIP archive."
          />
          {pdfFile && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{pdfFile.name}</p>
                  <p className="font-mono text-xs text-slate-500 tabular-nums">{formatBytes(pdfFile.size)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={imgFormat}
                    onChange={(e) => setImgFormat(e.target.value as 'png' | 'jpeg')}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="png">PNG (Lossless)</option>
                    <option value="jpeg">JPG (Compact)</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={convertPdfToImagesZip}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export Images ZIP
                  </button>
                </div>
              </div>
              {pdfPreviews.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {pdfPreviews.map((src, i) => (
                    <img
                      key={i}
                      src={src}
                      alt={`Page ${i + 1}`}
                      className="rounded border border-slate-200 dark:border-slate-700"
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. Word (.docx) -> PDF / HTML */}
      {mode === 'docx' && (
        <div className="space-y-4">
          <DropZone
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onFiles={(files) => void loadDocx(files[0])}
            title="Drop a Word (.docx) document"
            subtitle="Extracts document structure locally using mammoth.js."
          />
          {docxFile && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-semibold">{docxFile.name}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const base = docxFile.name.replace(/\.docx$/i, '');
                      const htmlDoc = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(base)}</title></head><body>${docxHtml}</body></html>`;
                      const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8' });
                      await platform.fileSystem.saveBlob(blob, `${base}.html`);
                      await recordRecentFile(`${base}.html`, 'converters', 'Format Converters', blob.size);
                    }}
                    className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Download HTML
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const base = docxFile.name.replace(/\.docx$/i, '');
                      const blob = await generateTextPdf(base, docxText);
                      await platform.fileSystem.saveBlob(blob, `${base}.pdf`);
                      await recordRecentFile(`${base}.pdf`, 'converters', 'Format Converters', blob.size);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF
                  </button>
                </div>
              </div>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                {docxText || 'No readable text extracted.'}
              </pre>
            </div>
          )}
        </div>
      )}

      {/* 4. Excel / CSV <-> PDF Table */}
      {mode === 'spreadsheet' && (
        <div className="space-y-4">
          <DropZone
            accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onFiles={(files) => void loadSpreadsheet(files[0])}
            title="Drop an Excel (.xlsx / .xls) or CSV file"
            subtitle="Cross-convert Excel ↔ CSV or export as a clean landscape PDF table."
          />
          {sheetFile && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{sheetFile.name}</span>
                  {sheetNames.length > 1 && (
                    <select
                      value={activeSheet}
                      onChange={(e) => void loadSpreadsheet(sheetFile, e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      {sheetNames.map((s) => (
                        <option key={s} value={s}>
                          Sheet: {s}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void exportSpreadsheet('csv')}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Export CSV
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void exportSpreadsheet('xlsx')}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    Export XLSX
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void exportSpreadsheet('pdf')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export PDF Table
                  </button>
                </div>
              </div>

              <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {sheetRows.slice(0, 40).map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-50 font-semibold dark:bg-slate-950' : ''}>
                        {row.slice(0, 10).map((cell, cIdx) => (
                          <td key={cIdx} className="whitespace-nowrap px-3 py-1.5">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. Text / Markdown -> PDF */}
      {mode === 'markdown' && (
        <div className="space-y-4">
          <DropZone
            accept=".txt,.md,text/plain,text/markdown"
            compact
            onFiles={async (files) => {
              const f = files[0];
              setMdTitle(f.name.replace(/\.(md|txt)$/i, ''));
              setMdText(await f.text());
            }}
            title="Drop a .txt or .md file (or type below)"
            subtitle="Renders a live preview and generates a formatted PDF."
          />

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <input
                type="text"
                value={mdTitle}
                onChange={(e) => setMdTitle(e.target.value)}
                placeholder="Document title..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={12}
                value={mdText}
                onChange={(e) => setMdText(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={async () => {
                  const blob = await generateTextPdf(mdTitle || 'Document', mdText);
                  const filename = `${(mdTitle || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`;
                  await platform.fileSystem.saveBlob(blob, filename);
                  await recordRecentFile(filename, 'converters', 'Format Converters', blob.size);
                  setStatusMsg(`Generated ${filename}.`);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                Export as PDF
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs font-semibold text-slate-400">Preview</p>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{mdTitle}</h2>
              <div className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                {mdLines.map((line, i) => {
                  if (!line.trim()) return <div key={i} className="h-2" />;
                  if (line.startsWith('# '))
                    return (
                      <h3 key={i} className="pt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                        {line.slice(2)}
                      </h3>
                    );
                  if (line.startsWith('## '))
                    return (
                      <h4 key={i} className="pt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {line.slice(3)}
                      </h4>
                    );
                  if (line.startsWith('- ') || line.startsWith('* '))
                    return (
                      <p key={i} className="pl-3">
                        • {line.slice(2)}
                      </p>
                    );
                  return <p key={i}>{line}</p>;
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
