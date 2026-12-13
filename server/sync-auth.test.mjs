import { describe, expect, it } from 'vitest';
import { createBearerVerifier, MIN_SYNC_TOKEN_LENGTH } from './sync-auth.mjs';

describe('createBearerVerifier', () => {
  const validToken = 'a'.repeat(MIN_SYNC_TOKEN_LENGTH);

  it('rejects everything when token is unset or shorter than 32 chars', () => {
    const empty = createBearerVerifier('');
    expect(empty.enabled).toBe(false);
    expect(empty.tooShort).toBe(false);
    expect(empty.verifyHeader(`Bearer ${validToken}`)).toBe(false);

    const short = createBearerVerifier('short-token-under-32');
    expect(short.enabled).toBe(false);
    expect(short.tooShort).toBe(true);
    expect(short.verifyHeader('Bearer short-token-under-32')).toBe(false);
  });

  it('accepts exact Bearer token and rejects missing, malformed, or wrong tokens', () => {
    const verifier = createBearerVerifier(validToken);
    expect(verifier.enabled).toBe(true);
    expect(verifier.verifyHeader(`Bearer ${validToken}`)).toBe(true);
    expect(verifier.verifyHeader(`bearer ${validToken}`)).toBe(true);

    expect(verifier.verifyHeader(undefined)).toBe(false);
    expect(verifier.verifyHeader('')).toBe(false);
    expect(verifier.verifyHeader(validToken)).toBe(false);
    expect(verifier.verifyHeader(`Basic ${validToken}`)).toBe(false);
    expect(verifier.verifyHeader(`Bearer ${validToken} extra`)).toBe(false);
    expect(verifier.verifyHeader(`Bearer ${'b'.repeat(MIN_SYNC_TOKEN_LENGTH)}`)).toBe(false);
    expect(verifier.verifyHeader(`Bearer ${validToken}x`)).toBe(false);
  });
});
