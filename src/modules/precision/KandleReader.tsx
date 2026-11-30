import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Highlighter,
  List,
  MessageSquarePlus,
  NotebookPen,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../../components/DropZone';
import { parseUploadedEbook } from '../../lib/ebookParser';
import { formatBytes, formatDateTime, formatTimeClock } from '../../lib/formatters';
import { getPdfJs } from '../../lib/pdfClient';
import { platform } from '../../platform';
import {
  db,
  recordRecentFile,
  type EbookHighlightRecord,
  type EbookPageData,
  type EbookRecord,
  type HighlightColor,
} from '../../store/db';

type ReaderPaperTheme = 'paper' | 'sepia' | 'slate';
type SideTab = 'highlights' | 'notes' | 'chapters';

const HIGHLIGHT_STYLES: Record<HighlightColor, { label: string; mark: string; dot: string }> = {
  amber: {
    label: 'Amber',
    mark: 'bg-amber-200/90 text-slate-950',
    dot: 'bg-amber-400',
  },
  mint: {
    label: 'Mint',
    mark: 'bg-emerald-200/90 text-slate-950',
    dot: 'bg-emerald-400',
  },
  sky: {
    label: 'Sky',
    mark: 'bg-sky-200/90 text-slate-950',
    dot: 'bg-sky-400',
  },
  rose: {
    label: 'Rose',
    mark: 'bg-rose-200/90 text-slate-950',
    dot: 'bg-rose-400',
  },
};

