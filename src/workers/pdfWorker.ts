import {
  PDFCheckBox,
  PDFDocument,
  PDFDropdown,
  PDFRadioGroup,
  PDFTextField,
  StandardFonts,
  degrees,
  rgb,
} from 'pdf-lib';

export type PdfWorkerRequest =
  | {
      id: string;
      action: 'merge';
      files: Array<{ name: string; buffer: ArrayBuffer }>;
    }
  | {
      id: string;
      action: 'split';
      buffer: ArrayBuffer;
      mode: 'every' | 'ranges';
      ranges: string;
    }
  | {
      id: string;
      action: 'compress-stream';
      buffer: ArrayBuffer;
    }
  | {
      id: string;
      action: 'transform-pages';
      buffer: ArrayBuffer;
      pages: Array<{ originalIndex: number; rotation: number }>;
    }
  | {
      id: string;
      action: 'watermark';
      buffer: ArrayBuffer;
      watermarkType: 'text' | 'image';
      text?: string;
      fontSize?: number;
      colorHex?: string;
      opacity: number;
      rotation: number;
      position: 'center' | 'diagonal' | 'top-right' | 'bottom-right';
      imageBytes?: ArrayBuffer;
      imageMime?: string;
      imageScale?: number;
    }
  | {
      id: string;
      action: 'page-numbers';
      buffer: ArrayBuffer;
      format: 'number' | 'x-of-y' | 'page-x-of-y';
      position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right';
      startNumber: number;
      fontSize: number;
      margin: number;
    }
  | {
      id: string;
      action: 'sign';
      buffer: ArrayBuffer;
      pageIndex: number;
      signaturePng: ArrayBuffer;
      xRatio: number;
      yRatio: number;
      widthRatio: number;
      aspectRatio: number;
    }
  | {
      id: string;
      action: 'fill-form';
      buffer: ArrayBuffer;
      values: Record<string, string | boolean>;
      flatten: boolean;
    };

export interface PdfWorkerProgress {
  id: string;
  type: 'progress';
  percent: number;
  message: string;
}

export interface PdfWorkerResult {
  id: string;
  type: 'result';
  outputs: Array<{ name: string; buffer: ArrayBuffer }>;
  error?: string;
}

function hexToRgb(hex: string) {
  const cleaned = hex.replace('#', '');
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0');
  const num = parseInt(full, 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(r, g, b);
}

function parsePageRanges(rangesStr: string, totalPages: number): number[][] {
  const groups: number[][] = [];
  const parts = rangesStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((n) => parseInt(n.trim(), 10));
      if (!Number.isFinite(startRaw) || !Number.isFinite(endRaw)) {
        throw new Error(`Invalid page range "${part}". Use numbers like 1-3, 4-5.`);
      }
      const start = Math.max(1, Math.min(startRaw, totalPages));
      const end = Math.max(1, Math.min(endRaw, totalPages));
      if (start > end) {
        throw new Error(`Page range "${part}" has start greater than end.`);
      }
      const indices: number[] = [];
      for (let p = start; p <= end; p++) indices.push(p - 1);
      groups.push(indices);
    } else {
      const single = parseInt(part, 10);
      if (!Number.isFinite(single) || single < 1 || single > totalPages) {
        throw new Error(`Page number "${part}" is out of range (1–${totalPages}).`);
      }
      groups.push([single - 1]);
    }
  }
  if (groups.length === 0) {
    throw new Error('Please specify at least one valid page or range.');
  }
  return groups;
}

function postProgress(id: string, percent: number, message: string) {
  const msg: PdfWorkerProgress = { id, type: 'progress', percent, message };
  self.postMessage(msg);
}

