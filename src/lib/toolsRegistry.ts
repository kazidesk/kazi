import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight,
  Bell,
  BookMarked,
  BookOpen,
  Calculator,
  CalendarClock,
  CalendarDays,
  Camera,
  CopyCheck,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderSync,
  FolderTree,
  GraduationCap,
  HardDriveDownload,
  KeyRound,
  Layers,
  Mic,
  NotebookPen,
  Receipt,
  Repeat,
  Ruler,
  ScanText,
  Scissors,
  ShieldCheck,
  Timer,
  Video,
  Wallet,
} from 'lucide-react';

export type CategoryId =
  | 'files'
  | 'capture'
  | 'planning'
  | 'records'
  | 'precision'
  | 'settings';

export interface ToolDefinition {
  id: string;
  name: string;
  shortDesc: string;
  category: CategoryId;
  path: string;
  icon: LucideIcon;
  status: 'ready' | 'coming-soon';
  desktopEnhanced?: boolean;
  keywords: string[];
  plannedFeatures?: string[];
}

export interface CategoryGroup {
  id: CategoryId;
  labelKey: string;
  defaultLabel: string;
}

export const SIDEBAR_CATEGORIES: CategoryGroup[] = [
  { id: 'files', labelKey: 'catFileTools', defaultLabel: 'File Tools' },
  { id: 'capture', labelKey: 'catCapture', defaultLabel: 'Capture' },
  { id: 'planning', labelKey: 'catTimePlanning', defaultLabel: 'Time & Planning' },
  { id: 'records', labelKey: 'catPersonalRecords', defaultLabel: 'Personal Records' },
  { id: 'precision', labelKey: 'catPrecisionTools', defaultLabel: 'Precision Tools' },
];