function formatDurationHuman(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${remMins}m`;
}

function renderHighlightedText(
  text: string,
  pageHighlights: EbookHighlightRecord[],
): React.ReactNode {
  if (pageHighlights.length === 0) return text;

  const lower = text.toLowerCase();
  const ranges: Array<{ start: number; end: number; color: HighlightColor }> = [];

  for (const h of pageHighlights) {
    const q = h.quote.trim();
    if (q.length < 3) continue;
    const idx = lower.indexOf(q.toLowerCase());
    if (idx !== -1) {
      ranges.push({ start: idx, end: idx + q.length, color: h.color });
    }
  }

  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a.start - b.start);

  const nodes: React.ReactNode[] = [];
  let cursor = 0;

  ranges.forEach((r, idx) => {
    if (r.start < cursor) return;
    if (r.start > cursor) {
      nodes.push(text.slice(cursor, r.start));
    }
    nodes.push(
      <mark key={`${r.start}-${idx}`} className={`rounded-xs px-0.5 ${HIGHLIGHT_STYLES[r.color].mark}`}>
        {text.slice(r.start, r.end)}
      </mark>,
    );
    cursor = r.end;
  });

  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }

  return nodes;
}

export const KandleReader: React.FC = () => {
  const books = useLiveQuery(() => db.ebooks.orderBy('lastReadAt').reverse().toArray(), [], []);
  const allHighlights = useLiveQuery(() => db.ebookHighlights.toArray(), [], []);
  const allNotes = useLiveQuery(() => db.ebookNotes.toArray(), [], []);
  const allSessions = useLiveQuery(() => db.readingSessions.orderBy('startedAt').reverse().toArray(), [], []);

  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [librarySearch, setLibrarySearch] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Active Book Content
  const [bookPages, setBookPages] = useState<EbookPageData[] | null>(null);
  const [pdfPageText, setPdfPageText] = useState('');
  const [showPdfTextLayer, setShowPdfTextLayer] = useState(false);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Reader Typography & Comfort Settings
  const [paperTheme, setPaperTheme] = useState<ReaderPaperTheme>('paper');
  const [fontFamily, setFontFamily] = useState<'serif' | 'sans'>('serif');
  const [fontSize, setFontSize] = useState(17);
  const [sideTab, setSideTab] = useState<SideTab>('highlights');
  const [pageJumpInput, setPageJumpInput] = useState('1');

  // Selection -> Highlight & Comment
  const readerContentRef = useRef<HTMLDivElement | null>(null);
  const [selectedQuote, setSelectedQuote] = useState('');
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('amber');
  const [highlightComment, setHighlightComment] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');
  const [annotationSearch, setAnnotationSearch] = useState('');

  // Standalone Page Note Form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  // Reading Timer & Telemetry Tracking
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [timerPaused, setTimerPaused] = useState(false);
  const sessionIdRef = useRef<string | null>(null);
  const sessionStartedAtRef = useRef<number>(0);
  const unsavedSecondsRef = useRef<number>(0);
  const sessionTotalSecRef = useRef<number>(0);
  const pagesAdvancedRef = useRef<number>(0);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? null,
    [books, activeBookId],
  );

  const activeBookHighlights = useMemo(
    () =>
      allHighlights
        .filter((h) => h.ebookId === activeBookId)
        .sort((a, b) => a.pageNumber - b.pageNumber || a.createdAt - b.createdAt),
    [allHighlights, activeBookId],
  );

  const activeBookNotes = useMemo(
    () =>
      allNotes
        .filter((n) => n.ebookId === activeBookId)
        .sort((a, b) => a.pageNumber - b.pageNumber || b.updatedAt - a.updatedAt),
    [allNotes, activeBookId],
  );

  const activeBookSessions = useMemo(
    () => allSessions.filter((s) => s.ebookId === activeBookId),
    [allSessions, activeBookId],
  );

  const flushReadingTime = useCallback(async (bookId: string) => {
    const delta = unsavedSecondsRef.current;
    if (delta <= 0 && !sessionIdRef.current) return;
    unsavedSecondsRef.current = 0;

    const book = await db.ebooks.get(bookId);
    if (book && delta > 0) {
      await db.ebooks.update(bookId, {
        totalReadSeconds: book.totalReadSeconds + delta,
        lastReadAt: Date.now(),
      });
    }

    if (sessionIdRef.current && sessionTotalSecRef.current >= 5) {
      const now = Date.now();
      await db.readingSessions.put({
        id: sessionIdRef.current,
        ebookId: bookId,
        dateKey: new Date().toISOString().slice(0, 10),
        durationSeconds: sessionTotalSecRef.current,
        pagesAdvanced: pagesAdvancedRef.current,
        startedAt: sessionStartedAtRef.current,
        endedAt: now,
      });
    }
  }, []);

  // Load book pages/blob when opening a book
  useEffect(() => {
    if (!activeBookId) {
      setBookPages(null);
      setPdfPageText('');
      return;
    }

    sessionIdRef.current = crypto.randomUUID();
    sessionStartedAtRef.current = Date.now();
    unsavedSecondsRef.current = 0;
    sessionTotalSecRef.current = 0;
    pagesAdvancedRef.current = 0;
    setSessionSeconds(0);
    setTimerPaused(false);
    setSelectedQuote('');
    setBannerMsg(null);

    let cancelled = false;
    db.ebookFiles.get(activeBookId).then((fileRec) => {
      if (cancelled || !fileRec) return;
      if (fileRec.pages) {
        setBookPages(fileRec.pages);
      } else {
        setBookPages(null);
      }
    });

    return () => {
      cancelled = true;
      void flushReadingTime(activeBookId);
    };
  }, [activeBookId, flushReadingTime]);

  // Sync page jump input with current page
  useEffect(() => {
    if (activeBook) {
      setPageJumpInput(String(activeBook.currentPage));
    }
  }, [activeBook?.currentPage]);

  // Live reading timer tick + periodic 15s & visibilitychange IndexedDB flush
  useEffect(() => {
    if (!activeBookId || timerPaused) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setSessionSeconds((s) => s + 1);
      unsavedSecondsRef.current += 1;
      sessionTotalSecRef.current += 1;
      if (unsavedSecondsRef.current >= 15) {
        void flushReadingTime(activeBookId);
      }
    }, 1000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushReadingTime(activeBookId);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeBookId, timerPaused, flushReadingTime]);

  // Render PDF page when active book is PDF and currentPage changes
  useEffect(() => {
    if (!activeBook || activeBook.format !== 'pdf') return;
    let cancelled = false;
    let loadingTaskRef: { destroy: () => Promise<void> } | null = null;

    (async () => {
      const fileRec = await db.ebookFiles.get(activeBook.id);
      if (!fileRec?.pdfBlob || cancelled) return;
      const buf = await fileRec.pdfBlob.arrayBuffer();
      const pdfjs = await getPdfJs();
      const loadingTask = pdfjs.getDocument({ data: buf });
      loadingTaskRef = loadingTask;
      const pdf = await loadingTask.promise;
      if (cancelled) {
        await loadingTask.destroy();
        return;
      }

      const pageNum = Math.min(Math.max(1, activeBook.currentPage), pdf.numPages);
      const page = await pdf.getPage(pageNum);
      const baseVp = page.getViewport({ scale: 1 });
      const targetScale = Math.min(2.0, Math.max(1.2, 720 / baseVp.width));
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = pdfCanvasRef.current;
      if (canvas) {
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        }
      }

      const textContent = await page.getTextContent();
      const extracted = textContent.items
        .map((it) => ('str' in it ? it.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cancelled) {
        setPdfPageText(extracted);
      }
      await loadingTask.destroy();
    })().catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : 'Unable to render PDF page.');
      }
    });

    return () => {
      cancelled = true;
      if (loadingTaskRef) void loadingTaskRef.destroy();
    };
  }, [activeBook?.id, activeBook?.currentPage, activeBook?.format]);

  const goToPage = useCallback(
    async (nextPage: number) => {
      if (!activeBook) return;
      const clamped = Math.min(Math.max(1, Math.round(nextPage)), activeBook.totalPages);
      if (clamped === activeBook.currentPage) return;

      pagesAdvancedRef.current += Math.abs(clamped - activeBook.currentPage);
      const nextFurthest = Math.max(activeBook.furthestPage, clamped);
      const nextStatus: EbookRecord['status'] =
        clamped >= activeBook.totalPages ? 'completed' : activeBook.status;

      await db.ebooks.update(activeBook.id, {
        currentPage: clamped,
        furthestPage: nextFurthest,
        status: nextStatus,
        lastReadAt: Date.now(),
      });
      setSelectedQuote('');
    },
    [activeBook],
  );

  // Keyboard arrow page turns
  useEffect(() => {
    if (!activeBook) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        void goToPage(activeBook.currentPage + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        void goToPage(activeBook.currentPage - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBook, goToPage]);

  const handleUploadEbook = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    setBannerMsg(null);

    try {
      const parsed = await parseUploadedEbook(file);
      const id = crypto.randomUUID();
      const now = Date.now();

      await db.ebooks.put({
        id,
        title: parsed.title,
        author: parsed.author,
        format: parsed.format,
        fileSize: file.size,
        totalPages: parsed.totalPages,
        currentPage: 1,
        furthestPage: 1,
        totalReadSeconds: 0,
        status: 'reading',
        chapters: parsed.chapters,
        lastReadAt: now,
        addedAt: now,
      });

      await db.ebookFiles.put({
        id,
        format: parsed.format,
        pages: parsed.pages,
        pdfBlob: parsed.pdfBlob,
      });

      await recordRecentFile(file.name, 'kandle-reader', 'Kandle Reader', file.size);
      setActiveBookId(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import this ebook.');
    } finally {
      setUploading(false);
    }
  };

  const handleSelectionCapture = () => {
    const sel = window.getSelection();
    const text = sel?.toString().replace(/\s+/g, ' ').trim() ?? '';
    if (text.length >= 3) {
      setSelectedQuote(text.slice(0, 800));
    }
  };

  const saveHighlight = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeBook || !selectedQuote.trim()) return;
    await db.ebookHighlights.put({
      id: crypto.randomUUID(),
      ebookId: activeBook.id,
      pageNumber: activeBook.currentPage,
      quote: selectedQuote.trim(),
      comment: highlightComment.trim(),
      color: highlightColor,
      createdAt: Date.now(),
    });
    setSelectedQuote('');
    setHighlightComment('');
    window.getSelection()?.removeAllRanges();
    setSideTab('highlights');
  };

  const savePageNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook || !noteBody.trim()) return;
    const now = Date.now();
    await db.ebookNotes.put({
      id: crypto.randomUUID(),
      ebookId: activeBook.id,
      pageNumber: activeBook.currentPage,
      title: noteTitle.trim() || `Page ${activeBook.currentPage} Note`,
      body: noteBody.trim(),
      createdAt: now,
      updatedAt: now,
    });
    setNoteTitle('');
    setNoteBody('');
  };

  const deleteBook = async (bookId: string) => {
    await db.transaction(
      'rw',
      [db.ebooks, db.ebookFiles, db.ebookHighlights, db.ebookNotes, db.readingSessions],
      async () => {
        await db.ebooks.delete(bookId);
        await db.ebookFiles.delete(bookId);
        await db.ebookHighlights.where('ebookId').equals(bookId).delete();
        await db.ebookNotes.where('ebookId').equals(bookId).delete();
        await db.readingSessions.where('ebookId').equals(bookId).delete();
      },
    );
    if (activeBookId === bookId) {
      setActiveBookId(null);
    }
  };

  const exportBookNotesMarkdown = async (saveToKaziNotes: boolean) => {
    if (!activeBook) return;
    const lines: string[] = [
      `# ${activeBook.title}`,
      `Author: ${activeBook.author} · Progress: Page ${activeBook.currentPage}/${activeBook.totalPages} (${Math.round((activeBook.currentPage / activeBook.totalPages) * 100)}%)`,
      `Reading Time: ${formatDurationHuman(activeBook.totalReadSeconds)}`,
      '',
      '## Highlights',
    ];

    if (activeBookHighlights.length === 0) {
      lines.push('No highlights saved yet.');
    } else {
      activeBookHighlights.forEach((h) => {
        lines.push(`- [Page ${h.pageNumber}] "${h.quote}"`);
        if (h.comment) lines.push(`  Comment: ${h.comment}`);
      });
    }

    lines.push('', '## Reading Notes');
    if (activeBookNotes.length === 0) {
      lines.push('No notes saved yet.');
    } else {
      activeBookNotes.forEach((n) => {
        lines.push(`### Page ${n.pageNumber} — ${n.title}`);
        lines.push(n.body, '');
      });
    }

    const mdText = lines.join('\n');
    if (saveToKaziNotes) {
      const now = Date.now();
      const escapedHtml = mdText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/\n/g, '<br/>');
      await db.notes.put({
        id: crypto.randomUUID(),
        title: `Reading Notes: ${activeBook.title}`,
        contentHtml: escapedHtml,
        contentText: mdText,
        folder: 'Reading',
        tags: ['kandle', 'reading'],
        pinned: false,
        createdAt: now,
        updatedAt: now,
      });
      setBannerMsg('Saved highlights and reading notes into Kazi Desk Notes.');
    } else {
      const slug = activeBook.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await platform.fileSystem.saveBlob(
        new Blob([mdText], { type: 'text/markdown;charset=utf-8' }),
        `${slug}-notes.md`,
      );
    }
  };

  // Global library reading analytics (7-day chart + totals)
  const libraryStats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const totalSeconds = books.reduce((sum, b) => sum + b.totalReadSeconds, 0);
    const todaySeconds = allSessions
      .filter((s) => s.dateKey === todayKey)
      .reduce((sum, s) => sum + s.durationSeconds, 0);

    const last7Days: Array<{ key: string; label: string; minutes: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const sec = allSessions
        .filter((s) => s.dateKey === key)
        .reduce((sum, s) => sum + s.durationSeconds, 0);
      last7Days.push({
        key,
        label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d),
        minutes: Math.round(sec / 60),
      });
    }
    const maxMins = Math.max(15, ...last7Days.map((d) => d.minutes));

    return {
      totalBooks: books.length,
      completedBooks: books.filter((b) => b.status === 'completed').length,
      totalSeconds,
      todayMinutes: Math.round(todaySeconds / 60),
      totalAnnotations: allHighlights.length + allNotes.length,
      last7Days,
      maxMins,
    };
  }, [books, allSessions, allHighlights.length, allNotes.length]);

  const filteredBooks = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q),
    );
  }, [books, librarySearch]);

  // Active Book Computed Pace & Current Page Data
  const currentPageData: EbookPageData | null = useMemo(() => {
    if (!bookPages || !activeBook) return null;
    return bookPages[activeBook.currentPage - 1] ?? bookPages[0] ?? null;
  }, [bookPages, activeBook]);

  const currentPageHighlights = useMemo(() => {
    if (!activeBook) return [];
    return activeBookHighlights.filter((h) => h.pageNumber === activeBook.currentPage);
  }, [activeBookHighlights, activeBook]);

  const filteredHighlights = useMemo(() => {
    const q = annotationSearch.trim().toLowerCase();
    if (!q) return activeBookHighlights;
    return activeBookHighlights.filter(
      (h) => h.quote.toLowerCase().includes(q) || h.comment.toLowerCase().includes(q),
    );
  }, [activeBookHighlights, annotationSearch]);

  const filteredNotes = useMemo(() => {
    const q = annotationSearch.trim().toLowerCase();
    if (!q) return activeBookNotes;
    return activeBookNotes.filter(
      (n) => n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q),
    );
  }, [activeBookNotes, annotationSearch]);

  // Pace calculation (pages per hour & ETA)
  const readingPace = useMemo(() => {
    if (!activeBook) return { pagesPerHour: 0, minsPerPage: 0, etaLabel: '—' };
    const effectiveSec = activeBook.totalReadSeconds + unsavedSecondsRef.current;
    const pagesCovered = Math.max(1, activeBook.furthestPage);
    if (effectiveSec < 30) {
      return { pagesPerHour: 0, minsPerPage: 0, etaLabel: 'Calculating pace...' };
    }
    const hours = effectiveSec / 3600;
    const pagesPerHour = pagesCovered / hours;
    const minsPerPage = effectiveSec / 60 / pagesCovered;
    const remainingPages = Math.max(0, activeBook.totalPages - activeBook.currentPage);
    const estRemainingSec = Math.round(remainingPages * minsPerPage * 60);
    return {
      pagesPerHour,
      minsPerPage,
      etaLabel: remainingPages === 0 ? 'Finished' : `~${formatDurationHuman(estRemainingSec)} left`,
    };
  }, [activeBook, sessionSeconds]);

  // ---------------------------------------------------------------------------
  // VIEW 1: LIBRARY & READING TRACKER OVERVIEW
  // ---------------------------------------------------------------------------
  if (!activeBook) {
    return (
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Kandle Reader
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Offline ebook reader with page progress tracking, reading timer, highlights, comments, and study notes.
            </p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Supports EPUB · PDF · TXT · Markdown
          </div>
        </div>

        {/* Reading Telemetry Summary + 7-Day Habit Chart */}
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Bookshelf</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {libraryStats.totalBooks}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {libraryStats.completedBooks} finished
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Read Today</p>
              <p className="mt-1 font-mono text-2xl font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                {libraryStats.todayMinutes}m
              </p>
              <p className="text-xs text-slate-500">Active time</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Total Time</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {formatDurationHuman(libraryStats.totalSeconds)}
              </p>
              <p className="text-xs text-slate-500">All books</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">Highlights &amp; Notes</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {libraryStats.totalAnnotations}
              </p>
              <p className="text-xs text-slate-500">Saved locally</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                7-Day Reading Pace
              </span>
              <span className="font-mono text-slate-500 tabular-nums">Minutes / day</span>
            </div>
            <div className="mt-3 grid h-20 grid-cols-7 items-end gap-2">
              {libraryStats.last7Days.map((day) => {
                const pct = Math.max(4, Math.round((day.minutes / libraryStats.maxMins) * 100));
                return (
                  <div key={day.key} className="flex h-full flex-col items-center justify-end gap-1">
                    <div className="flex w-full flex-1 items-end">
                      <div
                        className="w-full rounded-t bg-blue-600/85 dark:bg-blue-500/80"
                        style={{ height: `${day.minutes === 0 ? 4 : pct}%` }}
                        title={`${day.label}: ${day.minutes} min`}
                      />
                    </div>
                    <span className="text-[10px] text-slate-500">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <DropZone
          accept=".epub,.pdf,.txt,.md,application/epub+zip,application/pdf,text/plain,text/markdown"
          compact
          onFiles={(files) => void handleUploadEbook(files)}
          title={uploading ? 'Importing ebook locally...' : 'Upload an ebook (.epub, .pdf, .txt, .md)'}
          subtitle="Stored privately on your device so you can resume pages, track time, and keep highlights."
        />

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Library List */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Your Library ({books.length})
            </h2>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search title or author..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          {filteredBooks.length === 0 ? (
            <div className="py-10 text-center">
              <BookOpen className="mx-auto mb-2 h-7 w-7 text-slate-400" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {books.length === 0
                  ? 'No ebooks added yet. Drop an EPUB, PDF, TXT, or Markdown book above to start reading.'
                  : 'No books match your search.'}
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredBooks.map((book) => {
                const pct = Math.min(100, Math.round((book.currentPage / book.totalPages) * 100));
                const hlCount = allHighlights.filter((h) => h.ebookId === book.id).length;
                const ntCount = allNotes.filter((n) => n.ebookId === book.id).length;
                return (
                  <div
                    key={book.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4 dark:border-slate-800 dark:bg-slate-950/60"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {book.title}
                        </h3>
                        <button
                          type="button"
                          onClick={() => void deleteBook(book.id)}
                          aria-label={`Remove ${book.title}`}
                          className="shrink-0 rounded p-1 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {book.author} · {book.format.toUpperCase()} · {formatBytes(book.fileSize)}
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                        <span className="text-slate-600 dark:text-slate-300">
                          Page {book.currentPage} / {book.totalPages}
                        </span>
                        <span className="font-semibold text-blue-600 dark:text-blue-400">
                          {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                        <div className="h-full bg-blue-600 transition-all" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>{formatDurationHuman(book.totalReadSeconds)} read</span>
                        <span>
                          {hlCount} highlights · {ntCount} notes
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveBookId(book.id)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      {book.currentPage > 1 ? 'Continue Reading' : 'Start Reading'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // VIEW 2: ACTIVE KANDLE READER WORKSPACE
  // ---------------------------------------------------------------------------
  const progressPct = Math.min(
    100,
    Math.round((activeBook.currentPage / activeBook.totalPages) * 100),
  );

  const paperSurfaceClasses: Record<ReaderPaperTheme, string> = {
    paper: 'bg-white text-slate-900 border-slate-200',
    sepia: 'bg-[#F5EFE0] text-[#3B2F23] border-[#E4D8BF]',
    slate: 'bg-slate-900 text-slate-100 border-slate-800',
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      {/* Reader Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveBookId(null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Library
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {activeBook.title}
            </h1>
            <p className="truncate text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {activeBook.author} · {progressPct}% ({activeBook.currentPage}/{activeBook.totalPages}) ·{' '}
              {readingPace.etaLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live Session Timer */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">
            <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span className="font-mono font-semibold tabular-nums">
              {formatTimeClock(sessionSeconds)}
            </span>
            <button
              type="button"
              onClick={() => setTimerPaused((p) => !p)}
              className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
              aria-label={timerPaused ? 'Resume reading timer' : 'Pause reading timer'}
            >
              {timerPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Paper Mode Switcher */}
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs dark:bg-slate-800">
            {(['paper', 'sepia', 'slate'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPaperTheme(mode)}
                className={`rounded-md px-2.5 py-1 font-medium capitalize ${
                  paperTheme === mode
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Font Family & Size (for text ebooks) */}
          {activeBook.format !== 'pdf' && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700">
              <button
                type="button"
                onClick={() => setFontFamily((f) => (f === 'serif' ? 'sans' : 'serif'))}
                className="px-1.5 font-medium hover:text-blue-600"
              >
                {fontFamily === 'serif' ? 'Serif' : 'Sans'}
              </button>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                className="px-1.5 font-mono"
                aria-label="Decrease font size"
              >
                A-
              </button>
              <span className="font-mono text-[11px] tabular-nums">{fontSize}</span>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(24, s + 1))}
                className="px-1.5 font-mono"
                aria-label="Increase font size"
              >
                A+
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              void db.ebooks.update(activeBook.id, {
                status: activeBook.status === 'completed' ? 'reading' : 'completed',
              })
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              activeBook.status === 'completed'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/30 dark:text-emerald-300'
                : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {activeBook.status === 'completed' ? 'Finished' : 'Mark Finished'}
          </button>
        </div>
      </div>

      {bannerMsg && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <span>{bannerMsg}</span>
          <button type="button" onClick={() => setBannerMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Selection Highlight Action Bar */}
      {selectedQuote && (
        <form
          onSubmit={saveHighlight}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs dark:border-blue-900 dark:bg-blue-950/30"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              Selected Passage (Page {activeBook.currentPage}):
            </p>
            <p className="line-clamp-2 italic text-slate-600 dark:text-slate-300">
              "{selectedQuote}"
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              {(Object.keys(HIGHLIGHT_STYLES) as HighlightColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHighlightColor(c)}
                  aria-label={`Highlight color ${HIGHLIGHT_STYLES[c].label}`}
                  className={`h-5 w-5 rounded-full border ${HIGHLIGHT_STYLES[c].dot} ${
                    highlightColor === c ? 'ring-2 ring-slate-900 ring-offset-1 dark:ring-white' : 'border-transparent'
                  }`}
                />
              ))}
            </div>
            <input
              type="text"
              value={highlightComment}
              onChange={(e) => setHighlightComment(e.target.value)}
              placeholder="Optional comment..."
              className="w-48 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700"
            >
              <Highlighter className="h-3.5 w-3.5" />
              Save Highlight
            </button>
            <button
              type="button"
              onClick={() => setSelectedQuote('')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Reader Page Canvas (Left) + Annotations & Telemetry Drawer (Right) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Reading Canvas */}
        <div className="flex flex-col justify-between space-y-4 lg:col-span-8">
          <div
            ref={readerContentRef}
            onMouseUp={handleSelectionCapture}
            onKeyUp={handleSelectionCapture}
            className={`min-h-[540px] rounded-xl border p-6 sm:p-10 transition-colors ${paperSurfaceClasses[paperTheme]}`}
          >
            {activeBook.format === 'pdf' ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs opacity-75">
                  <span>PDF Page {activeBook.currentPage}</span>
                  <button
                    type="button"
                    onClick={() => setShowPdfTextLayer((v) => !v)}
                    className="rounded border border-current/25 px-2.5 py-1 font-medium hover:opacity-100"
                  >
                    {showPdfTextLayer ? 'Show Rendered Page' : 'Select Text for Highlights'}
                  </button>
                </div>
                {showPdfTextLayer ? (
                  <div
                    className="mx-auto max-w-2xl whitespace-pre-wrap leading-relaxed"
                    style={{ fontSize: `${fontSize}px` }}
                  >
                    {pdfPageText
                      ? renderHighlightedText(pdfPageText, currentPageHighlights)
                      : 'No selectable text extracted on this PDF page (you can still add page notes on the right).'}
                  </div>
                ) : (
                  <div className="flex justify-center">
                    <canvas
                      ref={pdfCanvasRef}
                      className="max-w-full rounded border border-slate-200 shadow-xs"
                    />
                  </div>
                )}
              </div>
            ) : currentPageData ? (
              <div
                className={`mx-auto max-w-2xl space-y-4 leading-relaxed ${
                  fontFamily === 'serif' ? 'font-serif' : 'font-sans'
                }`}
                style={{ fontSize: `${fontSize}px`, lineHeight: 1.72 }}
              >
                <p className="text-xs font-sans opacity-60">
                  {currentPageData.chapterTitle} · Page {activeBook.currentPage}
                </p>
                {currentPageData.blocks.map((blk, i) => {
                  if (blk.kind === 'heading') {
                    return (
                      <h2 key={i} className="pt-2 text-[1.25em] font-semibold tracking-tight">
                        {renderHighlightedText(blk.text, currentPageHighlights)}
                      </h2>
                    );
                  }
                  if (blk.kind === 'quote') {
                    return (
                      <blockquote
                        key={i}
                        className="rounded-lg bg-black/5 px-4 py-2.5 italic dark:bg-white/5"
                      >
                        {renderHighlightedText(blk.text, currentPageHighlights)}
                      </blockquote>
                    );
                  }
                  return (
                    <p key={i}>{renderHighlightedText(blk.text, currentPageHighlights)}</p>
                  );
                })}
              </div>
            ) : (
              <p className="py-20 text-center text-sm opacity-60">Loading book pages...</p>
            )}
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              disabled={activeBook.currentPage <= 1}
              onClick={() => void goToPage(activeBook.currentPage - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium disabled:opacity-40 dark:border-slate-700"
            >
              <ChevronLeft className="h-4 w-4" />
              Previous
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void goToPage(Number(pageJumpInput) || activeBook.currentPage);
              }}
              className="flex items-center gap-2 text-xs"
            >
              <span className="text-slate-500">Page</span>
              <input
                type="number"
                min={1}
                max={activeBook.totalPages}
                value={pageJumpInput}
                onChange={(e) => setPageJumpInput(e.target.value)}
                onBlur={() => void goToPage(Number(pageJumpInput) || activeBook.currentPage)}
                className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-mono text-xs tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
              <span className="font-mono text-slate-500 tabular-nums">
                of {activeBook.totalPages} ({progressPct}%)
              </span>
            </form>

            <button
              type="button"
              disabled={activeBook.currentPage >= activeBook.totalPages}
              onClick={() => void goToPage(activeBook.currentPage + 1)}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Right Side Panel: Highlights, Notes & Comments, Chapters & Stats */}
        <aside className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          {/* Tabs */}
          <div className="grid grid-cols-3 gap-1 border-b border-slate-200 p-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSideTab('highlights')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium ${
                sideTab === 'highlights'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Highlighter className="h-3.5 w-3.5" />
              Highlights ({activeBookHighlights.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab('notes')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium ${
                sideTab === 'notes'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <NotebookPen className="h-3.5 w-3.5" />
              Notes ({activeBookNotes.length})
            </button>
            <button
              type="button"
              onClick={() => setSideTab('chapters')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-medium ${
                sideTab === 'chapters'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Stats &amp; TOC
            </button>
          </div>

          <div className="flex-1 space-y-4 p-4 overflow-y-auto max-h-[600px]">
            {(sideTab === 'highlights' || sideTab === 'notes') && (
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={annotationSearch}
                  onChange={(e) => setAnnotationSearch(e.target.value)}
                  placeholder="Filter highlights & comments..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            {/* HIGHLIGHTS TAB */}
            {sideTab === 'highlights' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select any text in the page on the left to highlight it and attach a comment.
                </p>

                {filteredHighlights.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No highlights yet for this book.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {filteredHighlights.map((h) => (
                      <li
                        key={h.id}
                        className="rounded-lg border border-slate-200 p-3 space-y-2 dark:border-slate-800"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <button
                            type="button"
                            onClick={() => void goToPage(h.pageNumber)}
                            className="inline-flex items-center gap-1.5 font-mono font-semibold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <span className={`h-2 w-2 rounded-full ${HIGHLIGHT_STYLES[h.color].dot}`} />
                            Page {h.pageNumber}
                          </button>
                          <button
                            type="button"
                            onClick={() => void db.ebookHighlights.delete(h.id)}
                            className="text-slate-400 hover:text-red-600"
                            aria-label="Delete highlight"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <p
                          onClick={() => void goToPage(h.pageNumber)}
                          className="cursor-pointer text-xs leading-relaxed text-slate-800 dark:text-slate-200"
                        >
                          "{h.quote}"
                        </p>

                        {editingCommentId === h.id ? (
                          <div className="flex gap-1.5 pt-1">
                            <input
                              type="text"
                              value={editingCommentText}
                              onChange={(e) => setEditingCommentText(e.target.value)}
                              placeholder="Write a comment..."
                              className="flex-1 rounded border border-slate-300 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                await db.ebookHighlights.update(h.id, {
                                  comment: editingCommentText.trim(),
                                });
                                setEditingCommentId(null);
                              }}
                              className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                            <span className="text-slate-600 dark:text-slate-400">
                              {h.comment || 'No comment attached'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(h.id);
                                setEditingCommentText(h.comment);
                              }}
                              className="shrink-0 text-[11px] font-medium text-blue-600 hover:underline dark:text-blue-400"
                            >
                              {h.comment ? 'Edit' : '+ Comment'}
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* NOTES & COMMENTS TAB */}
            {sideTab === 'notes' && (
              <div className="space-y-4">
                <form
                  onSubmit={savePageNote}
                  className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <MessageSquarePlus className="h-3.5 w-3.5 text-blue-600" />
                      Add Note (Page {activeBook.currentPage})
                    </span>
                  </div>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Title (optional)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <textarea
                    rows={3}
                    required
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Write thoughts, summary, or questions..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                  />
                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Save Page Note
                  </button>
                </form>

                {filteredNotes.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    No notes recorded for this book yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {filteredNotes.map((n) => (
                      <li
                        key={n.id}
                        className="rounded-lg border border-slate-200 p-3 space-y-1.5 dark:border-slate-800"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => void goToPage(n.pageNumber)}
                            className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                          >
                            Page {n.pageNumber} · {n.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => void db.ebookNotes.delete(n.id)}
                            className="text-slate-400 hover:text-red-600"
                            aria-label={`Delete note ${n.title}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="whitespace-pre-wrap text-xs text-slate-700 dark:text-slate-300">
                          {n.body}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* STATS & TOC TAB */}
            {sideTab === 'chapters' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
                  <div>
                    <span className="text-slate-500">Total Read Time</span>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {formatDurationHuman(activeBook.totalReadSeconds + unsavedSecondsRef.current)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Reading Speed</span>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {readingPace.pagesPerHour > 0
                        ? `${readingPace.pagesPerHour.toFixed(1)} pg/hr`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Furthest Page</span>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {activeBook.furthestPage} / {activeBook.totalPages}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Est. Finish</span>
                    <p className="font-mono text-sm font-semibold tabular-nums">
                      {readingPace.etaLabel}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500">Chapters</h3>
                  <ul className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
                    {activeBook.chapters.map((ch, idx) => (
                      <li key={idx}>
                        <button
                          type="button"
                          onClick={() => void goToPage(ch.startPage)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <span className="truncate">{ch.title}</span>
                          <span className="shrink-0 font-mono text-slate-400 tabular-nums">
                            p.{ch.startPage}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold text-slate-500">
                    Recent Reading Sessions ({activeBookSessions.length})
                  </h3>
                  {activeBookSessions.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Sessions are logged automatically as you read.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                      {activeBookSessions.slice(0, 8).map((s) => (
                        <li key={s.id} className="flex items-center justify-between py-1.5">
                          <span className="text-slate-600 dark:text-slate-400">
                            {formatDateTime(s.startedAt)}
                          </span>
                          <span className="font-mono text-slate-700 tabular-nums dark:text-slate-300">
                            {formatTimeClock(s.durationSeconds)} · +{s.pagesAdvanced} pg
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Export Highlights & Notes Footer */}
          <div className="flex flex-wrap gap-2 border-t border-slate-200 p-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => void exportBookNotesMarkdown(false)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Export .md
            </button>
            <button
              type="button"
              onClick={() => void exportBookNotesMarkdown(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <BookMarked className="h-3.5 w-3.5" />
              Send to Notes
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
