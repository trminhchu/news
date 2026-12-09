import type { Editor } from '@news/shared';
import type { PropertyStore } from './cache.js';
import { ApiHandlerError } from './handlers/publicHandlers.js';
import { listEditors } from './repo/newsRepo.js';
import type { SheetsDependencies } from './repo/sheets.js';

export const GOOGLE_CLIENT_ID_PROPERTY = 'GOOGLE_CLIENT_ID';
const TOKENINFO_URL = 'https://oauth2.googleapis.com/tokeninfo';
const VALID_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

export interface TokenInfoPayload {
  aud?: string;
  iss?: string;
  exp?: string;
  email?: string;
  email_verified?: string | boolean;
  error_description?: string;
}

export interface HttpFetcher {
  fetch(url: string): { getResponseCode(): number; getContentText(): string };
}

export interface AuthDependencies extends SheetsDependencies {
  properties?: PropertyStore;
  httpFetcher?: HttpFetcher;
  now?: () => number;
}

function defaultHttpFetch(url: string): { getResponseCode(): number; getContentText(): string } {
  return UrlFetchApp.fetch(url, { muteHttpExceptions: true });
}

export function verifyAdminToken(idToken: string, deps?: AuthDependencies): Editor {
  const token = idToken.trim();
  if (!token) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Missing ID token');
  }

  const props = deps?.properties ?? PropertiesService.getScriptProperties();
  const expectedAudience = props.getProperty(GOOGLE_CLIENT_ID_PROPERTY)?.trim();
  if (!expectedAudience) {
    throw new ApiHandlerError('INTERNAL', `${GOOGLE_CLIENT_ID_PROPERTY} is not configured`);
  }

  const fetcher = deps?.httpFetcher;
  const response = fetcher
    ? fetcher.fetch(`${TOKENINFO_URL}?id_token=${encodeURIComponent(token)}`)
    : defaultHttpFetch(`${TOKENINFO_URL}?id_token=${encodeURIComponent(token)}`);

  if (response.getResponseCode() !== 200) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Invalid or expired Google ID token');
  }

  let info: TokenInfoPayload;
  try {
    info = JSON.parse(response.getContentText()) as TokenInfoPayload;
  } catch {
    throw new ApiHandlerError('UNAUTHORIZED', 'Unable to parse token verification response');
  }

  if (info.aud !== expectedAudience) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Token audience mismatch');
  }

  if (!info.iss || !VALID_ISSUERS.has(info.iss)) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Invalid token issuer');
  }

  const nowMs = deps?.now ? deps.now() : Date.now();
  const expSeconds = Number(info.exp);
  if (!Number.isFinite(expSeconds) || expSeconds * 1000 <= nowMs) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Google ID token has expired');
  }

  const emailVerified = info.email_verified === true || info.email_verified === 'true';
  if (!emailVerified) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Email address is not verified');
  }

  const email = info.email?.trim().toLowerCase();
  if (!email) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Token does not include an email address');
  }

  const editors = listEditors(deps);
  const editor = editors.find(
    (candidate) => candidate.active && candidate.email.trim().toLowerCase() === email,
  );
  if (!editor) {
    throw new ApiHandlerError('UNAUTHORIZED', 'Account is not an active editor');
  }

  return editor;
}
