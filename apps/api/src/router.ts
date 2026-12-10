import { adminRequestSchema, type ApiErrorCode, type ApiResponse, ZodError } from '@news/shared';
import {
  authenticateAdminRequest,
  issueAdminSession,
  verifyAdminSessionToken,
  verifyAdminToken,
} from './auth.js';
import {
  handleAdminCreate,
  handleAdminGet,
  handleAdminList,
  handleAdminPublish,
  handleAdminUnpublish,
  handleAdminUpdate,
  type AdminDependencies,
} from './handlers/adminHandlers.js';
import {
  ApiHandlerError,
  handleArticle,
  handleCategories,
  handleFeed,
  handleHealth,
  handleHome,
  handleList,
  type HandlerDependencies,
} from './handlers/publicHandlers.js';
import { logStructuredError, type ErrorLogger } from './logger.js';

function errorResponse(code: ApiErrorCode, message: string): ApiResponse<never> {
  return { ok: false, error: { code, message } };
}

function handleError(
  error: unknown,
  action: string,
  logger?: ErrorLogger,
): ApiResponse<never> {
  if (error instanceof ApiHandlerError) {
    logStructuredError({ action, code: error.code, message: error.message, error }, logger);
    return errorResponse(error.code, error.message);
  }
  if (error instanceof ZodError || (error instanceof Error && error.name === 'ZodError')) {
    const zodErr = error as ZodError;
    const issue = zodErr.issues[0];
    const message = issue
      ? `${issue.path.join('.') || 'input'}: ${issue.message}`
      : 'Invalid request parameters';
    logStructuredError({ action, code: 'BAD_REQUEST', message, error }, logger);
    return errorResponse('BAD_REQUEST', message);
  }
  const message = error instanceof Error ? error.message : 'Internal server error';
  logStructuredError({ action, code: 'INTERNAL', message, error }, logger);
  return errorResponse('INTERNAL', message);
}

export function handleGetRequest(
  params: Record<string, string | undefined>,
  deps?: HandlerDependencies & { logger?: ErrorLogger },
): ApiResponse<unknown> {
  const action = (params.action ?? '').trim();
  try {
    switch (action) {
      case 'health':
        return { ok: true, data: handleHealth(deps) };
      case 'home':
        return { ok: true, data: handleHome(deps) };
      case 'list':
        return { ok: true, data: handleList(params, deps) };
      case 'article':
        return { ok: true, data: handleArticle(params, deps) };
      case 'categories':
        return { ok: true, data: handleCategories(deps) };
      case 'feed':
        return { ok: true, data: handleFeed(params, deps) };
      default: {
        const message = `Unknown action "${action}"`;
        logStructuredError({ action: action || 'unknown', code: 'BAD_REQUEST', message }, deps?.logger);
        return errorResponse('BAD_REQUEST', message);
      }
    }
  } catch (error) {
    return handleError(error, action || 'unknown', deps?.logger);
  }
}

export function handlePostRequest(
  rawBody: string,
  deps?: AdminDependencies & { logger?: ErrorLogger },
): ApiResponse<unknown> {
  let actionLabel = 'post';
  try {
    if (!rawBody || rawBody.trim().length === 0) {
      logStructuredError(
        { action: actionLabel, code: 'BAD_REQUEST', message: 'Request body is required' },
        deps?.logger,
      );
      return errorResponse('BAD_REQUEST', 'Request body is required');
    }

    const parsedJson = JSON.parse(rawBody) as { action?: unknown };
    if (typeof parsedJson?.action === 'string' && parsedJson.action.trim()) {
      actionLabel = parsedJson.action.trim();
    }
    const request = adminRequestSchema.parse(parsedJson);

    switch (request.action) {
      case 'admin.login': {
        const editor = verifyAdminToken(request.idToken, deps);
        return { ok: true, data: issueAdminSession(editor, deps) };
      }
      case 'admin.session': {
        if (request.sessionToken) {
          return { ok: true, data: verifyAdminSessionToken(request.sessionToken, deps) };
        }
        if (request.idToken) {
          const editor = verifyAdminToken(request.idToken, deps);
          return { ok: true, data: issueAdminSession(editor, deps) };
        }
        throw new ApiHandlerError('UNAUTHORIZED', 'Missing admin session');
      }
      case 'admin.logout':
        return { ok: true, data: { loggedOut: true } };
      case 'admin.list':
        authenticateAdminRequest(request, deps);
        return { ok: true, data: handleAdminList(request.payload, deps) };
      case 'admin.get':
        authenticateAdminRequest(request, deps);
        return { ok: true, data: handleAdminGet(request.payload, deps) };
      case 'admin.create':
        authenticateAdminRequest(request, deps);
        return { ok: true, data: handleAdminCreate(request.payload, deps) };
      case 'admin.update':
        authenticateAdminRequest(request, deps);
        return { ok: true, data: handleAdminUpdate(request.payload, deps) };
      case 'admin.publish':
        authenticateAdminRequest(request, deps);
        return { ok: true, data: handleAdminPublish(request.payload, deps) };
      case 'admin.unpublish':
        authenticateAdminRequest(request, deps);
        return { ok: true, data: handleAdminUnpublish(request.payload, deps) };
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      logStructuredError(
        { action: actionLabel, code: 'BAD_REQUEST', message: 'Invalid JSON body', error },
        deps?.logger,
      );
      return errorResponse('BAD_REQUEST', 'Invalid JSON body');
    }
    return handleError(error, actionLabel, deps?.logger);
  }
}
