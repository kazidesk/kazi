import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  BookMarked,
  Check,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Moon,
  NotebookPen,
  Search,
  Settings,
  Share2,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useOnlineStatus } from '../lib/pwa';
import { SIDEBAR_CATEGORIES, TOOLS_REGISTRY } from '../lib/toolsRegistry';
import { db, type ThemeMode } from '../store/db';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface AppLayoutProps {
  theme: ThemeMode;
  isDarkResolved: boolean;
  onToggleTheme: () => void;
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  isDarkResolved,
  onToggleTheme,
  children,
}) => {
  const { t } = useI18n();
  const isOnline = useOnlineStatus();
  const location = useLocation();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const handleSharePlatform = async () => {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: document.title || 'KaziDesk.com',
          text: 'Free, no-login, 100% serverless web toolkit on KaziDesk.com',
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall through to clipboard copy
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const notes = useLiveQuery(() => db.notes.toArray(), [], []);
  const todos = useLiveQuery(() => db.todos.toArray(), [], []);
  const reminders = useLiveQuery(() => db.reminders.toArray(), [], []);
  const courses = useLiveQuery(() => db.courses.toArray(), [], []);
  const ebooks = useLiveQuery(() => db.ebooks.toArray(), [], []);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileNavOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  // Global Cmd/Ctrl+K shortcut to focus search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const matchedTools = TOOLS_REGISTRY.filter(
      (tool) =>
        tool.name.toLowerCase().includes(q) ||
        tool.shortDesc.toLowerCase().includes(q) ||
        tool.keywords.some((k) => k.includes(q)),
    ).slice(0, 6);

    const matchedNotes = notes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.contentText.toLowerCase().includes(q) ||
          n.tags.some((tag) => tag.toLowerCase().includes(q)),
      )
      .slice(0, 4);

    const matchedTodos = todos
      .filter((td) => td.title.toLowerCase().includes(q) || td.category.toLowerCase().includes(q))
      .slice(0, 4);

    const matchedReminders = reminders
      .filter((r) => r.title.toLowerCase().includes(q) || r.notes.toLowerCase().includes(q))
      .slice(0, 3);

    const matchedCourses = courses
      .filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q))
      .slice(0, 3);

    const matchedEbooks = ebooks
      .filter((b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q))
      .slice(0, 3);

    return {
      matchedTools,
      matchedNotes,
      matchedTodos,
      matchedReminders,
      matchedCourses,
      matchedEbooks,
      total:
        matchedTools.length +
        matchedNotes.length +
        matchedTodos.length +
        matchedReminders.length +
        matchedCourses.length +
        matchedEbooks.length,
    };
  }, [searchQuery, notes, todos, reminders, courses, ebooks]);

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800">
        <Link
          to="/"
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100"
        >
          <BrandLogo size={26} />
          <span>{t('appName')}</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav
        aria-label="Primary Sidebar"
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
      >
        <div>
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
              }`
            }
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span className="truncate">{t('dashboard')}</span>
          </NavLink>
        </div>

        {SIDEBAR_CATEGORIES.map((cat) => {
          const catTools = TOOLS_REGISTRY.filter((tool) => tool.category === cat.id);
          return (
            <div key={cat.id} className="space-y-1">
              <p className="px-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t(cat.labelKey)}
              </p>
              <ul className="space-y-0.5">
                {catTools.map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <li key={tool.id}>
                      <NavLink
                        to={tool.path}
                        className={({ isActive }) =>
                          `flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                              : tool.status === 'ready'
                                ? 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800/70'
                                : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800/70'
                          }`
                        }
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{tool.name}</span>
                        </span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              isActive
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
            }`
          }
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span className="truncate">{t('catSettings')}</span>
        </NavLink>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[260px] shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:gap-4 sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/" className="shrink-0 lg:hidden" aria-label="KaziDesk Home">
              <BrandLogo size={26} />
            </Link>

            {/* Global Search across Tools + Notes + Todos + Reminders + Courses */}
            <div ref={searchBoxRef} className="relative w-full max-w-md">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                ref={searchRef}
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder={t('searchPlaceholder')}
                aria-label="Global search"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-12 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
              />
              <span className="pointer-events-none absolute right-2.5 top-1.5 hidden rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 sm:inline dark:border-slate-700">
                ⌘K
              </span>

              {searchOpen && searchResults && (
                <div className="absolute left-0 right-0 top-10 z-50 max-h-[420px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {searchResults.total === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      {t('noResults')}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {searchResults.matchedTools.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                            Tools
                          </p>
                          {searchResults.matchedTools.map((tool) => {
                            const Icon = tool.icon;
                            return (
                              <button
                                key={tool.id}
                                type="button"
                                onClick={() => {
                                  navigate(tool.path);
                                  setSearchOpen(false);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <Icon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                                    {tool.name}
                                  </p>
                                  <p className="truncate text-xs text-slate-500">
                                    {tool.shortDesc}
                                  </p>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {searchResults.matchedNotes.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                            Notes
                          </p>
                          {searchResults.matchedNotes.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => {
                                navigate('/records/notes');
                                setSearchOpen(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <NotebookPen className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">{n.title || 'Untitled Note'}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.matchedTodos.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                            To-Dos
                          </p>
                          {searchResults.matchedTodos.map((td) => (
                            <button
                              key={td.id}
                              type="button"
                              onClick={() => {
                                navigate('/records/notes');
                                setSearchOpen(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">{td.title}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.matchedReminders.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                            Reminders
                          </p>
                          {searchResults.matchedReminders.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                navigate('/planning/reminders');
                                setSearchOpen(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Bell className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">{r.title}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.matchedCourses.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                            Courses
                          </p>
                          {searchResults.matchedCourses.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                navigate('/records/gpa');
                                setSearchOpen(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <GraduationCap className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">
                                {c.code} — {c.name}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.matchedEbooks.length > 0 && (
                        <div>
                          <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                            Kandle Books
                          </p>
                          {searchResults.matchedEbooks.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => {
                                navigate('/precision/kandle');
                                setSearchOpen(false);
                              }}
                              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <BookMarked className="h-4 w-4 shrink-0 text-slate-400" />
                              <span className="truncate">
                                {b.title} — {b.currentPage}/{b.totalPages}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleSharePlatform()}
              aria-label="Share KaziDesk.com link"
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border border-slate-200 px-2.5 sm:px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {linkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Link copied</span>
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Share</span>
                </>
              )}
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDarkResolved ? t('themeLight') : t('themeDark')}
              title={isDarkResolved ? t('themeLight') : t('themeDark')}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isDarkResolved ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Offline Banner */}
        {!isOnline && (
          <div className="flex items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>{t('offlineBanner')}</span>
          </div>
        )}

        {/* Viewport */}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>

        {/* Quiet Community Footer */}
        <footer className="border-t border-slate-200 px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8 dark:border-slate-800 dark:text-slate-400">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <span>
              KaziDesk.com · Free · No Login · Your Files Stay on Your Device
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/files/pdf" className="hover:text-slate-900 dark:hover:text-slate-200">
                PDF Studio
              </Link>
              <Link to="/precision/kandle" className="hover:text-slate-900 dark:hover:text-slate-200">
                Kandle Reader
              </Link>
              <Link to="/records/vault" className="hover:text-slate-900 dark:hover:text-slate-200">
                Password Vault
              </Link>
              <Link to="/settings" className="hover:text-slate-900 dark:hover:text-slate-200">
                Backup &amp; Settings
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
