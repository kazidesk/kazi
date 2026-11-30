import React, { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Copy, Download, Plus, Trash2 } from 'lucide-react';
import { platform } from '../../platform';
import { db, type CitationRecord } from '../../store/db';

type CitationStyle = 'apa7' | 'ieee' | 'harvard';

function formatCitation(c: CitationRecord, style: CitationStyle, index: number): string {
  const authors = c.authors.trim() || 'Unknown Author';
  const year = c.year.trim() || 'n.d.';
  const title = c.title.trim() || 'Untitled';
  const source = c.source.trim();
  const volIssue = c.volume ? (c.issue ? `${c.volume}(${c.issue})` : c.volume) : '';
  const pages = c.pages ? `, ${c.pages}` : '';
  const link = c.doi ? `https://doi.org/${c.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : c.url;

  if (style === 'apa7') {
    if (c.type === 'book') {
      return `${authors} (${year}). ${title}. ${c.publisher || source}${link ? `. ${link}` : '.'}`;
    }
    if (c.type === 'article') {
      return `${authors} (${year}). ${title}. ${source}${volIssue ? `, ${volIssue}` : ''}${pages}.${link ? ` ${link}` : ''}`;
    }
    if (c.type === 'website') {
      return `${authors} (${year}). ${title}. ${source}${link ? `. ${link}` : '.'}`;
    }
    return `${authors} (${year}). ${title} [Report]. ${c.publisher || source}${link ? `. ${link}` : '.'}`;
  }

  if (style === 'ieee') {
    const num = `[${index + 1}]`;
    if (c.type === 'book') {
      return `${num} ${authors}, ${title}. ${c.publisher || source}, ${year}.`;
    }
    if (c.type === 'article') {
      return `${num} ${authors}, "${title}," ${source}${c.volume ? `, vol. ${c.volume}` : ''}${c.issue ? `, no. ${c.issue}` : ''}${c.pages ? `, pp. ${c.pages}` : ''}, ${year}.${link ? ` [Online]. Available: ${link}` : ''}`;
    }
    if (c.type === 'website') {
      return `${num} ${authors}, "${title}," ${source}, ${year}.${link ? ` [Online]. Available: ${link}` : ''}${c.accessedDate ? ` [Accessed: ${c.accessedDate}].` : ''}`;
    }
    return `${num} ${authors}, "${title}," ${c.publisher || source}, Rep., ${year}.`;
  }

  // Harvard
  if (c.type === 'book') {
    return `${authors} (${year}) ${title}. ${c.publisher || source}.`;
  }
  if (c.type === 'article') {
    return `${authors} (${year}) '${title}', ${source}${volIssue ? `, ${volIssue}` : ''}${c.pages ? `, pp. ${c.pages}` : ''}.${link ? ` Available at: ${link}.` : ''}`;
  }
  if (c.type === 'website') {
    return `${authors} (${year}) ${title}. Available at: ${link || source}${c.accessedDate ? ` (Accessed: ${c.accessedDate})` : ''}.`;
  }
  return `${authors} (${year}) ${title}. ${c.publisher || source}.`;
}

export const CitationManager: React.FC = () => {
  const projects = useLiveQuery(() => db.citationProjects.orderBy('createdAt').toArray(), [], []);
  const allCitations = useLiveQuery(() => db.citations.orderBy('createdAt').toArray(), [], []);

  const [projectId, setProjectId] = useState('default-project');
  const [newProjectName, setNewProjectName] = useState('');
  const [style, setStyle] = useState<CitationStyle>('apa7');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Source fields
  const [type, setType] = useState<CitationRecord['type']>('article');
  const [authors, setAuthors] = useState('');
  const [title, setTitle] = useState('');
  const [year, setYear] = useState('2025');
  const [source, setSource] = useState('');
  const [volume, setVolume] = useState('');
  const [issue, setIssue] = useState('');
  const [pages, setPages] = useState('');
  const [publisher, setPublisher] = useState('');
  const [url, setUrl] = useState('');
  const [doi, setDoi] = useState('');
  const [accessedDate, setAccessedDate] = useState('');

  useEffect(() => {
    if (projects.length > 0 && !projects.some((p) => p.id === projectId)) {
      setProjectId(projects[0].id);
    }
  }, [projects, projectId]);

  const projectCitations = useMemo(
    () => allCitations.filter((c) => c.projectId === projectId),
    [allCitations, projectId],
  );

  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    const id = crypto.randomUUID();
    await db.citationProjects.put({ id, name: newProjectName.trim(), createdAt: Date.now() });
    setProjectId(id);
    setNewProjectName('');
  };

  const addCitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !authors.trim()) return;
    await db.citations.put({
      id: crypto.randomUUID(),
      projectId,
      type,
      authors: authors.trim(),
      title: title.trim(),
      year: year.trim(),
      source: source.trim(),
      volume: volume.trim(),
      issue: issue.trim(),
      pages: pages.trim(),
      publisher: publisher.trim(),
      url: url.trim(),
      doi: doi.trim(),
      accessedDate: accessedDate.trim(),
      createdAt: Date.now(),
    });
    setAuthors('');
    setTitle('');
    setSource('');
    setVolume('');
    setIssue('');
    setPages('');
    setPublisher('');
    setUrl('');
    setDoi('');
  };

  const exportTxt = async () => {
    const lines = projectCitations.map((c, idx) => formatCitation(c, style, idx));
    const blob = new Blob([lines.join('\n\n')], { type: 'text/plain;charset=utf-8' });
    await platform.fileSystem.saveBlob(blob, `bibliography-${style}.txt`);
  };

  const exportDocx = async () => {
    const { Document, HeadingLevel, Packer, Paragraph } = await import('docx');
    const projName = projects.find((p) => p.id === projectId)?.name ?? 'Bibliography';
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: `${projName} — References (${style.toUpperCase()})`,
              heading: HeadingLevel.HEADING_1,
            }),
            ...projectCitations.map(
              (c, idx) =>
                new Paragraph({
                  text: formatCitation(c, style, idx),
                  spacing: { after: 180 },
                }),
            ),
          ],
        },
      ],
    });
    const blob = await Packer.toBlob(doc);
    await platform.fileSystem.saveBlob(blob, `bibliography-${style}.docx`);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Citation Manager
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Format books, articles, websites, and reports in APA 7, IEEE, or Harvard and export as .docx or .txt.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label="Select project"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value as CitationStyle)}
            aria-label="Citation style"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="apa7">APA 7th Edition</option>
            <option value="ieee">IEEE</option>
            <option value="harvard">Harvard</option>
          </select>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: New Project + Add Source */}
        <div className="space-y-5 lg:col-span-5">
          <form onSubmit={addProject} className="flex gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="New project name..."
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
            >
              Add Project
            </button>
          </form>

          <form
            onSubmit={addCitation}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Add Source
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Source Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as CitationRecord['type'])}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="article">Journal Article</option>
                  <option value="book">Book</option>
                  <option value="website">Website</option>
                  <option value="report">Report</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Year
                </label>
                <input
                  type="text"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Author(s)
              </label>
              <input
                type="text"
                required
                value={authors}
                onChange={(e) => setAuthors(e.target.value)}
                placeholder="e.g. Mugisha, A. & Uwimana, C."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Article, book, or page title"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {type === 'book' ? 'Publisher' : type === 'website' ? 'Site Name' : 'Journal / Organization'}
              </label>
              <input
                type="text"
                value={type === 'book' ? publisher : source}
                onChange={(e) => (type === 'book' ? setPublisher(e.target.value) : setSource(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {type === 'article' && (
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={volume}
                  onChange={(e) => setVolume(e.target.value)}
                  placeholder="Vol."
                  className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={issue}
                  onChange={(e) => setIssue(e.target.value)}
                  placeholder="Issue"
                  className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={pages}
                  onChange={(e) => setPages(e.target.value)}
                  placeholder="Pages (12-24)"
                  className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={doi}
                onChange={(e) => setDoi(e.target.value)}
                placeholder="DOI (optional)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="URL (optional)"
                className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {type === 'website' && (
              <input
                type="text"
                value={accessedDate}
                onChange={(e) => setAccessedDate(e.target.value)}
                placeholder="Accessed date (e.g. Nov 27, 2026)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              Add to Bibliography
            </button>
          </form>
        </div>

        {/* Right: Formatted Bibliography */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Formatted References ({projectCitations.length})
            </h2>
            {projectCitations.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={exportTxt}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  .TXT
                </button>
                <button
                  type="button"
                  onClick={exportDocx}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .DOCX
                </button>
              </div>
            )}
          </div>

          {projectCitations.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              Add sources on the left to build your bibliography.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {projectCitations.map((c, idx) => {
                const formatted = formatCitation(c, style, idx);
                return (
                  <li key={c.id} className="flex items-start justify-between gap-3 p-4">
                    <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                      {formatted}
                    </p>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(formatted);
                          setCopiedId(c.id);
                          setTimeout(() => setCopiedId(null), 1500);
                        }}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        aria-label="Copy citation"
                      >
                        {copiedId === c.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void db.citations.delete(c.id)}
                        className="rounded p-1.5 text-slate-400 hover:text-red-600"
                        aria-label="Delete citation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
