import { describe, expect, it } from 'vitest';
import type { StructuredErrorLog } from './logger.js';
import { handleGetRequest, handlePostRequest } from './router.js';

describe('structured error logging', () => {
  it('logs structured JSON entries on GET and POST errors without leaking idToken', () => {
    const entries: StructuredErrorLog[] = [];
    const logger = {
      log: (entry: StructuredErrorLog) => {
        entries.push(entry);
      },
    };

    handleGetRequest({ action: 'unknown-action' }, { logger });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      level: 'warn',
      action: 'unknown-action',
      code: 'BAD_REQUEST',
    });

    handlePostRequest(
      JSON.stringify({ action: 'admin.list', idToken: 'super-secret-token', payload: {} }),
      {
        logger,
        properties: {
          getProperty: () => null,
          setProperty: () => undefined,
        },
      },
    );

    expect(entries).toHaveLength(2);
    expect(entries[1]).toMatchObject({
      level: 'error',
      action: 'admin.list',
      code: 'INTERNAL',
    });
    expect(JSON.stringify(entries[1])).not.toContain('super-secret-token');
  });
});
