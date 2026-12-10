import type { ApiErrorCode } from '@news/shared';

export interface StructuredErrorLog {
  level: 'error' | 'warn';
  timestamp: string;
  action: string;
  code: ApiErrorCode | 'DEPLOY_HOOK_FAILED' | 'CACHE_PURGE_FAILED';
  message: string;
  stack?: string;
}

export interface ErrorLogger {
  log(entry: StructuredErrorLog): void;
}

const defaultLogger: ErrorLogger = {
  log(entry) {
    console.error(JSON.stringify(entry));
  },
};

export function logStructuredError(
  params: {
    action: string;
    code: ApiErrorCode | 'DEPLOY_HOOK_FAILED' | 'CACHE_PURGE_FAILED';
    message: string;
    error?: unknown;
    nowMs?: number;
  },
  logger: ErrorLogger = defaultLogger,
): void {
  const level = params.code === 'INTERNAL' || params.code === 'DEPLOY_HOOK_FAILED' ? 'error' : 'warn';
  const stack =
    params.code === 'INTERNAL' && params.error instanceof Error ? params.error.stack : undefined;

  const entry: StructuredErrorLog = {
    level,
    timestamp: new Date(params.nowMs ?? Date.now()).toISOString(),
    action: params.action,
    code: params.code,
    message: params.message,
    ...(stack ? { stack } : {}),
  };

  logger.log(entry);
}
