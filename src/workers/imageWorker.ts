export interface ImageJobRequest {
  id: string;
  name: string;
  buffer: ArrayBuffer;
  mimeType: string;
  maxWidth: number;
  maxHeight: number;
  fitMode: 'contain' | 'cover';
  outputFormat: 'image/jpeg' | 'image/png' | 'image/webp';
  quality: number; // 0.1 to 1.0
}

export interface ImageJobResponse {
  id: string;
  name: string;
  outputName: string;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  blobBuffer: ArrayBuffer;
  outputFormat: string;
  error?: string;
}

function getExtensionForMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function replaceExtension(filename: string, ext: string): string {
  const idx = filename.lastIndexOf('.');
  const base = idx > 0 ? filename.slice(0, idx) : filename;
  return `${base}.${ext}`;
}

self.onmessage = async (event: MessageEvent<ImageJobRequest>) => {
  const req = event.data;
  try {
    if (typeof OffscreenCanvas === 'undefined') {
      throw new Error('OFFSCREEN_UNSUPPORTED');
    }
    const inputBlob = new Blob([req.buffer], { type: req.mimeType });
    const bitmap = await createImageBitmap(inputBlob);

    let targetWidth = bitmap.width;
    let targetHeight = bitmap.height;

    if (req.fitMode === 'cover') {
      targetWidth = req.maxWidth;
      targetHeight = req.maxHeight;
    } else {
      const ratio = Math.min(
        req.maxWidth / bitmap.width,
        req.maxHeight / bitmap.height,
        1,
      );
      targetWidth = Math.max(1, Math.round(bitmap.width * ratio));
      targetHeight = Math.max(1, Math.round(bitmap.height * ratio));
    }

    const canvas = new OffscreenCanvas(targetWidth, targetHeight);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('Could not initialize image canvas context.');
    }

    if (req.outputFormat === 'image/jpeg') {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }

    if (req.fitMode === 'cover') {
      const scale = Math.max(targetWidth / bitmap.width, targetHeight / bitmap.height);
      const drawW = bitmap.width * scale;
      const drawH = bitmap.height * scale;
      const offsetX = (targetWidth - drawW) / 2;
      const offsetY = (targetHeight - drawH) / 2;
      ctx.drawImage(bitmap, offsetX, offsetY, drawW, drawH);
    } else {
      ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    }

    bitmap.close();

    const outBlob = await canvas.convertToBlob({
      type: req.outputFormat,
      quality: req.outputFormat === 'image/png' ? undefined : req.quality,
    });
    const outBuffer = await outBlob.arrayBuffer();

    const response: ImageJobResponse = {
      id: req.id,
      name: req.name,
      outputName: replaceExtension(req.name, getExtensionForMime(req.outputFormat)),
      originalSize: req.buffer.byteLength,
      compressedSize: outBuffer.byteLength,
      width: targetWidth,
      height: targetHeight,
      blobBuffer: outBuffer,
      outputFormat: req.outputFormat,
    };

    self.postMessage(response, [outBuffer] as unknown as WindowPostMessageOptions);
  } catch (err) {
    const response: ImageJobResponse = {
      id: req.id,
      name: req.name,
      outputName: req.name,
      originalSize: req.buffer.byteLength,
      compressedSize: 0,
      width: 0,
      height: 0,
      blobBuffer: new ArrayBuffer(0),
      outputFormat: req.outputFormat,
      error: err instanceof Error ? err.message : 'Failed to compress image.',
    };
    self.postMessage(response);
  }
};