export const TOOLS_REGISTRY: ToolDefinition[] = [
  // 1. File Tools
  {
    id: 'pdf-studio',
    name: 'PDF Studio',
    shortDesc: 'Merge, split, compress, rotate, reorder, watermark, number, sign & fill PDFs.',
    category: 'files',
    path: '/files/pdf',
    icon: FileText,
    status: 'ready',
    keywords: ['pdf', 'merge', 'split', 'compress', 'rotate', 'reorder', 'watermark', 'sign', 'form', 'page numbers'],
  },
  {
    id: 'image-compressor',
    name: 'Image Compressor',
    shortDesc: 'Batch resize & compress images with WhatsApp, Email, Passport & Web presets.',
    category: 'files',
    path: '/files/image-compressor',
    icon: FileImage,
    status: 'ready',
    keywords: ['image', 'compress', 'resize', 'jpg', 'png', 'webp', 'whatsapp', 'passport', 'zip'],
  },
  {
    id: 'converters',
    name: 'Format Converters',
    shortDesc: 'Convert Images ↔ PDF, Word (.docx) → PDF/HTML, Excel/CSV, and Markdown → PDF.',
    category: 'files',
    path: '/files/converters',
    icon: ArrowLeftRight,
    status: 'ready',
    keywords: ['convert', 'docx', 'word', 'excel', 'csv', 'markdown', 'pdf', 'html'],
  },
  {
    id: 'batch-renamer',
    name: 'Batch Renamer',
    shortDesc: 'Rename files with prefix, suffix, numbering, dates, find/replace & case rules.',
    category: 'files',
    path: '/files/batch-renamer',
    icon: FileSpreadsheet,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['rename', 'batch', 'prefix', 'suffix', 'numbering', 'zip'],
  },
  {
    id: 'folder-organizer',
    name: 'Folder Organizer',
    shortDesc: 'Sort messy folders into subfolders by file type or date with preview.',
    category: 'files',
    path: '/files/folder-organizer',
    icon: FolderTree,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['folder', 'organize', 'sort', 'documents', 'images', 'archives'],
  },
  {
    id: 'duplicate-finder',
    name: 'Duplicate Finder',
    shortDesc: 'Hash files locally with SHA-256 to spot exact duplicates and reclaim space.',
    category: 'files',
    path: '/files/duplicate-finder',
    icon: CopyCheck,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['duplicate', 'sha256', 'hash', 'cleanup', 'storage'],
  },

  // 2. Capture
  {
    id: 'document-scanner',
    name: 'Document Scanner',
    shortDesc: 'Capture via camera or photo, crop corners, auto-enhance & export multi-page PDF.',
    category: 'capture',
    path: '/capture/scanner',
    icon: Camera,
    status: 'ready',
    keywords: ['scan', 'camera', 'crop', 'document', 'pdf', 'contrast'],
  },
  {
    id: 'ocr-extractor',
    name: 'OCR Text Extractor',
    shortDesc: 'Extract searchable English & French text from images offline via tesseract.js.',
    category: 'capture',
    path: '/capture/ocr',
    icon: ScanText,
    status: 'ready',
    keywords: ['ocr', 'text', 'image', 'tesseract', 'french', 'english'],
  },
  {
    id: 'screen-recorder',
    name: 'Screen Recorder',
    shortDesc: 'Record screen or window with smart cursor auto-zoom, mic audio, pause/resume & WebM export.',
    category: 'capture',
    path: '/capture/screen-recorder',
    icon: Video,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['screen', 'record', 'video', 'webm', 'microphone', 'zoom', 'cursor'],
  },
  {
    id: 'audio-recorder',
    name: 'Audio Recorder',
    shortDesc: 'Record lectures or meetings with live timestamped bookmarks & jump-to playback.',
    category: 'capture',
    path: '/capture/audio-recorder',
    icon: Mic,
    status: 'ready',
    keywords: ['audio', 'voice', 'lecture', 'meeting', 'bookmarks', 'recorder'],
  },
  {
    id: 'screenshot-annotator',
    name: 'Screenshot Annotator',
    shortDesc: 'Capture screen and annotate with arrows, boxes, text, highlights & blur.',
    category: 'capture',
    path: '/capture/screenshot',
    icon: Scissors,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['screenshot', 'annotate', 'blur', 'arrow', 'highlight', 'png'],
  },

  // 3. Time & Planning
  {
    id: 'reminders',
    name: 'Reminders & Alarms',
    shortDesc: 'Schedule reminders with browser notifications, repeat intervals & snooze.',
    category: 'planning',
    path: '/planning/reminders',
    icon: Bell,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['reminder', 'alarm', 'notification', 'snooze', 'repeat'],
  },
  {
    id: 'focus-timer',
    name: 'Focus Timer',
    shortDesc: 'Customizable Pomodoro timer with session logs and 7-day focus stats chart.',
    category: 'planning',
    path: '/planning/focus-timer',
    icon: Timer,
    status: 'ready',
    keywords: ['focus', 'pomodoro', 'timer', 'study', 'break', 'stats'],
  },
  {
    id: 'timetable',
    name: 'Weekly Timetable',
    shortDesc: 'Colour-coded weekly class and work schedule grid stored offline.',
    category: 'planning',
    path: '/planning/timetable',
    icon: CalendarDays,
    status: 'ready',
    keywords: ['timetable', 'schedule', 'classes', 'week', 'calendar'],
  },
  {
    id: 'exam-planner',
    name: 'Exam & Deadline Planner',
    shortDesc: 'Track upcoming exams and milestones with live dashboard countdowns.',
    category: 'planning',
    path: '/planning/exams',
    icon: CalendarClock,
    status: 'ready',
    keywords: ['exam', 'deadline', 'countdown', 'planner', 'study'],
  },
  {
    id: 'folder-backup',
    name: 'Folder Backup',
    shortDesc: 'Copy new or modified files from source folders to a backup destination.',
    category: 'planning',
    path: '/planning/backup',
    icon: FolderSync,
    status: 'ready',
    desktopEnhanced: true,
    keywords: ['backup', 'sync', 'folder', 'copy', 'mirror'],
  },

  // 4. Personal Records
  {
    id: 'notes-todos',
    name: 'Notes & To-Dos',
    shortDesc: 'Rich-text notes with folders & tags alongside prioritized to-do lists.',
    category: 'records',
    path: '/records/notes',
    icon: NotebookPen,
    status: 'ready',
    keywords: ['notes', 'todo', 'tasks', 'rich text', 'tags', 'folders', 'checklist'],
  },
  {
    id: 'gpa-tracker',
    name: 'Grades & GPA Tracker',
    shortDesc: 'Track semesters, credits, and cumulative GPA with 4.0, % & custom scales.',
    category: 'records',
    path: '/records/gpa',
    icon: GraduationCap,
    status: 'ready',
    keywords: ['gpa', 'grades', 'semester', 'credits', 'scale', 'courses', 'academic'],
  },
  {
    id: 'password-vault',
    name: 'Password Vault',
    shortDesc: 'AES-GCM encrypted credential vault with PBKDF2 key derivation & auto-lock.',
    category: 'records',
    path: '/records/vault',
    icon: KeyRound,
    status: 'ready',
    keywords: ['password', 'vault', 'encrypt', 'aes', 'pbkdf2', 'generator'],
  },
  {
    id: 'budget-tracker',
    name: 'Budget & Expenses',
    shortDesc: 'Track income/expenses in all world currencies with monthly bar & pie charts.',
    category: 'records',
    path: '/records/budget',
    icon: Wallet,
    status: 'ready',
    keywords: ['budget', 'expense', 'income', 'currency', 'rwf', 'usd', 'eur', 'kes', 'ugx', 'zar'],
  },
  {
    id: 'document-safe',
    name: 'Document Safe',
    shortDesc: 'Encrypted storage for IDs, certificates & receipts with expiry alerts.',
    category: 'records',
    path: '/records/doc-safe',
    icon: ShieldCheck,
    status: 'ready',
    keywords: ['safe', 'id', 'passport', 'certificate', 'receipt', 'expiry', 'encrypted'],
  },

  // 5. Precision Tools
  {
    id: 'calculators',
    name: 'Calculators',
    shortDesc: 'Scientific, GPA, loan amortisation, percentage & offline-cached world currency converter.',
    category: 'precision',
    path: '/precision/calculators',
    icon: Calculator,
    status: 'ready',
    keywords: ['calculator', 'scientific', 'loan', 'interest', 'amortisation', 'currency', 'percentage'],
  },
  {
    id: 'unit-converter',
    name: 'Unit Converter',
    shortDesc: 'Instant conversions for length, mass, area, volume, temp, speed, data & energy.',
    category: 'precision',
    path: '/precision/units',
    icon: Ruler,
    status: 'ready',
    keywords: ['unit', 'convert', 'length', 'mass', 'temperature', 'kwh', 'watts', 'data'],
  },
  {
    id: 'citation-manager',
    name: 'Citation Manager',
    shortDesc: 'Format books, articles, websites & reports in APA 7, IEEE & Harvard styles.',
    category: 'precision',
    path: '/precision/citations',
    icon: BookOpen,
    status: 'ready',
    keywords: ['citation', 'bibliography', 'apa', 'ieee', 'harvard', 'docx'],
  },
  {
    id: 'flashcards',
    name: 'Flashcards (SM-2)',
    shortDesc: 'Spaced-repetition study decks using the SM-2 algorithm & CSV import.',
    category: 'precision',
    path: '/precision/flashcards',
    icon: Layers,
    status: 'ready',
    keywords: ['flashcards', 'spaced repetition', 'sm2', 'study', 'csv'],
  },
  {
    id: 'invoices',
    name: 'Invoices & Receipts',
    shortDesc: 'Create branded invoices with tax, discounts, client records & PDF export.',
    category: 'precision',
    path: '/precision/invoices',
    icon: Receipt,
    status: 'ready',
    keywords: ['invoice', 'receipt', 'business', 'tax', 'pdf', 'client'],
  },
  {
    id: 'kandle-reader',
    name: 'Kandle Reader',
    shortDesc: 'Offline ebook reader tracking pages, reading time, pace, highlights & notes.',
    category: 'precision',
    path: '/precision/kandle',
    icon: BookMarked,
    status: 'ready',
    keywords: ['kandle', 'kindle', 'ebook', 'book', 'reader', 'epub', 'highlight', 'comments', 'notes', 'progress'],
  },
];

export const SETTINGS_NAV_ITEM = {
  id: 'settings',
  name: 'Settings & Backup',
  path: '/settings',
  icon: HardDriveDownload,
};

export const UTILITY_ICONS = {
  Repeat,
  FileArchive,
};
