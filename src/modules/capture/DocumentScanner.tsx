import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  RotateCcw,
  RotateCw,
  Smartphone,
  SwitchCamera,
  Trash2,
  VideoOff,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

type EnhanceMode = 'original' | 'grayscale' | 'contrast' | 'bw';
type CameraFacing = 'environment' | 'user';

interface Point {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
}

interface ScannedPage {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
}

const DEFAULT_CORNERS: [Point, Point, Point, Point] = [
  { x: 0.08, y: 0.08 },
  { x: 0.92, y: 0.08 },
  { x: 0.92, y: 0.92 },
  { x: 0.08, y: 0.92 },
];

/**
 * Simple bilinear quadrilateral warp from 4 normalized source corners
 * onto a rectangular output canvas, followed by document enhancement filters.
 */
function warpAndEnhance(
  img: HTMLImageElement,
  corners: [Point, Point, Point, Point], // TL, TR, BR, BL
  enhance: EnhanceMode,
): { dataUrl: string; width: number; height: number } {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;

  const tl = { x: corners[0].x * sw, y: corners[0].y * sh };
  const tr = { x: corners[1].x * sw, y: corners[1].y * sh };
  const br = { x: corners[2].x * sw, y: corners[2].y * sh };
  const bl = { x: corners[3].x * sw, y: corners[3].y * sh };

  const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);

  const maxDim = 1400;
  let outW = Math.max(100, Math.round(Math.max(topW, botW)));
  let outH = Math.max(100, Math.round(Math.max(leftH, rightH)));
  if (outW > maxDim || outH > maxDim) {
    const scale = maxDim / Math.max(outW, outH);
    outW = Math.round(outW * scale);
    outH = Math.round(outH * scale);
  }

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = sw;
  srcCanvas.height = sh;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) throw new Error('Canvas unavailable.');
  sctx.drawImage(img, 0, 0);
  const srcData = sctx.getImageData(0, 0, sw, sh).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const octx = outCanvas.getContext('2d');
  if (!octx) throw new Error('Canvas unavailable.');
  const outImg = octx.createImageData(outW, outH);
  const out = outImg.data;

  for (let y = 0; y < outH; y++) {
    const v = y / (outH - 1);
    for (let x = 0; x < outW; x++) {
      const u = x / (outW - 1);
      const sx =
        (1 - u) * (1 - v) * tl.x +
        u * (1 - v) * tr.x +
        u * v * br.x +
        (1 - u) * v * bl.x;
      const sy =
        (1 - u) * (1 - v) * tl.y +
        u * (1 - v) * tr.y +
        u * v * br.y +
        (1 - u) * v * bl.y;

      const ix = Math.min(sw - 1, Math.max(0, Math.round(sx)));
      const iy = Math.min(sh - 1, Math.max(0, Math.round(sy)));
      const sIdx = (iy * sw + ix) * 4;
      const dIdx = (y * outW + x) * 4;

      let r = srcData[sIdx];
      let g = srcData[sIdx + 1];
      let b = srcData[sIdx + 2];

      if (enhance !== 'original') {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (enhance === 'grayscale') {
          r = g = b = lum;
        } else if (enhance === 'contrast') {
          const c = Math.min(255, Math.max(0, (lum - 128) * 1.45 + 135));
          r = g = b = c;
        } else if (enhance === 'bw') {
          const bw = lum > 138 ? 255 : 18;
          r = g = b = bw;
        }
      }

      out[dIdx] = r;
      out[dIdx + 1] = g;
      out[dIdx + 2] = b;
      out[dIdx + 3] = 255;
    }
  }

  octx.putImageData(outImg, 0, 0);
  return {
    dataUrl: outCanvas.toDataURL('image/jpeg', 0.88),
    width: outW,
    height: outH,
  };
}

