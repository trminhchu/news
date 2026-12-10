import {
  articleSchema,
  categorySchema,
  editorSchema,
  type Article,
  type Category,
  type Editor,
} from '@news/shared';
import { bumpDataVersion } from '../cache.js';
import {
  ARTICLE_HEADERS,
  ARTICLES_SHEET,
  CATEGORIES_SHEET,
  EDITORS_SHEET,
  articleToRow,
  getSpreadsheet,
  readSheetRows,
  type SheetsDependencies,
} from './sheets.js';

function parseBoolean(value: string | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === 'true';
}

function parseTags(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
}

function parseArticleRecord(row: Record<string, string>): Article | null {
  const parsed = articleSchema.safeParse({
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    body: row.body,
    categorySlug: row.categorySlug,
    tags: parseTags(row.tags),
    coverUrl: row.coverUrl,
    coverAlt: row.coverAlt,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    embedUrl: row.embedUrl,
    authorName: row.authorName,
    status: row.status,
    featured: parseBoolean(row.featured),
    publishedAt: row.publishedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: Number.parseInt(row.version ?? '', 10),
  });
  return parsed.success ? parsed.data : null;
}

export function listAllArticles(deps?: SheetsDependencies): Article[] {
  const rows = readSheetRows(ARTICLES_SHEET, deps);
  const articles: Article[] = [];

  for (const row of rows) {
    const parsed = parseArticleRecord(row);
    if (parsed) {
      articles.push(parsed);
    }
  }

  return articles;
}

export function findArticleWithRow(
  id: string,
  deps?: SheetsDependencies,
): { article: Article; rowNumber: number } | null {
  const spreadsheet = getSpreadsheet(deps);
  const sheet = spreadsheet.getSheetByName(ARTICLES_SHEET);
  if (!sheet || sheet.getLastRow() <= 1) {
    return null;
  }

  const values = sheet.getDataRange().getValues();
  const headers = (values[0] ?? []).map((cell) => String(cell ?? '').trim());

  for (let r = 1; r < values.length; r += 1) {
    const rowValues = values[r] ?? [];
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c];
      if (header) {
        const cell = rowValues[c];
        record[header] =
          cell !== null &&
          typeof cell === 'object' &&
          typeof (cell as { toISOString?: unknown }).toISOString === 'function'
            ? (cell as { toISOString(): string }).toISOString()
            : String(cell ?? '');
      }
    }
    if ((record.id ?? '').trim() === id) {
      const article = parseArticleRecord(record);
      if (article) {
        return { article, rowNumber: r + 1 };
      }
    }
  }

  return null;
}

export function insertArticle(article: Article, deps?: SheetsDependencies): Article {
  const spreadsheet = getSpreadsheet(deps);
  const sheet = spreadsheet.getSheetByName(ARTICLES_SHEET);
  if (!sheet) {
    throw new Error(`Sheet "${ARTICLES_SHEET}" not found`);
  }
  const targetRow = Math.max(sheet.getLastRow() + 1, 2);
  const row = articleToRow(article);
  sheet.getRange(targetRow, 1, 1, ARTICLE_HEADERS.length).setNumberFormat('@');
  sheet.getRange(targetRow, 1, 1, ARTICLE_HEADERS.length).setValues([row]);
  bumpDataVersion({ properties: deps?.properties });
  return article;
}

export function updateArticleAtRow(
  rowNumber: number,
  article: Article,
  deps?: SheetsDependencies,
): Article {
  const spreadsheet = getSpreadsheet(deps);
  const sheet = spreadsheet.getSheetByName(ARTICLES_SHEET);
  if (!sheet) {
    throw new Error(`Sheet "${ARTICLES_SHEET}" not found`);
  }
  const row = articleToRow(article);
  sheet.getRange(rowNumber, 1, 1, ARTICLE_HEADERS.length).setNumberFormat('@');
  sheet.getRange(rowNumber, 1, 1, ARTICLE_HEADERS.length).setValues([row]);
  bumpDataVersion({ properties: deps?.properties });
  return article;
}

export function listCategories(deps?: SheetsDependencies): Category[] {
  const rows = readSheetRows(CATEGORIES_SHEET, deps);
  const categories: Category[] = [];

  for (const row of rows) {
    const parsed = categorySchema.safeParse({
      slug: row.slug,
      name: row.name,
      order: Number.parseInt(row.order ?? '', 10),
    });

    if (parsed.success) {
      categories.push(parsed.data);
    }
  }

  return categories.sort((a, b) => a.order - b.order);
}

export function listEditors(deps?: SheetsDependencies): Editor[] {
  const rows = readSheetRows(EDITORS_SHEET, deps);
  const editors: Editor[] = [];

  for (const row of rows) {
    const parsed = editorSchema.safeParse({
      email: row.email,
      name: row.name,
      role: row.role,
      active: parseBoolean(row.active),
    });

    if (parsed.success) {
      editors.push(parsed.data);
    }
  }

  return editors;
}
