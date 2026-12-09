import { adminRequestSchema, type ApiErrorCode, type ApiResponse, ZodError } from '@news/shared';
import { verifyAdminToken } from './auth.js';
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

function errorResponse(code: ApiErrorCode, message: string): ApiResponse<never> {
  return { ok: false, error: { code, message } };
}

function handleError(error: unknown): ApiResponse<never> {
  if (error instanceof ApiHandlerError) {
    return errorResponse(error.code, error.message);
  }
  if (error instanceof ZodError || (error instanceof Error && error.name === 'ZodError')) {
    const zodErr = error as ZodError;
    const issue = zodErr.issues[0];
    const message = issue
      ? `${issue.path.join('.') || 'input'}: ${issue.message}`
      : 'Invalid request parameters';
    return errorResponse('BAD_REQUEST', message);
  }
  return errorResponse('INTERNAL', error instanceof Error ? error.message : 'Internal server error');
}

export function handleGetRequest(
  params: Record<string, string | undefined>,
  deps?: HandlerDependencies,
): ApiResponse<unknown> {
  try {
    const action = (params.action ?? '').trim();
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
      default:
        return errorResponse('BAD_REQUEST', `Unknown action "${action}"`);
    }
  } catch (error) {
    return handleError(error);
  }
}

export function handlePostRequest(
  rawBody: string,
  deps?: AdminDependencies,
): ApiResponse<unknown> {
  try {
    if (!rawBody || rawBody.trim().length === 0) {
      return errorResponse('BAD_REQUEST', 'Request body is required');
    }

    const parsedJson = JSON.parse(rawBody) as unknown;
    const request = adminRequestSchema.parse(parsedJson);

    verifyAdminToken(request.idToken, deps);

    switch (request.action) {
      case 'admin.list':
        return { ok: true, data: handleAdminList(request.payload, deps) };
      case 'admin.get':
        return { ok: true, data: handleAdminGet(request.payload, deps) };
      case 'admin.create':
        return { ok: true, data: handleAdminCreate(request.payload, deps) };
      case 'admin.update':
        return { ok: true, data: handleAdminUpdate(request.payload, deps) };
      case 'admin.publish':
        return { ok: true, data: handleAdminPublish(request.payload, deps) };
      case 'admin.unpublish':
        return { ok: true, data: handleAdminUnpublish(request.payload, deps) };
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      return errorResponse('BAD_REQUEST', 'Invalid JSON body');
    }
    return handleError(error);
  }
}
