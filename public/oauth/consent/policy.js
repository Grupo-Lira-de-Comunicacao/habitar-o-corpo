// Pure policy. Disabled unless the specific client and exact HTTPS callback are provisioned.
export function validatedConfig(config) {
  if (config?.enabled !== true || typeof config.supabaseUrl !== 'string' ||
      !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.supabaseUrl) ||
      typeof config.publishableKey !== 'string' || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey) ||
      typeof config.clientId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(config.clientId)) return null;
  try {
    const callback = new URL(config.callback);
    if (callback.protocol !== 'https:' || callback.username || callback.password || callback.hash || callback.search) return null;
    return { clientId: config.clientId, callback: callback.href, supabaseUrl:config.supabaseUrl, publishableKey:config.publishableKey };
  } catch { return null; }
}

export function authorizationId(search) {
  const params = new URLSearchParams(search);
  const values = params.getAll('authorization_id');
  return values.length === 1 && /^[A-Za-z0-9._~-]{1,160}$/.test(values[0]) ? values[0] : null;
}

export function permittedDetails(details, config, expectedAuthorizationId) {
  const c = validatedConfig(config);
  if (!c || !details || details.authorization_id !== expectedAuthorizationId ||
      details.client?.id !== c.clientId || details.redirect_uri !== c.callback ||
      typeof details.scope !== 'string') return false;
  const scopes = details.scope.trim().split(/\s+/);
  // Only identity; do not allow phone, offline_access, or other scopes.
  return scopes.includes('openid') && scopes.includes('email') &&
    scopes.every(s => ['openid', 'email'].includes(s));
}

export function safeReturn(destination, config) {
  const c = validatedConfig(config);
  if (!c || typeof destination !== 'string') return null;
  try {
    const u = new URL(destination), expected = new URL(c.callback);
    if (u.protocol !== 'https:' || u.origin !== expected.origin || u.pathname !== expected.pathname ||
        u.username || u.password || u.hash) return null;
    if ([...u.searchParams.keys()].some(k => !['code','state','error','error_description','error_uri','iss'].includes(k))) return null;
    if (u.searchParams.getAll('state').length !== 1 || !u.searchParams.get('state')) return null;
    const code = u.searchParams.getAll('code'), error = u.searchParams.getAll('error');
    if (!((code.length === 1 && code[0] && error.length === 0) ||
          (error.length === 1 && error[0] && code.length === 0))) return null;
    return u.href;
  } catch { return null; }
}
