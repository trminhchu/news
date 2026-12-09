import type { Article } from '@news/shared';
import type { PropertyStore } from './cache.js';
import { logStructuredError, type ErrorLogger } from './logger.js';
import { listAllArticles } from './repo/newsRepo.js';
import type { SheetsDependencies } from './repo/sheets.js';

export const SITE_DIRTY_PROPERTY = 'SITE_DIRTY';
export const DEPLOY_HOOK_URL_PROPERTY = 'DEPLOY_HOOK_URL';
export const LAST_REBUILD_CHECK_MS_PROPERTY = 'LAST_REBUILD_CHECK_MS';

export interface HookPoster {
  post(url: string): { getResponseCode(): number; getContentText(): string };
}

export interface DeployHookDependencies extends SheetsDependencies {
  properties?: PropertyStore;
  hookPoster?: HookPoster;
  logger?: ErrorLogger;
  now?: () => number;
}

function getProps(deps?: DeployHookDependencies): PropertyStore {
  return deps?.properties ?? PropertiesService.getScriptProperties();
}

export function markSiteDirty(deps?: { properties?: PropertyStore }): void {
  getProps(deps).setProperty(SITE_DIRTY_PROPERTY, 'true');
}

export function hasNewlyDueScheduledArticle(
  articles: Article[],
  lastCheckMs: number,
  nowMs: number,
): boolean {
  return articles.some((article) => {
    if (article.status !== 'published') {
      return false;
    }
    const publishedMs = Date.parse(article.publishedAt);
    if (Number.isNaN(publishedMs)) {
      return false;
    }
    return publishedMs > lastCheckMs && publishedMs <= nowMs;
  });
}

function defaultPostHook(url: string): { getResponseCode(): number; getContentText(): string } {
  return UrlFetchApp.fetch(url, { method: 'post', muteHttpExceptions: true });
}

export function triggerDeployIfNeeded(deps?: DeployHookDependencies): {
  triggered: boolean;
  reason: 'no_hook_url' | 'clean' | 'dirty' | 'scheduled_due' | 'hook_failed';
} {
  const props = getProps(deps);
  const hookUrl = props.getProperty(DEPLOY_HOOK_URL_PROPERTY)?.trim();
  if (!hookUrl) {
    return { triggered: false, reason: 'no_hook_url' };
  }

  const nowMs = deps?.now ? deps.now() : Date.now();
  const isDirty = props.getProperty(SITE_DIRTY_PROPERTY) === 'true';
  const lastCheckRaw = props.getProperty(LAST_REBUILD_CHECK_MS_PROPERTY);
  const parsedLastCheck = Number.parseInt(lastCheckRaw ?? '0', 10);
  const lastCheckMs = Number.isFinite(parsedLastCheck) ? parsedLastCheck : 0;

  let scheduledDue = false;
  if (!isDirty) {
    const articles = listAllArticles(deps);
    scheduledDue = hasNewlyDueScheduledArticle(articles, lastCheckMs, nowMs);
  }

  if (!isDirty && !scheduledDue) {
    props.setProperty(LAST_REBUILD_CHECK_MS_PROPERTY, String(nowMs));
    return { triggered: false, reason: 'clean' };
  }

  const response = deps?.hookPoster
    ? deps.hookPoster.post(hookUrl)
    : defaultPostHook(hookUrl);
  const status = response.getResponseCode();

  if (status >= 200 && status < 300) {
    props.setProperty(SITE_DIRTY_PROPERTY, 'false');
    props.setProperty(LAST_REBUILD_CHECK_MS_PROPERTY, String(nowMs));
    return { triggered: true, reason: isDirty ? 'dirty' : 'scheduled_due' };
  }

  logStructuredError(
    {
      action: 'checkScheduledRebuild',
      code: 'DEPLOY_HOOK_FAILED',
      message: `Deploy hook returned HTTP ${status}`,
      nowMs,
    },
    deps?.logger,
  );
  return { triggered: false, reason: 'hook_failed' };
}
