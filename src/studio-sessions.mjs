import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { StudioError } from './studio-fields.mjs';

const maxAge = 12 * 60 * 60;
const maxSessions = 32;
const fingerprint = token => createHash('sha256').update(token).digest('hex');

function cookieSettings(origin) {
  return origin.startsWith('https://')
    ? { name: '__Host-gb_studio', scope: 'Path=/; HttpOnly; SameSite=Strict', secure: '; Secure' }
    : { name: 'gb_studio', scope: 'Path=/studio; HttpOnly; SameSite=Strict', secure: '' };
}

function studioCookie(origin, token, seconds) {
  const { name, scope, secure } = cookieSettings(origin);
  return `${name}=${token}; ${scope}; Max-Age=${seconds}${secure}`;
}

export function createStudioSessions() {
  const byToken = new Map();

  function active(now) {
    for (const [key, session] of byToken) {
      if (session.expiresAt <= now) byToken.delete(key);
    }
    return byToken.values();
  }

  return {
    create(origin, device) {
      const now = Date.now();
      active(now);
      if (byToken.size >= maxSessions) throw new StudioError('Sign out another device before adding a new one.', 429);
      const token = randomBytes(32).toString('base64url');
      byToken.set(fingerprint(token), {
        id: randomUUID(), origin,
        device: device?.trim().slice(0, 60) || 'Unnamed device',
        startedAt: now, expiresAt: now + maxAge * 1000
      });
      return studioCookie(origin, token, maxAge);
    },
    find(origin, header = '') {
      const prefix = `${cookieSettings(origin).name}=`;
      const tokens = header.split(';').map(cookie => cookie.trim())
        .filter(cookie => cookie.startsWith(prefix)).map(cookie => cookie.slice(prefix.length));
      if (tokens.length !== 1 || !/^[a-zA-Z0-9_-]{43}$/.test(tokens[0])) return null;
      const now = Date.now();
      active(now);
      const session = byToken.get(fingerprint(tokens[0]));
      return session?.origin === origin ? session : null;
    },
    list() { return [...active(Date.now())].reverse(); },
    revoke(id) {
      active(Date.now());
      for (const [key, session] of byToken) {
        if (session.id === id) return byToken.delete(key);
      }
      return false;
    },
    clearCookie(origin) { return studioCookie(origin, '', 0); }
  };
}
