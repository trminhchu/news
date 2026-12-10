import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { signSessionJwt, verifySessionJwt } from './jwt.js';

function nodeHmacSha256(data: string, secret: string): Uint8Array {
  return new Uint8Array(createHmac('sha256', secret).update(data, 'utf8').digest());
}

describe('HS256 session JWT', () => {
  const secret = 'test-session-secret-32-bytes-minimum';

  it('signs and verifies a valid HS256 JWT', () => {
    const fixedNow = Date.parse('2026-12-10T12:00:00Z');
    const { token, claims } = signSessionJwt(
      {
        email: 'Editor@News.Example.com',
        name: 'Editor One',
        role: 'admin',
        ttlSeconds: 3600,
      },
      secret,
      {
        now: () => fixedNow,
        hmacSha256: nodeHmacSha256,
        generateId: () => 'jwt-id-1',
      },
    );

    expect(claims.sub).toBe('editor@news.example.com');
    expect(claims.exp).toBe(claims.iat + 3600);

    const verified = verifySessionJwt(token, secret, {
      now: () => fixedNow + 1800 * 1000,
      hmacSha256: nodeHmacSha256,
    });
    expect(verified).toEqual(claims);
  });

  it('rejects expired, tampered, wrong-secret, and malformed JWTs', () => {
    const fixedNow = Date.parse('2026-12-10T12:00:00Z');
    const { token } = signSessionJwt(
      {
        email: 'editor@news.example.com',
        name: 'Editor One',
        role: 'editor',
        ttlSeconds: 60,
      },
      secret,
      {
        now: () => fixedNow,
        hmacSha256: nodeHmacSha256,
        generateId: () => 'jwt-id-2',
      },
    );

    // Expired
    expect(
      verifySessionJwt(token, secret, {
        now: () => fixedNow + 60 * 1000,
        hmacSha256: nodeHmacSha256,
      }),
    ).toBeNull();

    // Wrong secret
    expect(
      verifySessionJwt(token, 'wrong-secret', {
        now: () => fixedNow + 1000,
        hmacSha256: nodeHmacSha256,
      }),
    ).toBeNull();

    // Tampered payload
    const [header, payload, signature] = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        iss: 'news-admin',
        aud: 'news-admin',
        sub: 'attacker@example.com',
        email: 'attacker@example.com',
        name: 'Attacker',
        role: 'admin',
        iat: Math.floor(fixedNow / 1000),
        exp: Math.floor(fixedNow / 1000) + 99999,
        jti: 'jwt-id-2',
      }),
    ).toString('base64url');
    expect(
      verifySessionJwt(`${header}.${tamperedPayload}.${signature}`, secret, {
        now: () => fixedNow + 1000,
        hmacSha256: nodeHmacSha256,
      }),
    ).toBeNull();

    // Tampered signature & malformed
    expect(
      verifySessionJwt(`${header}.${payload}.invalid`, secret, {
        now: () => fixedNow + 1000,
        hmacSha256: nodeHmacSha256,
      }),
    ).toBeNull();
    expect(verifySessionJwt('not-a-jwt', secret, { hmacSha256: nodeHmacSha256 })).toBeNull();
  });
});
