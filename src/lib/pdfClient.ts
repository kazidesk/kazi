import type { PdfWorkerProgress, PdfWorkerRequest, PdfWorkerResult } from '../workers/pdfWorker';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

export async function getPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerUrlMod = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrlMod.default;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

export interface PdfPageThumbnail {
  pageIndex: number;
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
}

export async function renderPdfThumbnails(
  buffer: ArrayBuffer,
  scale = 0.35,
  onProgress?: (percent: number) => void,
): Promise<PdfPageThumbnail[]> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: buffer.slice(0) });
  const pdf = await loadingTask.promise;
  const thumbnails: PdfPageThumbnail[] = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      thumbnails.push({
        pageIndex: i - 1,
        pageNumber: i,
        dataUrl: canvas.toDataURL('image/jpeg', 0.8),
        width: viewport.width,
        height: viewport.height,
      });
    }
    onProgress?.(Math.round((i / pdf.numPages) * 100));
  }

  await loadingTask.destroy();
  return thumbnails;
}

export async function renderPdfSinglePage(
  buffer: ArrayBuffer,
  pageIndex: number,
  targetWidth = 640,
): Promise<{ dataUrl: string; width: number; height: number; totalPages: number }> {
  const pdfjs = await getPdfJs();
  const loadingTask = pdfjs.getDocument({ data: buffer.slice(0) });
  const pdf = await loadingTask.promise;
  const safePageNum = Math.min(Math.max(1, pageIndex + 1), pdf.numPages);
  const page = await pdf.getPage(safePageNum);
  const baseVp = page.getViewport({ scale: 1 });
  const scale = targetWidth / baseVp.width;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    await loadingTask.destroy();
    throw new Error('Canvas 2D context unavailable.');
  }

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const dataUrl = canvas.toDataURL('image/png');
  const totalPages = pdf.numPages;
  await loadingTask.destroy();

  return {
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    totalPages,
  };
}

export async function compressPdfWithRasterOption(
  buffer: ArrayBuffer,
  level: 'low' | 'medium' | 'high',
  onProgress?: (percent: number, message: string) => void,
): Promise<ArrayBuffer> {
  if (level === 'low') {
    const res = await runPdfWorker(
      { id: crypto.randomUUID(), action: 'compress-stream', buffer: buffer.slice(0) },
      onProgress,
    );
    return res.outputs[0].buffer;
  }

  const pdfjs = await getPdfJs();
  const { PDFDocument } = await import('pdf-lib');

  const scale = level === 'medium' ? 1.5 : 1.1;
  const jpegQuality = level === 'medium' ? 0.72 : 0.5;

  const loadingTask = pdfjs.getDocument({ data: buffer.slice(0) });
  const pdf = await loadingTask.promise;
  const outDoc = await PDFDocument.create();

  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(
      Math.round(((i - 0.5) / pdf.numPages) * 90),
      `Compressing page ${i} of ${pdf.numPages}...`,
    );
    const page = await pdf.getPage(i);
    const origVp = page.getViewport({ scale: 1 });
    const renderVp = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(renderVp.width));
    canvas.height = Math.max(1, Math.floor(renderVp.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderVp, canvas }).promise;
      const jpegBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to encode compressed page.'))),
          'image/jpeg',
          jpegQuality,
        );
      });
      const imgBytes = await jpegBlob.arrayBuffer();
      const embedded = await outDoc.embedJpg(imgBytes);
      const outPage = outDoc.addPage([origVp.width, origVp.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origVp.width,
        height: origVp.height,
      });
    }
  }

  await loadingTask.destroy();
  onProgress?.(96, 'Finalizing compressed PDF...');
  const bytes = await outDoc.save({ useObjectStreams: true });
  return bytes.slice().buffer;
}

export interface DetectedPdfFormField {
  name: string;
  type: 'text' | 'checkbox' | 'dropdown' | 'radio' | 'unsupported';
  value: string | boolean;
  options?: string[];
}

export async function inspectPdfFormFields(buffer: ArrayBuffer): Promise<{
  pageCount: number;
  fields: DetectedPdfFormField[];
}> {
  const {
    PDFCheckBox,
    PDFDocument,
    PDFDropdown,
    PDFRadioGroup,
    PDFTextField,
  } = await import('pdf-lib');

  const doc = await PDFDocument.load(buffer.slice(0), { ignoreEncryption: true });
  const form = doc.getForm();
  const rawFields = form.getFields();

  const fields: DetectedPdfFormField[] = rawFields.map((field) => {
    const name = field.getName();
    if (field instanceof PDFTextField) {
      return { name, type: 'text', value: field.getText() ?? '' };
    }
    if (field instanceof PDFCheckBox) {
      return { name, type: 'checkbox', value: field.isChecked() };
    }
    if (field instanceof PDFDropdown) {
      return {
        name,
        type: 'dropdown',
        value: field.getSelected()[0] ?? '',
        options: field.getOptions(),
      };
    }
    if (field instanceof PDFRadioGroup) {
      return {
        name,
        type: 'radio',
        value: field.getSelected() ?? '',
        options: field.getOptions(),
      };
    }
    return { name, type: 'unsupported', value: '' };
  });

  return {
    pageCount: doc.getPageCount(),
    fields,
  };
}

export function runPdfWorker(
  request: PdfWorkerRequest,
  onProgress?: (percent: number, message: string) => void,
): Promise<PdfWorkerResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/pdfWorker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = (event: MessageEvent<PdfWorkerProgress | PdfWorkerResult>) => {
      const msg = event.data;
      if (msg.id !== request.id) return;
      if (msg.type === 'progress') {
        onProgress?.(msg.percent, msg.message);
      } else if (msg.type === 'result') {
        worker.terminate();
        if (msg.error) {
          reject(new Error(msg.error));
        } else {
          resolve(msg);
        }
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      reject(new Error(err.message || 'PDF background worker encountered an error.'));
    };

    worker.postMessage(request);
  });
}
