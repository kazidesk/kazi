import Dexie, { type Table } from 'dexie';

export type ThemeMode = 'light' | 'dark' | 'system';
export type LanguageCode = 'en' | 'fr';
export type CurrencyCode = string;

export interface NoteRecord {
  id: string;
  title: string;
  contentHtml: string;
  contentText: string;
  folder: string;
  tags: string[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TodoRecord {
  id: string;
  title: string;
  completed: boolean;
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null; // YYYY-MM-DD
  category: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReminderRecord {
  id: string;
  title: string;
  notes: string;
  dueAt: number;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
  status: 'active' | 'snoozed' | 'done';
  snoozedUntil: number | null;
  notifiedAt: number | null;
  createdAt: number;
}

export interface FocusSessionRecord {
  id: string;
  mode: 'work' | 'shortBreak' | 'longBreak';
  durationMinutes: number;
  label: string;
  completedAt: number;
}

export interface SemesterRecord {
  id: string;
  name: string;
  order: number;
  createdAt: number;
}

export interface GradingScaleEntry {
  label: string;
  minScore: number;
  maxScore: number;
  gpaPoint: number;
}

export interface GradingScaleRecord {
  id: string;
  name: string;
  type: '4.0' | 'percentage' | 'custom';
  entries: GradingScaleEntry[];
  isBuiltIn: boolean;
}

export interface CourseRecord {
  id: string;
  semesterId: string;
  code: string;
  name: string;
  credits: number;
  gradeLabel: string;
  numericScore: number | null;
  gpaPoint: number;
  createdAt: number;
}

export interface ExamDeadlineRecord {
  id: string;
  title: string;
  course: string;
  location?: string;
  notes?: string;
  dueAt: number;
  type: 'exam' | 'deadline';
  completed?: boolean;
  createdAt: number;
}

export interface RecentFileRecord {
  id: string;
  name: string;
  toolId: string;
  toolName: string;
  sizeBytes: number;
  processedAt: number;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export interface VaultConfigRecord {
  id: string; // 'master'
  salt: string;
  iterations: number;
  verifierIv: string;
  verifierCiphertext: string;
  updatedAt: number;
}

export interface VaultEntryRecord {
  id: string;
  iv: string;
  ciphertext: string;
  updatedAt: number;
}

export interface SafeDocumentRecord {
  id: string;
  iv: string;
  ciphertext: string;
  expiryDate: string | null; // YYYY-MM-DD for advance expiry alert
  createdAt: number;
  updatedAt: number;
}

export interface BudgetTransactionRecord {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
}

export interface TimetableBlockRecord {
  id: string;
  dayOfWeek: number; // 0 (Mon) to 6 (Sun)
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  title: string;
  location: string;
  color: string;
  createdAt: number;
}

export interface CitationProjectRecord {
  id: string;
  name: string;
  createdAt: number;
}

export interface CitationRecord {
  id: string;
  projectId: string;
  type: 'book' | 'article' | 'website' | 'report';
  authors: string; // "Last, F.; Second, S."
  title: string;
  year: string;
  source: string; // Journal, Website name, or Institution
  volume: string;
  issue: string;
  pages: string;
  publisher: string;
  url: string;
  doi: string;
  accessedDate: string;
  createdAt: number;
}

export interface FlashcardDeckRecord {
  id: string;
  name: string;
  description: string;
  createdAt: number;
}

export interface FlashcardRecord {
  id: string;
  deckId: string;
  front: string;
  back: string;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: number;
  lastReviewedAt: number | null;
}

export interface FlashcardDailyLogRecord {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
}

export interface InvoiceRecord {
  id: string;
  number: string;
  status: 'draft' | 'sent' | 'paid';
  issueDate: string;
  dueDate: string;
  currency: string;
  clientName: string;
  clientEmail: string;
  clientAddress: string;
  items: InvoiceLineItem[];
  taxPercent: number;
  discountAmount: number;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface BusinessProfileRecord {
  id: string; // 'default'
  name: string;
  email: string;
  phone: string;
  address: string;
  logoDataUrl: string | null;
  defaultTaxPercent: number;
  invoicePrefix: string;
  nextNumber: number;
}

export interface AudioBookmark {
  id: string;
  timeSec: number;
  label: string;
}

export interface AudioRecordingRecord {
  id: string;
  title: string;
  durationSec: number;
  mimeType: string;
  blob: Blob;
  bookmarks: AudioBookmark[];
  createdAt: number;
}

export interface FxCacheRecord {
  id: string; // 'latest'
  base: string;
  rates: Record<string, number>;
  updatedAt: number;
}

export interface EbookBlock {
  kind: 'heading' | 'paragraph' | 'quote';
  text: string;
}

export interface EbookPageData {
  pageNumber: number;
  chapterTitle: string;
  blocks: EbookBlock[];
}

export interface EbookChapterMarker {
  title: string;
  startPage: number;
}

export interface EbookRecord {
  id: string;
  title: string;
  author: string;
  format: 'epub' | 'pdf' | 'txt' | 'md';
  fileSize: number;
  totalPages: number;
  currentPage: number;
  furthestPage: number;
  totalReadSeconds: number;
  status: 'reading' | 'completed';
  chapters: EbookChapterMarker[];
  lastReadAt: number;
  addedAt: number;
}

export interface EbookFileRecord {
  id: string;
  format: 'epub' | 'pdf' | 'txt' | 'md';
  pages?: EbookPageData[];
  pdfBlob?: Blob;
}

export type HighlightColor = 'amber' | 'mint' | 'sky' | 'rose';

export interface EbookHighlightRecord {
  id: string;
  ebookId: string;
  pageNumber: number;
  quote: string;
  comment: string;
  color: HighlightColor;
  createdAt: number;
}

export interface EbookNoteRecord {
  id: string;
  ebookId: string;
  pageNumber: number;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface ReadingSessionRecord {
  id: string;
  ebookId: string;
  dateKey: string; // YYYY-MM-DD
  durationSeconds: number;
  pagesAdvanced: number;
  startedAt: number;
  endedAt: number;
}

export const DEFAULT_4_0_SCALE: GradingScaleRecord = {
  id: 'scale-4-0',
  name: 'Standard 4.0 Scale',
  type: '4.0',
  isBuiltIn: true,
  entries: [
    { label: 'A', minScore: 93, maxScore: 100, gpaPoint: 4.0 },
    { label: 'A-', minScore: 90, maxScore: 92.99, gpaPoint: 3.7 },
    { label: 'B+', minScore: 87, maxScore: 89.99, gpaPoint: 3.3 },
    { label: 'B', minScore: 83, maxScore: 86.99, gpaPoint: 3.0 },
    { label: 'B-', minScore: 80, maxScore: 82.99, gpaPoint: 2.7 },
    { label: 'C+', minScore: 77, maxScore: 79.99, gpaPoint: 2.3 },
    { label: 'C', minScore: 73, maxScore: 76.99, gpaPoint: 2.0 },
    { label: 'C-', minScore: 70, maxScore: 72.99, gpaPoint: 1.7 },
    { label: 'D+', minScore: 67, maxScore: 69.99, gpaPoint: 1.3 },
    { label: 'D', minScore: 60, maxScore: 66.99, gpaPoint: 1.0 },
    { label: 'F', minScore: 0, maxScore: 59.99, gpaPoint: 0.0 },
  ],
};

export const DEFAULT_PERCENT_SCALE: GradingScaleRecord = {
  id: 'scale-percent',
  name: 'Percentage Scale (0–100%)',
  type: 'percentage',
  isBuiltIn: true,
  entries: [
    { label: 'First Class (80–100%)', minScore: 80, maxScore: 100, gpaPoint: 4.0 },
    { label: 'Upper Second (70–79%)', minScore: 70, maxScore: 79.99, gpaPoint: 3.5 },
    { label: 'Lower Second (60–69%)', minScore: 60, maxScore: 69.99, gpaPoint: 3.0 },
    { label: 'Pass (50–59%)', minScore: 50, maxScore: 59.99, gpaPoint: 2.0 },
    { label: 'Fail (0–49%)', minScore: 0, maxScore: 49.99, gpaPoint: 0.0 },
  ],
};

export class KaziDeskDatabase extends Dexie {
  notes!: Table<NoteRecord, string>;
  todos!: Table<TodoRecord, string>;
  reminders!: Table<ReminderRecord, string>;
  focusSessions!: Table<FocusSessionRecord, string>;
  semesters!: Table<SemesterRecord, string>;
  courses!: Table<CourseRecord, string>;
  gradingScales!: Table<GradingScaleRecord, string>;
  examDeadlines!: Table<ExamDeadlineRecord, string>;
  recentFiles!: Table<RecentFileRecord, string>;
  settings!: Table<SettingRecord, string>;
  vaultConfig!: Table<VaultConfigRecord, string>;
  vaultEntries!: Table<VaultEntryRecord, string>;
  safeDocuments!: Table<SafeDocumentRecord, string>;
  budgetTransactions!: Table<BudgetTransactionRecord, string>;
  timetableBlocks!: Table<TimetableBlockRecord, string>;
  citationProjects!: Table<CitationProjectRecord, string>;
  citations!: Table<CitationRecord, string>;
  flashcardDecks!: Table<FlashcardDeckRecord, string>;
  flashcards!: Table<FlashcardRecord, string>;
  flashcardDailyLogs!: Table<FlashcardDailyLogRecord, string>;
  invoices!: Table<InvoiceRecord, string>;
  businessProfile!: Table<BusinessProfileRecord, string>;
  audioRecordings!: Table<AudioRecordingRecord, string>;
  fxCache!: Table<FxCacheRecord, string>;
  ebooks!: Table<EbookRecord, string>;
  ebookFiles!: Table<EbookFileRecord, string>;
  ebookHighlights!: Table<EbookHighlightRecord, string>;
  ebookNotes!: Table<EbookNoteRecord, string>;
  readingSessions!: Table<ReadingSessionRecord, string>;

  constructor() {
    super('KaziDeskDB');
    this.version(1).stores({
      notes: 'id, folder, pinned, updatedAt',
      todos: 'id, completed, priority, dueDate, category, updatedAt',
      reminders: 'id, dueAt, status, repeat',
      focusSessions: 'id, mode, completedAt',
      semesters: 'id, order, createdAt',
      courses: 'id, semesterId, code, createdAt',
      gradingScales: 'id, type',
      examDeadlines: 'id, dueAt, type',
      recentFiles: 'id, toolId, processedAt',
      settings: 'key',
    });
    this.version(2).stores({
      notes: 'id, folder, pinned, updatedAt',
      todos: 'id, completed, priority, dueDate, category, updatedAt',
      reminders: 'id, dueAt, status, repeat',
      focusSessions: 'id, mode, completedAt',
      semesters: 'id, order, createdAt',
      courses: 'id, semesterId, code, createdAt',
      gradingScales: 'id, type',
      examDeadlines: 'id, dueAt, type',
      recentFiles: 'id, toolId, processedAt',
      settings: 'key',
      vaultConfig: 'id',
      vaultEntries: 'id, updatedAt',
      safeDocuments: 'id, expiryDate, updatedAt',
      budgetTransactions: 'id, type, currency, category, date, createdAt',
      timetableBlocks: 'id, dayOfWeek, startTime',
      citationProjects: 'id, createdAt',
      citations: 'id, projectId, type, createdAt',
      flashcardDecks: 'id, createdAt',
      flashcards: 'id, deckId, nextReviewAt',
      flashcardDailyLogs: 'date',
      invoices: 'id, number, status, issueDate, updatedAt',
      businessProfile: 'id',
      audioRecordings: 'id, createdAt',
      fxCache: 'id',
    });
    this.version(3).stores({
      notes: 'id, folder, pinned, updatedAt',
      todos: 'id, completed, priority, dueDate, category, updatedAt',
      reminders: 'id, dueAt, status, repeat',
      focusSessions: 'id, mode, completedAt',
      semesters: 'id, order, createdAt',
      courses: 'id, semesterId, code, createdAt',
      gradingScales: 'id, type',
      examDeadlines: 'id, dueAt, type',
      recentFiles: 'id, toolId, processedAt',
      settings: 'key',
      vaultConfig: 'id',
      vaultEntries: 'id, updatedAt',
      safeDocuments: 'id, expiryDate, updatedAt',
      budgetTransactions: 'id, type, currency, category, date, createdAt',
      timetableBlocks: 'id, dayOfWeek, startTime',
      citationProjects: 'id, createdAt',
      citations: 'id, projectId, type, createdAt',
      flashcardDecks: 'id, createdAt',
      flashcards: 'id, deckId, nextReviewAt',
      flashcardDailyLogs: 'date',
      invoices: 'id, number, status, issueDate, updatedAt',
      businessProfile: 'id',
      audioRecordings: 'id, createdAt',
      fxCache: 'id',
      ebooks: 'id, status, lastReadAt, addedAt',
      ebookFiles: 'id',
      ebookHighlights: 'id, ebookId, pageNumber, createdAt',
      ebookNotes: 'id, ebookId, pageNumber, createdAt',
      readingSessions: 'id, ebookId, startedAt, dateKey',
    });
  }
}

export const db = new KaziDeskDatabase();

let initPromise: Promise<void> | null = null;

export async function ensureDbInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const existingScales = await db.gradingScales.count();
      if (existingScales === 0) {
        await db.gradingScales.bulkPut([DEFAULT_4_0_SCALE, DEFAULT_PERCENT_SCALE]);
      }
      const existingProjects = await db.citationProjects.count();
      if (existingProjects === 0) {
        await db.citationProjects.put({
          id: 'default-project',
          name: 'General Research',
          createdAt: Date.now(),
        });
      }
      const existingProfile = await db.businessProfile.get('default');
      if (!existingProfile) {
        await db.businessProfile.put({
          id: 'default',
          name: 'My Business',
          email: '',
          phone: '',
          address: '',
          logoDataUrl: null,
          defaultTaxPercent: 0,
          invoicePrefix: 'INV-',
          nextNumber: 1001,
        });
      }
      const defaults: Array<[string, unknown]> = [
        ['theme', 'light'],
        ['language', 'en'],
        ['currency', 'USD'],
        ['focusWorkMinutes', 25],
        ['focusShortBreakMinutes', 5],
        ['focusLongBreakMinutes', 15],
        ['activeScaleId', 'scale-4-0'],
      ];
      for (const [key, value] of defaults) {
        const existing = await db.settings.get(key);
        if (!existing) {
          await db.settings.put({ key, value });
        }
      }
    })();
  }
  return initPromise;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  await ensureDbInitialized();
  const row = await db.settings.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

export async function recordRecentFile(
  name: string,
  toolId: string,
  toolName: string,
  sizeBytes: number,
): Promise<void> {
  try {
    await db.recentFiles.put({
      id: crypto.randomUUID(),
      name,
      toolId,
      toolName,
      sizeBytes,
      processedAt: Date.now(),
    });
    const all = await db.recentFiles.orderBy('processedAt').reverse().toArray();
    if (all.length > 20) {
      const staleIds = all.slice(20).map((r) => r.id);
      await db.recentFiles.bulkDelete(staleIds);
    }
  } catch {
    // Non-blocking recent file log
  }
}

export async function clearAllLocalData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear();
    }
  });
  initPromise = null;
  await ensureDbInitialized();
}