self.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const req = event.data;
  try {
    if (req.action === 'merge') {
      const merged = await PDFDocument.create();
      for (let i = 0; i < req.files.length; i++) {
        postProgress(
          req.id,
          Math.round(((i + 0.3) / req.files.length) * 90),
          `Merging ${req.files[i].name}...`,
        );
        const src = await PDFDocument.load(req.files[i].buffer, { ignoreEncryption: true });
        const copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach((p) => merged.addPage(p));
      }
      postProgress(req.id, 95, 'Finalizing merged PDF...');
      const bytes = await merged.save({ useObjectStreams: true });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'merged.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'split') {
      const src = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      const total = src.getPageCount();
      const groups: number[][] =
        req.mode === 'every'
          ? Array.from({ length: total }, (_, idx) => [idx])
          : parsePageRanges(req.ranges, total);

      const outputs: Array<{ name: string; buffer: ArrayBuffer }> = [];
      const transferables: ArrayBuffer[] = [];

      for (let i = 0; i < groups.length; i++) {
        postProgress(req.id, Math.round(((i + 1) / groups.length) * 90), `Creating part ${i + 1} of ${groups.length}...`);
        const doc = await PDFDocument.create();
        const copied = await doc.copyPages(src, groups[i]);
        copied.forEach((p) => doc.addPage(p));
        const bytes = await doc.save({ useObjectStreams: true });
        const buf = bytes.slice().buffer;
        outputs.push({ name: `part-${i + 1}.pdf`, buffer: buf });
        transferables.push(buf);
      }

      self.postMessage(
        { id: req.id, type: 'result', outputs } satisfies PdfWorkerResult,
        transferables as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'compress-stream') {
      postProgress(req.id, 30, 'Optimizing PDF object streams...');
      const src = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      src.setTitle(src.getTitle() || '');
      const bytes = await src.save({ useObjectStreams: true, addDefaultPage: false });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'compressed.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'transform-pages') {
      postProgress(req.id, 25, 'Rebuilding page sequence...');
      const src = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      const out = await PDFDocument.create();
      const indices = req.pages.map((p) => p.originalIndex);
      const copied = await out.copyPages(src, indices);
      copied.forEach((page, i) => {
        const extraRot = req.pages[i].rotation;
        const currentRot = page.getRotation().angle;
        page.setRotation(degrees((currentRot + extraRot) % 360));
        out.addPage(page);
      });
      postProgress(req.id, 90, 'Saving updated PDF...');
      const bytes = await out.save({ useObjectStreams: true });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'edited.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'watermark') {
      const doc = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      const pages = doc.getPages();
      const font = await doc.embedFont(StandardFonts.HelveticaBold);

      let embeddedImg: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
      if (req.watermarkType === 'image' && req.imageBytes) {
        if (req.imageMime === 'image/png') {
          embeddedImg = await doc.embedPng(req.imageBytes);
        } else {
          embeddedImg = await doc.embedJpg(req.imageBytes);
        }
      }

      pages.forEach((page, idx) => {
        postProgress(req.id, Math.round(((idx + 1) / pages.length) * 90), `Applying watermark to page ${idx + 1}...`);
        const { width, height } = page.getSize();

        if (req.watermarkType === 'text' && req.text) {
          const fontSize = req.fontSize ?? 40;
          const textWidth = font.widthOfTextAtSize(req.text, fontSize);
          let x = (width - textWidth) / 2;
          let y = height / 2;
          let angle = req.rotation;

          if (req.position === 'diagonal') {
            angle = req.rotation || 45;
            x = width / 2 - textWidth * 0.35;
            y = height / 2 - textWidth * 0.25;
          } else if (req.position === 'top-right') {
            x = Math.max(24, width - textWidth - 32);
            y = height - 48;
            angle = 0;
          } else if (req.position === 'bottom-right') {
            x = Math.max(24, width - textWidth - 32);
            y = 32;
            angle = 0;
          }

          page.drawText(req.text, {
            x,
            y,
            size: fontSize,
            font,
            color: hexToRgb(req.colorHex || '#1E293B'),
            opacity: req.opacity,
            rotate: degrees(angle),
          });
        } else if (embeddedImg) {
          const scale = req.imageScale ?? 0.3;
          const drawW = Math.min(width * 0.8, embeddedImg.width * scale);
          const drawH = (embeddedImg.height / embeddedImg.width) * drawW;
          let x = (width - drawW) / 2;
          let y = (height - drawH) / 2;

          if (req.position === 'top-right') {
            x = width - drawW - 24;
            y = height - drawH - 24;
          } else if (req.position === 'bottom-right') {
            x = width - drawW - 24;
            y = 24;
          }

          page.drawImage(embeddedImg, {
            x,
            y,
            width: drawW,
            height: drawH,
            opacity: req.opacity,
            rotate: degrees(req.rotation),
          });
        }
      });

      const bytes = await doc.save({ useObjectStreams: true });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'watermarked.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'page-numbers') {
      const doc = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      const pages = doc.getPages();
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const total = pages.length;

      pages.forEach((page, idx) => {
        postProgress(req.id, Math.round(((idx + 1) / total) * 90), `Numbering page ${idx + 1}...`);
        const num = req.startNumber + idx;
        const label =
          req.format === 'number'
            ? `${num}`
            : req.format === 'x-of-y'
              ? `${num} / ${total + req.startNumber - 1}`
              : `Page ${num} of ${total + req.startNumber - 1}`;

        const { width, height } = page.getSize();
        const textWidth = font.widthOfTextAtSize(label, req.fontSize);
        let x = (width - textWidth) / 2;
        let y = req.margin;

        if (req.position === 'bottom-right') {
          x = width - textWidth - req.margin;
        } else if (req.position === 'bottom-left') {
          x = req.margin;
        } else if (req.position === 'top-center') {
          y = height - req.margin - req.fontSize;
        } else if (req.position === 'top-right') {
          x = width - textWidth - req.margin;
          y = height - req.margin - req.fontSize;
        }

        page.drawText(label, {
          x,
          y,
          size: req.fontSize,
          font,
          color: rgb(0.15, 0.2, 0.28),
        });
      });

      const bytes = await doc.save({ useObjectStreams: true });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'numbered.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'sign') {
      postProgress(req.id, 40, 'Embedding signature...');
      const doc = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      const pages = doc.getPages();
      const page = pages[req.pageIndex];
      if (!page) throw new Error('Selected page index does not exist.');

      const sigImage = await doc.embedPng(req.signaturePng);
      const { width, height } = page.getSize();
      const drawW = width * req.widthRatio;
      const drawH = drawW / Math.max(0.2, req.aspectRatio);
      const x = req.xRatio * width;
      // Convert top-down UI ratio to PDF bottom-up y coordinate
      const y = height - req.yRatio * height - drawH;

      page.drawImage(sigImage, {
        x: Math.max(0, Math.min(x, width - drawW)),
        y: Math.max(0, Math.min(y, height - drawH)),
        width: drawW,
        height: drawH,
      });

      const bytes = await doc.save({ useObjectStreams: true });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'signed.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }

    if (req.action === 'fill-form') {
      postProgress(req.id, 40, 'Writing PDF form fields...');
      const doc = await PDFDocument.load(req.buffer, { ignoreEncryption: true });
      const form = doc.getForm();
      const fields = form.getFields();

      for (const field of fields) {
        const name = field.getName();
        if (!(name in req.values)) continue;
        const val = req.values[name];

        if (field instanceof PDFTextField && typeof val === 'string') {
          field.setText(val);
        } else if (field instanceof PDFCheckBox && typeof val === 'boolean') {
          if (val) field.check();
          else field.uncheck();
        } else if (field instanceof PDFDropdown && typeof val === 'string') {
          if (val) field.select(val);
        } else if (field instanceof PDFRadioGroup && typeof val === 'string') {
          if (val) field.select(val);
        }
      }

      if (req.flatten) {
        form.flatten();
      }

      const bytes = await doc.save({ useObjectStreams: true });
      const outBuf = bytes.slice().buffer;
      self.postMessage(
        { id: req.id, type: 'result', outputs: [{ name: 'filled-form.pdf', buffer: outBuf }] } satisfies PdfWorkerResult,
        [outBuf] as unknown as WindowPostMessageOptions,
      );
      return;
    }
  } catch (err) {
    const result: PdfWorkerResult = {
      id: req.id,
      type: 'result',
      outputs: [],
      error: err instanceof Error ? err.message : 'PDF processing failed.',
    };
    self.postMessage(result);
  }
};
