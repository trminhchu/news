import type { EditorRole } from '@news/shared';

export interface SessionJwtClaims {
  iss: string;
  aud: string;
  sub: string;
  email: string;
  name: string;
  role: EditorRole;
  iat: number;
  exp: number;
  jti: string;
}

export interface JwtDependencies {
  now?: () => number;
  hmacSha256?: (data: string, secret: string) => Uint8Array;
  generateId?: () => string;
}

const JWT_ISSUER = 'news-admin';
const JWT_AUDIENCE = 'news-admin';

function encodeBase64Url(bytes: Uint8Array): string {
  if (typeof Utilities !== 'undefined' && typeof Utilities.base64EncodeWebSafe === 'function') {
    const signed = Array.from(bytes, (b) => (b > 127 ? b - 256 : b));
    return Utilities.base64EncodeWebSafe(signed).replace(/=+$/, '');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  if (typeof Utilities !== 'undefined' && typeof Utilities.base64DecodeWebSafe === 'function') {
    const signed = Utilities.base64DecodeWebSafe(input);
    return Uint8Array.from(signed, (b) => b & 0xff);
  }
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function utf8ToBytes(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  if (typeof Utilities !== 'undefined' && typeof Utilities.newBlob === 'function') {
    const signed = Utilities.newBlob(text).getBytes();
    return Uint8Array.from(signed, (b) => b & 0xff);
  }
  const encoded = unescape(encodeURIComponent(text));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  if (typeof Utilities !== 'undefined' && typeof Utilities.newBlob === 'function') {
    const signed = Array.from(bytes, (b) => (b > 127 ? b - 256 : b));
    return Utilities.newBlob(signed).getDataAsString();
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return decodeURIComponent(escape(binary));
}

function computeHmacSha256(data: string, secret: string, deps?: JwtDependencies): Uint8Array {
  if (deps?.hmacSha256) {
    return deps.hmacSha256(data, secret);
  }
  if (
    typeof Utilities !== 'undefined' &&
    typeof Utilities.computeHmacSha256Signature === 'function'
  ) {
    const signed = Utilities.computeHmacSha256Signature(
      data,
      secret,
      Utilities.Charset.UTF_8,
    );
    return Uint8Array.from(signed, (b) => b & 0xff);
  }
  throw new Error('HMAC-SHA256 implementation is unavailable in this environment');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function createJwtId(deps?: JwtDependencies): string {
  if (deps?.generateId) {
    return deps.generateId();
  }
  if (typeof Utilities !== 'undefined' && typeof Utilities.getUuid === 'function') {
    return Utilities.getUuid();
  }
  return crypto.randomUUID();
}

export function signSessionJwt(
  input: {
    email: string;
    name: string;
    role: EditorRole;
    ttlSeconds: number;
  },
  secret: string,
  deps?: JwtDependencies,
): { token: string; claims: SessionJwtClaims } {
  const nowSeconds = Math.floor((deps?.now ? deps.now() : Date.now()) / 1000);
  const email = input.email.trim().toLowerCase();
  const claims: SessionJwtClaims = {
    iss: JWT_ISSUER,
    aud: JWT_AUDIENCE,
    sub: email,
    email,
    name: input.name,
    role: input.role,
    iat: nowSeconds,
    exp: nowSeconds + input.ttlSeconds,
    jti: createJwtId(deps),
  };

  const headerEncoded = encodeBase64Url(utf8ToBytes(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadEncoded = encodeBase64Url(utf8ToBytes(JSON.stringify(claims)));
  const signingInput = `${headerEncoded}.${payloadEncoded}`;
  const signatureEncoded = encodeBase64Url(computeHmacSha256(signingInput, secret, deps));

  return {
    token: `${signingInput}.${signatureEncoded}`,
    claims,
  };
}

export function verifySessionJwt(
  token: string,
  secret: string,
  deps?: JwtDependencies,
): SessionJwtClaims | null {
  const trimmed = token.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [headerEncoded, payloadEncoded, signatureEncoded] = parts as [string, string, string];
  if (!headerEncoded || !payloadEncoded || !signatureEncoded) {
    return null;
  }

  let header: { alg?: unknown; typ?: unknown };
  try {
    header = JSON.parse(bytesToUtf8(decodeBase64Url(headerEncoded))) as {
      alg?: unknown;
      typ?: unknown;
    };
  } catch {
    return null;
  }

  if (header.alg !== 'HS256' || (header.typ !== undefined && header.typ !== 'JWT')) {
    return null;
  }

  const signingInput = `${headerEncoded}.${payloadEncoded}`;
  const expectedSignature = encodeBase64Url(computeHmacSha256(signingInput, secret, deps));
  if (!constantTimeEqual(signatureEncoded, expectedSignature)) {
    return null;
  }

  let claims: Partial<SessionJwtClaims>;
  try {
    claims = JSON.parse(bytesToUtf8(decodeBase64Url(payloadEncoded))) as Partial<SessionJwtClaims>;
  } catch {
    return null;
  }

  if (
    claims.iss !== JWT_ISSUER ||
    claims.aud !== JWT_AUDIENCE ||
    typeof claims.sub !== 'string' ||
    !claims.sub.trim() ||
    typeof claims.email !== 'string' ||
    !claims.email.trim() ||
    typeof claims.name !== 'string' ||
    (claims.role !== 'editor' && claims.role !== 'admin') ||
    typeof claims.iat !== 'number' ||
    typeof claims.exp !== 'number' ||
    typeof claims.jti !== 'string'
  ) {
    return null;
  }

  const nowSeconds = Math.floor((deps?.now ? deps.now() : Date.now()) / 1000);
  if (claims.exp <= nowSeconds) {
    return null;
  }

  return claims as SessionJwtClaims;
}
