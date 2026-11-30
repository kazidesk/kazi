import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bold,
  Check,
  Download,
  Folder,
  Italic,
  List,
  ListOrdered,
  Pin,
  Plus,
  Search,
  Trash2,
  Underline,
} from 'lucide-react';
import { formatDateTime, formatShortDate, sanitizeRichHtml } from '../../lib/formatters';
import { platform } from '../../platform';
import { db, type NoteRecord, type TodoRecord } from '../../store/db';

type ActiveTab = 'notes' | 'todos';

export const NotesTodos: React.FC = () => {
  const [tab, setTab] = useState<ActiveTab>('notes');

  // Notes state
  const notes = useLiveQuery(
    () => db.notes.orderBy('updatedAt').reverse().toArray(),
    [],
    [],
  );
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [noteSearch, setNoteSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [tagInput, setTagInput] = useState('');
  const editorRef = useRef<HTMLDivElement | null>(null);

  // To-dos state
  const todos = useLiveQuery(
    () => db.todos.orderBy('updatedAt').reverse().toArray(),
    [],
    [],
  );
  const [todoTitle, setTodoTitle] = useState('');
  const [todoPriority, setTodoPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [todoDueDate, setTodoDueDate] = useState('');
  const [todoCategory, setTodoCategory] = useState('General');
  const [todoFilter, setTodoFilter] = useState<'all' | 'active' | 'completed' | 'overdue'>('all');

  const sortedNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return [...notes]
      .filter((n) => {
        if (folderFilter !== 'all' && n.folder !== folderFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.contentText.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, noteSearch, folderFilter]);

  const folders = useMemo(() => {
    const set = new Set<string>(['General']);
    notes.forEach((n) => {
      if (n.folder) set.add(n.folder);
    });
    return Array.from(set).sort();
  }, [notes]);

  const activeNote: NoteRecord | null = useMemo(
    () => notes.find((n) => n.id === selectedNoteId) ?? sortedNotes[0] ?? null,
    [notes, selectedNoteId, sortedNotes],
  );

  // Sync editor DOM when switching selected note
  useEffect(() => {
    if (!editorRef.current) return;
    const html = activeNote ? sanitizeRichHtml(activeNote.contentHtml) : '';
    if (editorRef.current.innerHTML !== html) {
      editorRef.current.innerHTML = html;
    }
  }, [activeNote?.id]);

  const createNote = async () => {
    const now = Date.now();
    const newNote: NoteRecord = {
      id: crypto.randomUUID(),
      title: 'Untitled Note',
      contentHtml: '',
      contentText: '',
      folder: folderFilter === 'all' ? 'General' : folderFilter,
      tags: [],
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.notes.put(newNote);
    setSelectedNoteId(newNote.id);
  };

  const updateActiveNote = async (patch: Partial<NoteRecord>) => {
    if (!activeNote) return;
    await db.notes.update(activeNote.id, {
      ...patch,
      updatedAt: Date.now(),
    });
  };

  const applyFormat = (cmd: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(cmd, false, value);
    const cleanHtml = sanitizeRichHtml(editorRef.current.innerHTML);
    const plain = editorRef.current.innerText || '';
    void updateActiveNote({ contentHtml: cleanHtml, contentText: plain });
  };

  const addTagToNote = async () => {
    if (!activeNote) return;
    const tag = tagInput.trim().replace(/^#/, '');
    if (!tag || activeNote.tags.includes(tag)) {
      setTagInput('');
      return;
    }
    await updateActiveNote({ tags: [...activeNote.tags, tag] });
    setTagInput('');
  };

  const exportNoteText = async () => {
    if (!activeNote) return;
    const content = `# ${activeNote.title}\nFolder: ${activeNote.folder}\nTags: ${activeNote.tags.join(', ')}\n\n${activeNote.contentText}`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const safeName = (activeNote.title || 'note').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await platform.fileSystem.saveBlob(blob, `${safeName}.txt`);
  };

  // To-Do Handlers
  const addTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoTitle.trim()) return;
    const now = Date.now();
    const item: TodoRecord = {
      id: crypto.randomUUID(),
      title: todoTitle.trim(),
      completed: false,
      priority: todoPriority,
      dueDate: todoDueDate || null,
      category: todoCategory.trim() || 'General',
      createdAt: now,
      updatedAt: now,
    };
    await db.todos.put(item);
    setTodoTitle('');
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  const filteredTodos = useMemo(() => {
    return todos.filter((t) => {
      if (todoFilter === 'active') return !t.completed;
      if (todoFilter === 'completed') return t.completed;
      if (todoFilter === 'overdue') return !t.completed && !!t.dueDate && t.dueDate < todayStr;
      return true;
    });
  }, [todos, todoFilter, todayStr]);

  const wordCount = activeNote?.contentText
    ? activeNote.contentText.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Notes &amp; To-Dos
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Rich-text notes organized by folders &amp; tags alongside prioritized tasks stored in IndexedDB.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('notes')}
            className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              tab === 'notes'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Notes ({notes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('todos')}
            className={`rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              tab === 'todos'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            To-Do List ({todos.filter((t) => !t.completed).length} open)
          </button>
        </div>
      </div>

      {tab === 'notes' ? (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Sidebar list of notes */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="space-y-3 border-b border-slate-200 p-4 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <select
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  aria-label="Filter by folder"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                >
                  <option value="all">All Folders</option>
                  {folders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={createNote}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Note
                </button>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  value={noteSearch}
                  onChange={(e) => setNoteSearch(e.target.value)}
                  placeholder="Filter notes or #tags..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
              {sortedNotes.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No notes yet. Click <strong>New Note</strong> to start writing.
                </div>
              ) : (
                sortedNotes.map((n) => {
                  const selected = activeNote?.id === n.id;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setSelectedNoteId(n.id)}
                      className={`w-full px-4 py-3 text-left transition-colors ${
                        selected
                          ? 'bg-blue-50/80 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {n.title || 'Untitled Note'}
                        </span>
                        {n.pinned && <Pin className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />}
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                        {n.contentText || 'Empty note'}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                        <span>{n.folder}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDateTime(n.updatedAt)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Note Editor */}
          <div className="flex flex-col rounded-xl border border-slate-200 bg-white lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            {activeNote ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
                  <input
                    type="text"
                    value={activeNote.title}
                    onChange={(e) => void updateActiveNote({ title: e.target.value })}
                    placeholder="Note title..."
                    aria-label="Note title"
                    className="min-w-[200px] flex-1 bg-transparent font-display text-lg font-semibold text-slate-900 focus:outline-none dark:text-slate-100"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void updateActiveNote({ pinned: !activeNote.pinned })}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                        activeNote.pinned
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                          : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                      }`}
                      title="Pin note"
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={exportNoteText}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      title="Export as .txt"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await db.notes.delete(activeNote.id);
                        setSelectedNoteId(null);
                      }}
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
                      title="Delete note"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Folder + Tags metadata bar */}
                <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-xs dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                    <Folder className="h-3.5 w-3.5" />
                    <input
                      type="text"
                      value={activeNote.folder}
                      onChange={(e) => void updateActiveNote({ folder: e.target.value })}
                      aria-label="Folder name"
                      className="w-28 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeNote.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() =>
                            void updateActiveNote({
                              tags: activeNote.tags.filter((t) => t !== tag),
                            })
                          }
                          className="text-slate-400 hover:text-red-600"
                          aria-label={`Remove tag ${tag}`}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void addTagToNote();
                        }
                      }}
                      placeholder="+ add tag"
                      className="w-24 bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none dark:text-slate-300"
                    />
                  </div>
                </div>

                {/* Rich Text Toolbar */}
                <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-4 py-2 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => applyFormat('bold')}
                    className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Bold"
                    aria-label="Bold"
                  >
                    <Bold className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('italic')}
                    className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Italic"
                    aria-label="Italic"
                  >
                    <Italic className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('underline')}
                    className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Underline"
                    aria-label="Underline"
                  >
                    <Underline className="h-4 w-4" />
                  </button>
                  <span className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                  <button
                    type="button"
                    onClick={() => applyFormat('formatBlock', '<h3>')}
                    className="rounded px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Heading
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('insertUnorderedList')}
                    className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Bullet list"
                    aria-label="Bullet list"
                  >
                    <List className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('insertOrderedList')}
                    className="rounded p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    title="Numbered list"
                    aria-label="Numbered list"
                  >
                    <ListOrdered className="h-4 w-4" />
                  </button>
                </div>

                {/* Editable body */}
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onInput={(e) => {
                    const target = e.currentTarget;
                    const cleanHtml = sanitizeRichHtml(target.innerHTML);
                    const plain = target.innerText || '';
                    void updateActiveNote({ contentHtml: cleanHtml, contentText: plain });
                  }}
                  className="min-h-[340px] flex-1 p-5 text-sm leading-relaxed text-slate-800 focus:outline-none dark:text-slate-200 [&_h3]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                />

                <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-xs text-slate-400 tabular-nums dark:border-slate-800">
                  <span>{wordCount} words</span>
                  <span>Saved locally · {formatDateTime(activeNote.updatedAt)}</span>
                </div>
              </>
            ) : (
              <div className="flex min-h-[420px] flex-col items-center justify-center p-8 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Select a note or create a new one
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  All notes are stored privately in your browser&apos;s IndexedDB.
                </p>
                <button
                  type="button"
                  onClick={createNote}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
                >
                  <Plus className="h-4 w-4" />
                  Create First Note
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* To-Do List Tab */
        <div className="space-y-5">
          <form
            onSubmit={addTodo}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-12 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              type="text"
              value={todoTitle}
              onChange={(e) => setTodoTitle(e.target.value)}
              placeholder="Add a task or deadline..."
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-5 dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              value={todoPriority}
              onChange={(e) => setTodoPriority(e.target.value as typeof todoPriority)}
              aria-label="Priority"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </select>
            <input
              type="date"
              value={todoDueDate}
              onChange={(e) => setTodoDueDate(e.target.value)}
              aria-label="Due date"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              value={todoCategory}
              onChange={(e) => setTodoCategory(e.target.value)}
              placeholder="Category"
              aria-label="Category"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 sm:col-span-1"
            >
              Add
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
              {(['all', 'active', 'overdue', 'completed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTodoFilter(f)}
                  className={`rounded-md px-3 py-1 text-xs font-medium capitalize ${
                    todoFilter === f
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            {todos.some((t) => t.completed) && (
              <button
                type="button"
                onClick={async () => {
                  const doneIds = todos.filter((t) => t.completed).map((t) => t.id);
                  await db.todos.bulkDelete(doneIds);
                }}
                className="text-xs font-medium text-slate-500 hover:text-red-600 dark:text-slate-400"
              >
                Clear Completed
              </button>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {filteredTodos.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No tasks match this filter.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTodos.map((todo) => {
                  const isOverdue = !todo.completed && !!todo.dueDate && todo.dueDate < todayStr;
                  return (
                    <li
                      key={todo.id}
                      className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            void db.todos.update(todo.id, {
                              completed: !todo.completed,
                              updatedAt: Date.now(),
                            })
                          }
                          aria-label={`Mark ${todo.title} as ${todo.completed ? 'incomplete' : 'complete'}`}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                            todo.completed
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-slate-300 hover:border-blue-600 dark:border-slate-600'
                          }`}
                        >
                          {todo.completed && <Check className="h-3.5 w-3.5" />}
                        </button>
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-medium ${
                              todo.completed
                                ? 'text-slate-400 line-through dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {todo.title}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span
                              className={
                                todo.priority === 'high'
                                  ? 'font-medium text-red-600 dark:text-red-400'
                                  : todo.priority === 'medium'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : ''
                              }
                            >
                              {todo.priority === 'high'
                                ? 'High priority'
                                : todo.priority === 'medium'
                                  ? 'Medium priority'
                                  : 'Low priority'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{todo.category}</span>
                            {todo.dueDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`tabular-nums ${
                                    isOverdue ? 'font-medium text-red-600 dark:text-red-400' : ''
                                  }`}
                                >
                                  {isOverdue ? 'Overdue: ' : 'Due '}
                                  {formatShortDate(todo.dueDate)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void db.todos.delete(todo.id)}
                        aria-label={`Delete ${todo.title}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
