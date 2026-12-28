// One OAuth access token for the Google integrations; Firebase login remains independent.
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/contacts.readonly'
];
const TTL = 50 * 60 * 1000; // Google's access tokens are short-lived; leave time for API calls.
const key = uid => 'zoomweek.google.oauth.v2.' + uid;
const oldKey = uid => 'zoomweek.calendar.oauth.v1.' + uid;

export function createGoogleAccess({sdk, auth, storage, now = Date.now, request = fetch}) {
  const memory = new Map();
  let pending = null, generation = 0;
  function assertAccount(account) {
    if (!account || auth.currentUser?.uid !== account.uid)
      throw Error('A conta Google mudou. Tente novamente com sua conta do ZoomWeek.');
  }
  function provider({integrations = true, account = null} = {}) {
    const result = new sdk.GoogleAuthProvider();
    if (integrations) GOOGLE_SCOPES.forEach(scope => result.addScope(scope));
    result.setCustomParameters({
      ...(integrations ? {include_granted_scopes: 'true'} : {}),
      ...(account ? {login_hint: account.email} : {prompt: 'select_account'})
    });
    return result;
  }
  function valid(v, uid) {
    return v?.uid === uid && typeof v.token === 'string' && !!v.token &&
      Number.isFinite(v.expiry) && v.expiry > now();
  }
  function cached(account) {
    if (!account || auth.currentUser?.uid !== account.uid) return null;
    const uid = account.uid;
    // Read on each use so other tabs of the same account can reuse a fresh token.
    let v = memory.get(uid);
    try {
      const raw = storage?.getItem(key(uid));
      if (raw) {
        const saved = JSON.parse(raw);
        if (!v || saved.expiry >= v.expiry) v = saved;
      } else if (storage && v?.persisted) v = null;
    } catch {}
    if (valid(v, uid)) return v;
    memory.delete(uid);
    try { storage?.removeItem(key(uid)); } catch {}
    return null;
  }
  function capture(result) {
    const account = result?.user;
    assertAccount(account);
    const token = sdk.GoogleAuthProvider.credentialFromResult(result)?.accessToken;
    if (!token) return null;
    const v = {uid: account.uid, token, expiry: now() + TTL};
    try {
      storage?.setItem(key(account.uid), JSON.stringify(v));
      v.persisted = !!storage;
      storage?.removeItem(oldKey(account.uid));
    } catch {}
    memory.set(account.uid, v);
    return token;
  }
  function clear(uid) {
    if (!uid) return;
    generation++;
    if (pending?.uid === uid) pending = null;
    memory.delete(uid);
    try { storage?.removeItem(key(uid)); storage?.removeItem(oldKey(uid)); } catch {}
  }
  function invalidate(account, token) {
    // Do not remove a newer token issued while an older request was in flight.
    if (cached(account)?.token === token) clear(account.uid);
  }
  async function ensure(account) {
    assertAccount(account);
    const v = cached(account);
    if (v) return v.token;
    if (pending?.uid === account.uid) return pending.promise;
    const started = generation;
    const attempt = {uid: account.uid, promise: null};
    pending = attempt;
    attempt.promise = (async () => {
      const result = await sdk.reauthenticateWithPopup(account, provider({account}));
      assertAccount(account);
      if (generation !== started || result.user.uid !== account.uid)
        throw Error('A sessão Google mudou. Tente novamente.');
      const token = capture(result);
      if (!token) throw Error('O Google não concedeu acesso às integrações.');
      return token;
    })();
    try { return await attempt.promise; }
    finally { if (pending === attempt) pending = null; }
  }
  async function api(account, url, options = {}) {
    // Never send the Google credential to arbitrary origins.
    const u = new URL(url);
    if (u.protocol !== 'https:' || !['www.googleapis.com','gmail.googleapis.com','people.googleapis.com'].includes(u.hostname))
      throw Error('Destino de integração Google inválido.');
    const token = await ensure(account);
    assertAccount(account);
    const response = await request(url, {...options, headers: {
      'Content-Type': 'application/json', ...(options.headers || {}), Authorization: 'Bearer ' + token
    }});
    const data = await response.json().catch(() => ({}));
    assertAccount(account);
    if (response.ok) return data;
    const message = data.error?.message || 'Google API: ' + response.status;
    const insufficient = response.status === 403 && (
      /insufficient authentication scopes|insufficient permission|insufficient scope/i.test(message) ||
      data.error?.errors?.some(x => x.reason === 'insufficientPermissions') ||
      data.error?.details?.some(x => x.reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT')
    );
    if (response.status === 401 || insufficient) {
      invalidate(account, token);
      throw Error(insufficient
        ? 'O Google não concedeu uma das permissões necessárias. Tente novamente e autorize as integrações desejadas.'
        : 'A autorização Google expirou. Tente novamente para renovar o acesso às integrações.');
    }
    throw Error(message);
  }
  return {provider, capture, clear, has: account => !!cached(account), ensure, api};
}
