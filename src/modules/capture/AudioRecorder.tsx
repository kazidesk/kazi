import React, { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bookmark, Download, Mic, Square, Trash2 } from 'lucide-react';
import { formatDateTime, formatTimeClock } from '../../lib/formatters';
import { platform } from '../../platform';
import { db, type AudioBookmark, type AudioRecordingRecord } from '../../store/db';

export const AudioRecorder: React.FC = () => {
  const recordings = useLiveQuery(
    () => db.audioRecordings.orderBy('createdAt').reverse().toArray(),
    [],
    [],
  );

  const [title, setTitle] = useState('Lecture / Meeting Recording');
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [bookmarks, setBookmarks] = useState<AudioBookmark[]>([]);
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(0);
  const bookmarksRef = useRef<AudioBookmark[]>([]);

  const selectedRecording: AudioRecordingRecord | undefined =
    recordings.find((r) => r.id === selectedId) ?? recordings[0];

  useEffect(() => {
    if (!selectedRecording) {
      setPlaybackUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedRecording.blob);
    setPlaybackUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedRecording?.id]);

  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [recording]);

  const startRecording = async () => {
    setError(null);
    bookmarksRef.current = [];
    setBookmarks([]);
    setElapsedSec(0);
    chunksRef.current = [];

    try {
      const stream = await platform.capture.getMicrophoneStream();
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      const capturedTitle = title.trim() || 'Recording';
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const durationSec = Math.max(1, Math.floor((Date.now() - startTimeRef.current) / 1000));
        const id = crypto.randomUUID();
        await db.audioRecordings.put({
          id,
          title: capturedTitle,
          durationSec,
          mimeType,
          blob,
          bookmarks: [...bookmarksRef.current],
          createdAt: Date.now(),
        });
        setSelectedId(id);
        streamRef.current?.getTracks().forEach((t) => t.stop());
        setRecording(false);
      };

      startTimeRef.current = Date.now();
      recorder.start(300);
      mediaRecorderRef.current = recorder;
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone access denied or unavailable.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const addLiveBookmark = () => {
    const timeSec = Math.floor((Date.now() - startTimeRef.current) / 1000);
    const nextBookmark: AudioBookmark = {
      id: crypto.randomUUID(),
      timeSec,
      label: bookmarkLabel.trim() || `Bookmark at ${formatTimeClock(timeSec)}`,
    };
    bookmarksRef.current = [...bookmarksRef.current, nextBookmark];
    setBookmarks(bookmarksRef.current);
    setBookmarkLabel('');
  };

  const jumpToBookmark = (timeSec: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = timeSec;
    void audioRef.current.play();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Audio Recorder &amp; Bookmarks
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Record lectures or meetings with live timestamped bookmarks and instant jump-to playback.
        </p>
      </div>

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

      {/* Recording Studio Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <input
            type="text"
            value={title}
            disabled={recording}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Recording title..."
            className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950"
          />

          <div className="flex items-center gap-3">
            <span className="font-mono text-xl font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {formatTimeClock(elapsedSec)}
            </span>

            {!recording ? (
              <button
                type="button"
                onClick={startRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Mic className="h-4 w-4" />
                Record
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-red-700"
              >
                <Square className="h-4 w-4" />
                Stop &amp; Save
              </button>
            )}
          </div>
        </div>

        {recording && (
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={bookmarkLabel}
                onChange={(e) => setBookmarkLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addLiveBookmark();
                  }
                }}
                placeholder="Bookmark label (e.g. Exam hint, Action item)..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={addLiveBookmark}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Drop Bookmark ({formatTimeClock(elapsedSec)})
              </button>
            </div>
            {bookmarks.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs text-slate-600 dark:text-slate-300">
                {bookmarks.map((b) => (
                  <span key={b.id} className="font-mono">
                    [{formatTimeClock(b.timeSec)}] {b.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Saved Recordings + Playback View */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="border-b border-slate-100 pb-3 text-sm font-semibold dark:border-slate-800">
            Saved Recordings ({recordings.length})
          </h2>
          {recordings.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Your saved audio recordings will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {recordings.map((rec) => (
                <li key={rec.id} className="flex items-center justify-between gap-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedId(rec.id)}
                    className={`flex-1 rounded-lg px-2.5 py-1.5 text-left ${
                      selectedRecording?.id === rec.id ? 'bg-blue-50 dark:bg-blue-950/30' : ''
                    }`}
                  >
                    <p className="truncate text-sm font-medium">{rec.title}</p>
                    <p className="font-mono text-xs text-slate-500 tabular-nums">
                      {formatTimeClock(rec.durationSec)} · {rec.bookmarks.length} bookmarks ·{' '}
                      {formatDateTime(rec.createdAt)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void db.audioRecordings.delete(rec.id)}
                    className="rounded p-1.5 text-slate-400 hover:text-red-600"
                    aria-label={`Delete ${rec.title}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          {selectedRecording && playbackUrl ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold">{selectedRecording.title}</h2>
                  <p className="text-xs text-slate-500">
                    Click any bookmark below to jump directly to that timestamp.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void platform.fileSystem.saveBlob(
                      selectedRecording.blob,
                      `${selectedRecording.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.webm`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>

              <audio ref={audioRef} src={playbackUrl} controls className="w-full" />

              <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-500">
                  Bookmarks ({selectedRecording.bookmarks.length})
                </h3>
                {selectedRecording.bookmarks.length === 0 ? (
                  <p className="text-xs text-slate-400">No bookmarks recorded for this clip.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedRecording.bookmarks.map((b) => (
                      <li key={b.id}>
                        <button
                          type="button"
                          onClick={() => jumpToBookmark(b.timeSec)}
                          className="flex w-full items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800"
                        >
                          <span className="font-mono font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                            {formatTimeClock(b.timeSec)}
                          </span>
                          <span className="text-slate-800 dark:text-slate-200">{b.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-slate-400">
              Select a recording to play and jump across bookmarks.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
