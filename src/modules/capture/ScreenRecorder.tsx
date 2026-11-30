import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Play,
  Square,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatTimeClock } from '../../lib/formatters';
import { platform } from '../../platform';
import { recordRecentFile } from '../../store/db';

export const ScreenRecorder: React.FC = () => {
  const [includeMic, setIncludeMic] = useState(true);
  const [autoZoomEnabled, setAutoZoomEnabled] = useState(true);
  const [zoomStrength, setZoomStrength] = useState(1.8);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live zoom camera state
  const [targetZoom, setTargetZoom] = useState(1);
  const zoomTargetRef = useRef({ zoom: 1, x: 0.5, y: 0.5, lastTriggerAt: 0 });
  const currentCamRef = useRef({ zoom: 1, x: 0.5, y: 0.5 });

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const rafRef = useRef<number | null>(null);
  const streamsRef = useRef<MediaStream[]>([]);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    if (!recording || paused) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording, paused]);

  const stopAllStreams = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamsRef.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streamsRef.current = [];
  };

  useEffect(() => {
    return () => {
      stopAllStreams();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const triggerZoomAt = (nx: number, ny: number, zoomLevel: number) => {
    zoomTargetRef.current = {
      zoom: zoomLevel,
      x: Math.min(0.95, Math.max(0.05, nx)),
      y: Math.min(0.95, Math.max(0.05, ny)),
      lastTriggerAt: Date.now(),
    };
    setTargetZoom(zoomLevel);
  };

  const startRecording = async () => {
    setError(null);
    if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    setRecordedBlob(null);
    setRecordedUrl(null);
    setElapsedSec(0);
    chunksRef.current = [];

    try {
      const displayStream = await platform.capture.getDisplayStream(true);
      streamsRef.current.push(displayStream);

      let micStream: MediaStream | null = null;
      if (includeMic) {
        try {
          micStream = await platform.capture.getMicrophoneStream();
          streamsRef.current.push(micStream);
        } catch {
          // Continue cleanly without mic if user denied mic
        }
      }

      const video = document.createElement('video');
      video.srcObject = displayStream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      sourceVideoRef.current = video;

      const trackSettings = displayStream.getVideoTracks()[0]?.getSettings();
      const vw = trackSettings?.width || video.videoWidth || 1280;
      const vh = trackSettings?.height || video.videoHeight || 720;

      const canvas = previewCanvasRef.current ?? document.createElement('canvas');
      canvas.width = vw;
      canvas.height = vh;
      const ctx = canvas.getContext('2d');

      const drawLoop = () => {
        if (ctx && sourceVideoRef.current) {
          // Auto zoom-out after 3.5s idle if auto-zoom is enabled
          if (
            autoZoomEnabled &&
            zoomTargetRef.current.zoom > 1 &&
            Date.now() - zoomTargetRef.current.lastTriggerAt > 3500
          ) {
            zoomTargetRef.current.zoom = 1;
            setTargetZoom(1);
          }

          const tgt = zoomTargetRef.current;
          const cur = currentCamRef.current;
          // Smooth spring easing
          cur.zoom += (tgt.zoom - cur.zoom) * 0.12;
          cur.x += (tgt.x - cur.x) * 0.12;
          cur.y += (tgt.y - cur.y) * 0.12;

          const cropW = vw / cur.zoom;
          const cropH = vh / cur.zoom;
          const cropX = Math.min(vw - cropW, Math.max(0, cur.x * vw - cropW / 2));
          const cropY = Math.min(vh - cropH, Math.max(0, cur.y * vh - cropH / 2));

          ctx.drawImage(sourceVideoRef.current, cropX, cropY, cropW, cropH, 0, 0, vw, vh);
        }
        rafRef.current = requestAnimationFrame(drawLoop);
      };
      rafRef.current = requestAnimationFrame(drawLoop);

      const canvasStream = canvas.captureStream(30);
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

      // Mix display audio + mic audio if available
      const audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      let hasAudio = false;
      if (displayStream.getAudioTracks().length > 0) {
        audioCtx.createMediaStreamSource(displayStream).connect(dest);
        hasAudio = true;
      }
      if (micStream && micStream.getAudioTracks().length > 0) {
        audioCtx.createMediaStreamSource(micStream).connect(dest);
        hasAudio = true;
      }
      if (hasAudio) {
        tracks.push(...dest.stream.getAudioTracks());
      }

      const finalStream = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';

      const recorder = new MediaRecorder(finalStream, { mimeType });
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        setRecordedBlob(blob);
        setRecordedUrl(URL.createObjectURL(blob));
        setRecording(false);
        setPaused(false);
        stopAllStreams();
      };

      displayStream.getVideoTracks()[0].onended = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };

      recorder.start(500);
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch (err) {
      stopAllStreams();
      setError(err instanceof Error ? err.message : 'Screen recording could not be started.');
    }
  };

  const togglePause = () => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setPaused(true);
    } else if (rec.state === 'paused') {
      rec.resume();
      setPaused(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const downloadVideo = async () => {
    if (!recordedBlob) return;
    const filename = `kazi-screen-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
    await platform.fileSystem.saveBlob(recordedBlob, filename);
    await recordRecentFile(filename, 'screen-recorder', 'Screen Recorder', recordedBlob.size);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Screen Recorder (Smart Cursor Zoom)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Record your screen with optional mic audio, pause/resume, automatic smooth cursor zoom, and WebM export.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Monitor className="h-3.5 w-3.5" />
          <span>System-wide global zoom hotkeys: Full support in desktop version</span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <button
            type="button"
            disabled={recording}
            onClick={() => setIncludeMic((m) => !m)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium ${
              includeMic
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            {includeMic ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
            Mic {includeMic ? 'On' : 'Off'}
          </button>

          <label className="inline-flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoZoomEnabled}
              onChange={(e) => setAutoZoomEnabled(e.target.checked)}
            />
            Auto zoom-out after focus
          </label>

          <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-400">
            Zoom ({zoomStrength.toFixed(1)}x)
            <input
              type="range"
              min={1.3}
              max={2.8}
              step={0.1}
              value={zoomStrength}
              onChange={(e) => setZoomStrength(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="flex items-center gap-2">
          {recording && (
            <span className="mr-2 font-mono text-sm font-semibold text-red-600 tabular-nums">
              REC {formatTimeClock(elapsedSec)}
            </span>
          )}

          {!recording ? (
            <button
              type="button"
              onClick={startRecording}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Video className="h-4 w-4" />
              Start Recording
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={togglePause}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium dark:border-slate-700"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            </>
          )}
        </div>
      </div>

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      {/* Live Preview Canvas with Interactive Click/Cursor Zoom */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {recording
              ? 'Move cursor or click anywhere on the monitor below to smoothly zoom the recording onto that spot.'
              : 'Live compositor monitor will appear here when recording starts.'}
          </span>
          {recording && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => triggerZoomAt(0.5, 0.5, zoomStrength)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <ZoomIn className="h-3.5 w-3.5" />
                Zoom Center
              </button>
              <button
                type="button"
                onClick={() => triggerZoomAt(0.5, 0.5, 1)}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                <ZoomOut className="h-3.5 w-3.5" />
                Reset ({targetZoom.toFixed(1)}x)
              </button>
            </div>
          )}
        </div>

        <canvas
          ref={previewCanvasRef}
          onClick={(e) => {
            if (!recording) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width;
            const ny = (e.clientY - rect.top) / rect.height;
            triggerZoomAt(nx, ny, targetZoom > 1.05 ? 1 : zoomStrength);
          }}
          onMouseMove={(e) => {
            if (!recording || targetZoom <= 1.05) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width;
            const ny = (e.clientY - rect.top) / rect.height;
            zoomTargetRef.current.x = nx;
            zoomTargetRef.current.y = ny;
            zoomTargetRef.current.lastTriggerAt = Date.now();
          }}
          className={`w-full rounded-lg bg-slate-950 ${recording ? 'cursor-crosshair aspect-video' : 'hidden'}`}
        />

        {!recording && !recordedUrl && (
          <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400 dark:border-slate-800 dark:bg-slate-950">
            Click Start Recording to select a screen, window, or browser tab.
          </div>
        )}
      </div>

      {recordedUrl && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recording Ready (.webm)</h2>
            <button
              type="button"
              onClick={downloadVideo}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Download className="h-3.5 w-3.5" />
              Download WebM
            </button>
          </div>
          <video src={recordedUrl} controls className="w-full rounded-lg bg-black" />
        </div>
      )}
    </div>
  );
};
