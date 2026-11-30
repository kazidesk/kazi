import JSZip from 'jszip';
import { getPdfJs } from './pdfClient';
import type { EbookBlock, EbookChapterMarker, EbookPageData } from '../store/db';

export interface ParsedEbookResult {
  title: string;
  author: string;
  format: 'epub' | 'pdf' | 'txt' | 'md';
  totalPages: number;
  chapters: EbookChapterMarker[];
  pages?: EbookPageData[];
  pdfBlob?: Blob;
}

const WORDS_PER_PAGE = 260;

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function paginateBlocks(
  sections: Array<{ chapterTitle: string; blocks: EbookBlock[] }>,
): { pages: EbookPageData[]; chapters: EbookChapterMarker[] } {
  const pages: EbookPageData[] = [];
  const chapters: EbookChapterMarker[] = [];

  let currentBlocks: EbookBlock[] = [];
  let currentWords = 0;
  let activeChapter = sections[0]?.chapterTitle || 'Book Content';

  const flushPage = () => {
    if (currentBlocks.length === 0) return;
    pages.push({
      pageNumber: pages.length + 1,
      chapterTitle: activeChapter,
      blocks: currentBlocks,
    });
    currentBlocks = [];
    currentWords = 0;
  };

  for (const section of sections) {
    if (section.blocks.length === 0) continue;
    // Start a fresh page on a new chapter when current page already has content
    if (currentBlocks.length > 0) {
      flushPage();
    }
    activeChapter = section.chapterTitle || activeChapter;
    const startPage = pages.length + 1;
    chapters.push({
      title: activeChapter,
      startPage,
    });

    for (const block of section.blocks) {
      const words = countWords(block.text);
      if (currentBlocks.length > 0 && currentWords + words > WORDS_PER_PAGE) {
        flushPage();
      }
      currentBlocks.push(block);
      currentWords += words;
    }
  }
  flushPage();

  if (pages.length === 0) {
    pages.push({
      pageNumber: 1,
      chapterTitle: 'Page 1',
      blocks: [{ kind: 'paragraph', text: 'No readable text blocks were detected in this file.' }],
    });
  }

  return { pages, chapters };
}

function resolveZipPath(baseDir: string, href: string): string {
  const cleanHref = decodeURIComponent(href.split('#')[0]).replace(/^\.\//, '');
  if (!baseDir) return cleanHref;
  const baseParts = baseDir.split('/').filter(Boolean);
  const hrefParts = cleanHref.split('/').filter(Boolean);
  for (const part of hrefParts) {
    if (part === '..') baseParts.pop();
    else if (part !== '.') baseParts.push(part);
  }
  return baseParts.join('/');
}

function extractBlocksFromHtml(htmlText: string, fallbackChapterTitle: string): {
  chapterTitle: string;
  blocks: EbookBlock[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlText, 'text/html');
  doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());

  const titleEl = doc.querySelector('h1, h2, title');
  const chapterTitle = titleEl?.textContent?.replace(/\s+/g, ' ').trim() || fallbackChapterTitle;

  const blocks: EbookBlock[] = [];
  const semanticNodes = doc.body?.querySelectorAll('h1, h2, h3, h4, p, li, blockquote') ?? [];

  semanticNodes.forEach((node) => {
    // Avoid duplicating nested p inside li or blockquote
    if (node.tagName === 'P' && node.closest('li, blockquote')) return;
    const text = node.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    if (!text) return;

    const tag = node.tagName.toUpperCase();
    if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4') {
      blocks.push({ kind: 'heading', text });
    } else if (tag === 'BLOCKQUOTE') {
      blocks.push({ kind: 'quote', text });
    } else if (tag === 'LI') {
      blocks.push({ kind: 'paragraph', text: `• ${text}` });
    } else {
      blocks.push({ kind: 'paragraph', text });
    }
  });

  if (blocks.length === 0) {
    const rawBody = doc.body?.textContent?.replace(/\r/g, '') ?? '';
    rawBody
      .split(/\n{2,}/)
      .map((p) => p.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .forEach((p) => blocks.push({ kind: 'paragraph', text: p }));
  }

  return { chapterTitle, blocks };
}

