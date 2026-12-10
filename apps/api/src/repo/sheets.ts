import { SEED_ARTICLES, SEED_CATEGORIES, type Article, type Category } from '@news/shared';
import { bumpDataVersion, type PropertyStore } from '../cache.js';

export const ARTICLES_SHEET = 'Articles';
export const CATEGORIES_SHEET = 'Categories';
export const EDITORS_SHEET = 'Editors';
export const SPREADSHEET_ID_PROPERTY = 'SPREADSHEET_ID';

export const ARTICLE_HEADERS = [
  'id',
  'slug',
  'title',
  'summary',
  'body',
  'categorySlug',
  'tags',
  'coverUrl',
  'coverAlt',
  'sourceName',
  'sourceUrl',
  'authorName',
  'status',
  'featured',
  'publishedAt',
  'createdAt',
  'updatedAt',
  'version',
  'embedUrl',
] as const;

export const CATEGORY_HEADERS = ['slug', 'name', 'order'] as const;
export const EDITOR_HEADERS = ['email', 'name', 'role', 'active'] as const;

export interface SheetLike {
  getLastRow(): number;
  getMaxRows(): number;
  getDataRange(): { getValues(): unknown[][] };
  getRange(
    row: number,
    column: number,
    numRows: number,
    numColumns: number,
  ): {
    setValues(values: unknown[][]): void;
    setNumberFormat(numberFormat: string): void;
  };
}

export interface SpreadsheetLike {
  getSheetByName(name: string): SheetLike | null;
  insertSheet(name: string): SheetLike;
}

export interface LockLike {
  tryLock(timeoutInMillis: number): boolean;
  releaseLock(): void;
}

export interface SheetsDependencies {
  spreadsheet?: SpreadsheetLike;
  properties?: PropertyStore;
  lock?: LockLike;
}

export function escapeFormulaCell(value: string): string {
  if (/^[=+\-@]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function withScriptLock<T>(fn: () => T, deps?: SheetsDependencies): T {
  const lock = deps?.lock ?? LockService.getScriptLock();
  const acquired = lock.tryLock(5000);
  if (!acquired) {
    throw new Error('LOCK_BUSY');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

export function getSpreadsheet(deps?: SheetsDependencies): SpreadsheetLike {
  if (deps?.spreadsheet) {
    return deps.spreadsheet;
  }
  const props = deps?.properties ?? PropertiesService.getScriptProperties();
  const spreadsheetId = props.getProperty(SPREADSHEET_ID_PROPERTY);
  if (spreadsheetId && spreadsheetId.trim().length > 0) {
    return SpreadsheetApp.openById(spreadsheetId.trim());
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) {
    throw new Error(
      `Missing ${SPREADSHEET_ID_PROPERTY} in ScriptProperties and no active spreadsheet found.`,
    );
  }
  return active;
}

function cellToString(cell: unknown): string {
  if (
    cell !== null &&
    typeof cell === 'object' &&
    typeof (cell as { toISOString?: unknown }).toISOString === 'function'
  ) {
    return (cell as { toISOString(): string }).toISOString();
  }
  return String(cell ?? '');
}

export function readSheetRows(sheetName: string, deps?: SheetsDependencies): Record<string, string>[] {
  const spreadsheet = getSpreadsheet(deps);
  const sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet || sheet.getLastRow() === 0) {
    return [];
  }

  const values = sheet.getDataRange().getValues();
  if (values.length <= 1) {
    return [];
  }

  const headerRow = values[0] ?? [];
  const headers = headerRow.map((cell) => cellToString(cell).trim());
  const rows: Record<string, string>[] = [];

  for (let r = 1; r < values.length; r += 1) {
    const rowValues = values[r] ?? [];
    const hasContent = rowValues.some((cell) => cellToString(cell).trim().length > 0);
    if (!hasContent) {
      continue;
    }
    const record: Record<string, string> = {};
    for (let c = 0; c < headers.length; c += 1) {
      const header = headers[c];
      if (header) {
        record[header] = cellToString(rowValues[c]);
      }
    }
    rows.push(record);
  }

  return rows;
}

function ensureSheetWithHeaders(
  spreadsheet: SpreadsheetLike,
  name: string,
  headers: readonly string[],
): SheetLike {
  let sheet = spreadsheet.getSheetByName(name);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(name);
  }

  const maxRows = Math.max(sheet.getMaxRows(), 2);
  sheet.getRange(1, 1, maxRows, headers.length).setNumberFormat('@');

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([[...headers]]);
  }

  return sheet;
}

export function articleToRow(article: Article): string[] {
  return [
    article.id,
    article.slug,
    article.title,
    article.summary,
    article.body,
    article.categorySlug,
    article.tags.join(', '),
    article.coverUrl,
    article.coverAlt,
    article.sourceName,
    article.sourceUrl,
    article.authorName,
    article.status,
    String(article.featured),
    article.publishedAt,
    article.createdAt,
    article.updatedAt,
    String(article.version),
    article.embedUrl,
  ].map(escapeFormulaCell);
}

export function categoryToRow(category: Category): string[] {
  return [category.slug, category.name, String(category.order)].map(escapeFormulaCell);
}

export function setupSheets(deps?: SheetsDependencies): {
  seededCategories: number;
  seededArticles: number;
} {
  const spreadsheet = getSpreadsheet(deps);

  const categoriesSheet = ensureSheetWithHeaders(spreadsheet, CATEGORIES_SHEET, CATEGORY_HEADERS);
  const articlesSheet = ensureSheetWithHeaders(spreadsheet, ARTICLES_SHEET, ARTICLE_HEADERS);
  ensureSheetWithHeaders(spreadsheet, EDITORS_SHEET, EDITOR_HEADERS);

  let seededCategories = 0;
  let seededArticles = 0;

  if (categoriesSheet.getLastRow() <= 1 && SEED_CATEGORIES.length > 0) {
    const rows = SEED_CATEGORIES.map(categoryToRow);
    categoriesSheet.getRange(2, 1, rows.length, CATEGORY_HEADERS.length).setNumberFormat('@');
    categoriesSheet.getRange(2, 1, rows.length, CATEGORY_HEADERS.length).setValues(rows);
    seededCategories = rows.length;
  }

  if (articlesSheet.getLastRow() <= 1 && SEED_ARTICLES.length > 0) {
    const rows = SEED_ARTICLES.map(articleToRow);
    articlesSheet.getRange(2, 1, rows.length, ARTICLE_HEADERS.length).setNumberFormat('@');
    articlesSheet.getRange(2, 1, rows.length, ARTICLE_HEADERS.length).setValues(rows);
    seededArticles = rows.length;
  }

  if (seededCategories > 0 || seededArticles > 0) {
    bumpDataVersion({ properties: deps?.properties });
  }

  return { seededCategories, seededArticles };
}
