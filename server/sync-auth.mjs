import { createHash, timingSafeEqual } from 'node:crypto';

export const MIN_SYNC_TOKEN_LENGTH = 32;

const digest = (value) => createHash('sha256').update(value, 'utf8').digest();

/**
 * Constant-time Bearer token verifier for POST /api/sync-calendar.
 * Requires a configured secret of at least 32 characters; any missing, short,
 * malformed, or non-matching credential returns false without leaking details.
 */
export function createBearerVerifier(rawToken) {
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  const enabled = token.length >= MIN_SYNC_TOKEN_LENGTH;
  const expectedDigest = enabled ? digest(token) : null;
  const expectedLength = token.length;

  return {
    enabled,
    tooShort: token.length > 0 && token.length < MIN_SYNC_TOKEN_LENGTH,
    verifyHeader(authorizationHeader) {
      if (!enabled || typeof authorizationHeader !== 'string') return false;
      const match = authorizationHeader.match(/^Bearer\s+(\S+)$/i);
      if (!match) return false;
      const supplied = match[1];
      const suppliedDigest = digest(supplied);
      // Compare fixed-length SHA-256 digests in constant time and also check raw
      // byte length so timing never reveals token length or prefix matches.
      const digestsMatch = timingSafeEqual(suppliedDigest, expectedDigest);
      return digestsMatch && supplied.length === expectedLength;
    },
  };
}