export const DocumentScanner: React.FC = () => {
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [corners, setCorners] = useState<[Point, Point, Point, Point]>(DEFAULT_CORNERS);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);
  const [enhance, setEnhance] = useState<EnhanceMode>('contrast');
  const [pages, setPages] = useState<ScannedPage[]>([]);

  // Camera state (defaults to 'environment' = back camera on phones & tablets)
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<CameraFacing>('environment');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cropBoxRef = useRef<HTMLDivElement | null>(null);
  const nativeCamRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const revokeCurrentObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      revokeCurrentObjectUrl();
    };
  }, [stopCamera]);

  const refreshVideoDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
    } catch {
      // Ignore enumeration errors on restricted browsers
    }
  }, []);

  const startCamera = useCallback(
    async (facingOverride?: CameraFacing, deviceIdOverride?: string) => {
      setError(null);
      stopCamera();
      const targetFacing = facingOverride ?? cameraFacing;
      const targetDevice = deviceIdOverride ?? (facingOverride ? undefined : selectedDeviceId || undefined);

      try {
        const stream = await platform.capture.getCameraStream(targetFacing, targetDevice);
        streamRef.current = stream;
        setCameraActive(true);
        const activeTrack = stream.getVideoTracks()[0];
        const trackDeviceId = activeTrack?.getSettings()?.deviceId;
        if (trackDeviceId) {
          setSelectedDeviceId(trackDeviceId);
        }
        await refreshVideoDevices();
        setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play();
          }
        }, 50);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to access camera. You can also use Take Photo or Upload below.',
        );
      }
    },
    [cameraFacing, selectedDeviceId, stopCamera, refreshVideoDevices],
  );

  const toggleFacingMode = () => {
    const nextFacing: CameraFacing = cameraFacing === 'environment' ? 'user' : 'environment';
    setCameraFacing(nextFacing);
    setSelectedDeviceId('');
    if (cameraActive) {
      void startCamera(nextFacing, undefined);
    }
  };

  const snapFromCamera = () => {
    if (!videoRef.current) return;
    const v = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 1280;
    canvas.height = v.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    ctx?.drawImage(v, 0, 0);
    revokeCurrentObjectUrl();
    setSourceUrl(canvas.toDataURL('image/jpeg', 0.92));
    setCorners(DEFAULT_CORNERS);
    stopCamera();
  };

  const handleUpload = (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    revokeCurrentObjectUrl();
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;
    setSourceUrl(url);
    setCorners(DEFAULT_CORNERS);
  };

  const rotateSource90 = async () => {
    if (!sourceUrl) return;
    const img = new Image();
    img.src = sourceUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Failed to load image for rotation.'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalHeight;
    canvas.height = img.naturalWidth;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    revokeCurrentObjectUrl();
    setSourceUrl(canvas.toDataURL('image/jpeg', 0.92));
    setCorners(DEFAULT_CORNERS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingCorner === null || !cropBoxRef.current) return;
    const rect = cropBoxRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(0.99, Math.max(0.01, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(0.99, Math.max(0.01, (e.clientY - rect.top) / rect.height));
    setCorners((prev) => {
      const next = [...prev] as [Point, Point, Point, Point];
      next[draggingCorner] = { x: nx, y: ny };
      return next;
    });
  };

  const addScannedPage = async () => {
    if (!sourceUrl) return;
    setProcessing(true);
    setError(null);
    try {
      const img = new Image();
      img.src = sourceUrl;
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error('Failed to load image.'));
      });
      const warped = warpAndEnhance(img, corners, enhance);
      setPages((prev) => [...prev, { id: crypto.randomUUID(), ...warped }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process page.');
    } finally {
      setProcessing(false);
    }
  };

  const movePage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const exportPdf = async () => {
    if (pages.length === 0) return;
    const { PDFDocument } = await import('pdf-lib');
    const doc = await PDFDocument.create();
    for (const p of pages) {
      const res = await fetch(p.dataUrl);
      const bytes = await res.arrayBuffer();
      const jpg = await doc.embedJpg(bytes);
      const page = doc.addPage([p.width, p.height]);
      page.drawImage(jpg, { x: 0, y: 0, width: p.width, height: p.height });
    }
    const pdfBytes = await doc.save({ useObjectStreams: true });
    const blob = new Blob([pdfBytes.slice()], { type: 'application/pdf' });
    const filename = `scanned-document-${new Date().toISOString().slice(0, 10)}.pdf`;
    await platform.fileSystem.saveBlob(blob, filename);
    await recordRecentFile(filename, 'document-scanner', 'Document Scanner', blob.size);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header & Responsive Camera Controls */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-slate-100">
            Document Scanner
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Capture with your phone back camera or webcam, drag corners to straighten, auto-enhance, and export to PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleFacingMode}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            title="Switch between back camera and front camera"
          >
            <SwitchCamera className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>{cameraFacing === 'environment' ? 'Back Camera' : 'Front Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => (cameraActive ? stopCamera() : void startCamera())}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
          >
            {cameraActive ? <VideoOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            <span>{cameraActive ? 'Stop Camera' : 'Start Camera'}</span>
          </button>

          <button
            type="button"
            onClick={() => nativeCamRef.current?.click()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Smartphone className="h-4 w-4" />
            <span>Native Camera</span>
          </button>
          <input
            ref={nativeCamRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleUpload(Array.from(e.target.files));
                e.target.value = '';
              }
            }}
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Live Camera Viewfinder */}
      {cameraActive && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Active Lens: {cameraFacing === 'environment' ? 'Back / Rear Camera' : 'Front Camera'}
            </span>
            {videoDevices.length > 1 && (
              <select
                aria-label="Select camera lens"
                value={selectedDeviceId}
                onChange={(e) => {
                  const devId = e.target.value;
                  setSelectedDeviceId(devId);
                  void startCamera(cameraFacing, devId);
                }}
                className="max-w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              >
                {videoDevices.map((d, idx) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${idx + 1}`}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex justify-center overflow-hidden rounded-lg bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="max-h-[60vh] w-full object-contain"
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={toggleFacingMode}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <SwitchCamera className="h-4 w-4" />
              Flip Camera
            </button>
            <button
              type="button"
              onClick={snapFromCamera}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Camera className="h-4 w-4" />
              Capture Photo
            </button>
          </div>
        </div>
      )}

      {/* Upload DropZone */}
      {!sourceUrl && !cameraActive && (
        <DropZone
          accept="image/*"
          onFiles={handleUpload}
          title="Drop a document photo here or tap to upload"
          subtitle="Use Start Camera (defaults to Back Camera on phones & tablets) or Native Camera above."
        />
      )}

      {/* Interactive Corner Crop & Enhancement Editor */}
      {sourceUrl && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Drag the 4 corner handles to align document edges
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void rotateSource90()}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rotate 90°
                </button>
                <button
                  type="button"
                  onClick={() => setCorners(DEFAULT_CORNERS)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Corners
                </button>
                <button
                  type="button"
                  onClick={() => {
                    revokeCurrentObjectUrl();
                    setSourceUrl(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:text-white"
                >
                  New Photo
                </button>
              </div>
            </div>

            <div className="flex justify-center overflow-hidden rounded-lg bg-slate-950 p-2">
              <div
                ref={cropBoxRef}
                onPointerMove={handlePointerMove}
                onPointerUp={() => setDraggingCorner(null)}
                onPointerCancel={() => setDraggingCorner(null)}
                className="relative inline-block max-w-full select-none touch-none"
              >
                <img
                  src={sourceUrl}
                  alt="Source scan"
                  className="block max-h-[60vh] max-w-full w-auto h-auto object-contain"
                />
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  <polygon
                    points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                    fill="rgba(37, 99, 235, 0.14)"
                    stroke="#2563EB"
                    strokeWidth="0.7"
                  />
                </svg>
                {corners.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingCorner(idx);
                    }}
                    style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                    aria-label={`Corner ${idx + 1}`}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 cursor-grab items-center justify-center touch-none active:cursor-grabbing"
                  >
                    <span className="h-5 w-5 rounded-full border-2 border-white bg-blue-600 shadow-md" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Enhancement Mode
            </h2>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'original' as const, label: 'Original' },
                { id: 'grayscale' as const, label: 'Grayscale' },
                { id: 'contrast' as const, label: 'High Contrast' },
                { id: 'bw' as const, label: 'B&W Document' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setEnhance(m.id)}
                  className={`min-h-[42px] rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                    enhance === m.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={processing}
              onClick={() => void addScannedPage()}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              {processing ? 'Processing Page...' : 'Scan & Add Page'}
            </button>

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Tip: Add multiple pages before exporting to combine them into a single multi-page PDF.
            </p>
          </div>
        </div>
      )}

      {/* Scanned Multi-Page Output Queue */}
      {pages.length > 0 && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Scanned Pages ({pages.length})
            </h2>
            <button
              type="button"
              onClick={() => void exportPdf()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              <Download className="h-4 w-4" />
              Export Combined PDF
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {pages.map((p, idx) => (
              <div
                key={p.id}
                className="rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
              >
                <img
                  src={p.dataUrl}
                  alt={`Scanned page ${idx + 1}`}
                  className="aspect-[3/4] w-full rounded bg-slate-50 object-contain dark:bg-slate-950"
                />
                <div className="mt-2 flex items-center justify-between gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">Page {idx + 1}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePage(idx, -1)}
                      aria-label={`Move page ${idx + 1} left`}
                      className="rounded p-1.5 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === pages.length - 1}
                      onClick={() => movePage(idx, 1)}
                      aria-label={`Move page ${idx + 1} right`}
                      className="rounded p-1.5 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPages((prev) => prev.filter((item) => item.id !== p.id))}
                      className="rounded p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
                      aria-label={`Remove page ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
