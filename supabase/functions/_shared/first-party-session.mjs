// Use only AFTER a successful auth.getUser(token) for the same token.
// This is a restriction on an already authenticated session, not JWT validation.
export function isFirstPartyVerifiedSession(token, verifiedUserId) {
  if (typeof token !== 'string' || typeof verifiedUserId !== 'string' || !verifiedUserId) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    const encoded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')), c => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!claims || typeof claims !== 'object' || Array.isArray(claims)) return false;
    return claims.sub === verifiedUserId &&
      claims.role === 'authenticated' &&
      !Object.prototype.hasOwnProperty.call(claims, 'client_id');
  } catch {
    return false;
  }
}