async function parseEpubFile(file: File): Promise<ParsedEbookResult> {
  const zip = await JSZip.loadAsync(file);

  const containerXml = await zip.file('META-INF/container.xml')?.async('string');
  let opfPath = '';
  if (containerXml) {
    const parser = new DOMParser();
    const containerDoc = parser.parseFromString(containerXml, 'application/xml');
    opfPath =
      containerDoc.querySelector('rootfile')?.getAttribute('full-path')?.trim() ?? '';
  }

  if (!opfPath || !zip.file(opfPath)) {
    const fallbackOpf = Object.keys(zip.files).find((name) => name.toLowerCase().endsWith('.opf'));
    if (!fallbackOpf) {
      throw new Error('Could not find an OPF package descriptor inside this EPUB archive.');
    }
    opfPath = fallbackOpf;
  }

  const opfContent = await zip.file(opfPath)?.async('string');
  if (!opfContent) throw new Error('Unable to read EPUB package metadata.');

  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
  const opfDoc = new DOMParser().parseFromString(opfContent, 'application/xml');

  const rawTitle =
    opfDoc.getElementsByTagName('dc:title')[0]?.textContent?.trim() ||
    opfDoc.querySelector('title')?.textContent?.trim() ||
    file.name.replace(/\.epub$/i, '');
  const rawAuthor =
    opfDoc.getElementsByTagName('dc:creator')[0]?.textContent?.trim() ||
    opfDoc.querySelector('creator')?.textContent?.trim() ||
    'Unknown Author';

  const manifestMap = new Map<string, { href: string; mediaType: string }>();
  Array.from(opfDoc.querySelectorAll('manifest > item')).forEach((item) => {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    const mediaType = item.getAttribute('media-type') ?? '';
    if (id && href) {
      manifestMap.set(id, { href, mediaType });
    }
  });

  const spineIds = Array.from(opfDoc.querySelectorAll('spine > itemref'))
    .map((ref) => ref.getAttribute('idref'))
    .filter((id): id is string => Boolean(id));

  const sections: Array<{ chapterTitle: string; blocks: EbookBlock[] }> = [];

  for (let i = 0; i < spineIds.length; i++) {
    const entry = manifestMap.get(spineIds[i]);
    if (!entry) continue;
    const fullPath = resolveZipPath(opfDir, entry.href);
    const zipEntry = zip.file(fullPath) ?? zip.file(decodeURIComponent(fullPath));
    if (!zipEntry) continue;

    const html = await zipEntry.async('string');
    const parsed = extractBlocksFromHtml(html, `Section ${sections.length + 1}`);
    if (parsed.blocks.length > 0) {
      sections.push(parsed);
    }
  }

  if (sections.length === 0) {
    throw new Error('This EPUB appears to be DRM-protected or contains no readable text chapters.');
  }

  const { pages, chapters } = paginateBlocks(sections);
  return {
    title: rawTitle,
    author: rawAuthor,
    format: 'epub',
    totalPages: pages.length,
    chapters,
    pages,
  };
}

function parsePlainOrMarkdown(text: string, filename: string, isMarkdown: boolean): ParsedEbookResult {
  const cleanTitle = filename.replace(/\.(txt|md)$/i, '');
  const lines = text.replace(/\r/g, '').split('\n');
  const sections: Array<{ chapterTitle: string; blocks: EbookBlock[] }> = [];
  let currentChapter = cleanTitle;
  let currentBlocks: EbookBlock[] = [];
  let paragraphBuf: string[] = [];

  const flushParagraph = () => {
    if (paragraphBuf.length > 0) {
      currentBlocks.push({ kind: 'paragraph', text: paragraphBuf.join(' ').trim() });
      paragraphBuf = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushParagraph();
      continue;
    }
    if (isMarkdown && /^#{1,3}\s+/.test(line)) {
      flushParagraph();
      const heading = line.replace(/^#{1,3}\s+/, '').trim();
      if (line.startsWith('# ') && currentBlocks.length > 0) {
        sections.push({ chapterTitle: currentChapter, blocks: currentBlocks });
        currentChapter = heading;
        currentBlocks = [];
      }
      currentBlocks.push({ kind: 'heading', text: heading });
    } else if (isMarkdown && line.startsWith('> ')) {
      flushParagraph();
      currentBlocks.push({ kind: 'quote', text: line.slice(2).trim() });
    } else {
      paragraphBuf.push(line);
    }
  }
  flushParagraph();
  if (currentBlocks.length > 0) {
    sections.push({ chapterTitle: currentChapter, blocks: currentBlocks });
  }

  const { pages, chapters } = paginateBlocks(sections);
  return {
    title: cleanTitle,
    author: 'Local Document',
    format: isMarkdown ? 'md' : 'txt',
    totalPages: pages.length,
    chapters,
    pages,
  };
}

async function parsePdfEbook(file: File): Promise<ParsedEbookResult> {
  const pdfjs = await getPdfJs();
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: buffer.slice(0) });
  const pdf = await loadingTask.promise;

  let title = file.name.replace(/\.pdf$/i, '');
  let author = 'PDF Ebook';
  try {
    const meta = await pdf.getMetadata();
    const info = meta.info as Record<string, unknown> | undefined;
    if (info && typeof info.Title === 'string' && info.Title.trim()) {
      title = info.Title.trim();
    }
    if (info && typeof info.Author === 'string' && info.Author.trim()) {
      author = info.Author.trim();
    }
  } catch {
    // Metadata optional
  }

  const numPages = Math.max(1, pdf.numPages);
  await loadingTask.destroy();

  return {
    title,
    author,
    format: 'pdf',
    totalPages: numPages,
    chapters: [{ title: 'Page 1', startPage: 1 }],
    pdfBlob: new Blob([buffer], { type: 'application/pdf' }),
  };
}

export async function parseUploadedEbook(file: File): Promise<ParsedEbookResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.epub')) {
    return parseEpubFile(file);
  }
  if (lower.endsWith('.pdf')) {
    return parsePdfEbook(file);
  }
  if (lower.endsWith('.md')) {
    return parsePlainOrMarkdown(await file.text(), file.name, true);
  }
  if (lower.endsWith('.txt')) {
    return parsePlainOrMarkdown(await file.text(), file.name, false);
  }
  throw new Error('Unsupported format. Please upload an .epub, .pdf, .txt, or .md ebook.');
}
