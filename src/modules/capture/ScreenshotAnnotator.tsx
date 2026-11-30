import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  Download,
  EyeOff,
  Highlighter,
  Square,
  Type,
  Undo2,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

type AnnotateTool = 'arrow' | 'box' | 'highlight' | 'blur' | 'text';

interface AnnotationShape {
  tool: AnnotateTool;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  text?: string;
}

export const ScreenshotAnnotator: React.FC = () => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [tool, setTool] = useState<AnnotateTool>('arrow');
  const [color, setColor] = useState('#DC2626');
  const [textInput, setTextInput] = useState('Note');
  const [shapes, setShapes] = useState<AnnotationShape[]>([]);
  const [draft, setDraft] = useState<AnnotationShape | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgImgRef = useRef<HTMLImageElement | null>(null);

  const redraw = (currentShapes: AnnotationShape[], previewDraft: AnnotationShape | null) => {
    const canvas = canvasRef.current;
    const img = bgImgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const all = previewDraft ? [...currentShapes, previewDraft] : currentShapes;
    for (const s of all) {
      ctx.save();
      if (s.tool === 'box') {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 4;
        ctx.strokeRect(s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1);
      } else if (s.tool === 'highlight') {
        ctx.fillStyle = `${s.color}55`;
        ctx.fillRect(s.x1, s.y1, s.x2 - s.x1, s.y2 - s.y1);
      } else if (s.tool === 'blur') {
        const rx = Math.min(s.x1, s.x2);
        const ry = Math.min(s.y1, s.y2);
        const rw = Math.max(4, Math.abs(s.x2 - s.x1));
        const rh = Math.max(4, Math.abs(s.y2 - s.y1));
        ctx.beginPath();
        ctx.rect(rx, ry, rw, rh);
        ctx.clip();
        ctx.filter = 'blur(12px)';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        ctx.filter = 'none';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
        ctx.fillRect(rx, ry, rw, rh);
      } else if (s.tool === 'arrow') {
        ctx.strokeStyle = s.color;
        ctx.fillStyle = s.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        ctx.stroke();

        const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
        const head = 16;
        ctx.beginPath();
        ctx.moveTo(s.x2, s.y2);
        ctx.lineTo(s.x2 - head * Math.cos(angle - Math.PI / 6), s.y2 - head * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(s.x2 - head * Math.cos(angle + Math.PI / 6), s.y2 - head * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
      } else if (s.tool === 'text' && s.text) {
        ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = s.color;
        ctx.fillText(s.text, s.x1, s.y1);
      }
      ctx.restore();
    }
  };

  useEffect(() => {
    if (!imageUrl) return;
    const img = new Image();
    img.src = imageUrl;
    img.onload = () => {
      bgImgRef.current = img;
      if (canvasRef.current) {
        canvasRef.current.width = img.naturalWidth || 1280;
        canvasRef.current.height = img.naturalHeight || 720;
        redraw(shapes, null);
      }
    };
  }, [imageUrl]);

  useEffect(() => {
    redraw(shapes, draft);
  }, [shapes, draft]);

  const captureScreenFrame = async () => {
    setError(null);
    try {
      const stream = await platform.capture.getDisplayStream(false);
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      await video.play();
      await new Promise((r) => setTimeout(r, 150));

      const c = document.createElement('canvas');
      c.width = video.videoWidth || 1280;
      c.height = video.videoHeight || 720;
      c.getContext('2d')?.drawImage(video, 0, 0);
      stream.getTracks().forEach((t) => t.stop());

      setShapes([]);
      setImageUrl(c.toDataURL('image/png'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Screen capture cancelled or unsupported.');
    }
  };

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCanvasCoords(e);
    if (tool === 'text') {
      if (!textInput.trim()) return;
      setShapes((prev) => [
        ...prev,
        { tool: 'text', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, color, text: textInput.trim() },
      ]);
      return;
    }
    setDraft({ tool, x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, color });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draft) return;
    const pt = getCanvasCoords(e);
    setDraft({ ...draft, x2: pt.x, y2: pt.y });
  };

  const handlePointerUp = () => {
    if (!draft) return;
    setShapes((prev) => [...prev, draft]);
    setDraft(null);
  };

  const exportPng = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed.'))), 'image/png'),
    );
    const filename = `annotated-screenshot-${new Date().toISOString().slice(0, 10)}.png`;
    await platform.fileSystem.saveBlob(blob, filename);
    await recordRecentFile(filename, 'screenshot-annotator', 'Screenshot Annotator', blob.size);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Screenshot Annotator
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Capture your screen or drop an image, annotate with arrows, boxes, text, highlights &amp; blur, then export PNG.
          </p>
        </div>

        <button
          type="button"
          onClick={captureScreenFrame}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
        >
          <Camera className="h-4 w-4" />
          Capture Screen
        </button>
      </div>

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      {!imageUrl && (
        <DropZone
          accept="image/*"
          onFiles={(files) => {
            setShapes([]);
            setImageUrl(URL.createObjectURL(files[0]));
          }}
          title="Drop a screenshot or image here"
          subtitle="Or click Capture Screen above to grab a window or display."
        />
      )}

      {imageUrl && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'arrow' as const, label: 'Arrow', icon: ArrowUpRight },
                { id: 'box' as const, label: 'Box', icon: Square },
                { id: 'highlight' as const, label: 'Highlight', icon: Highlighter },
                { id: 'blur' as const, label: 'Blur', icon: EyeOff },
                { id: 'text' as const, label: 'Text', icon: Type },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTool(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                      tool === item.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'border border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}

              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                aria-label="Annotation color"
                className="ml-2 h-8 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-700"
              />

              {tool === 'text' && (
                <input
                  type="text"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Label text..."
                  className="ml-2 rounded-lg border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={shapes.length === 0}
                onClick={() => setShapes((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium disabled:opacity-40 dark:border-slate-700"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={exportPng}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download PNG
              </button>
            </div>
          </div>

          <div className="overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-4 dark:border-slate-800 dark:bg-slate-950">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="mx-auto max-h-[580px] w-auto cursor-crosshair touch-none rounded shadow-sm"
            />
          </div>
        </div>
      )}
    </div>
  );
};
