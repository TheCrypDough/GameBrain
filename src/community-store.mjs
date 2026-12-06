import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { choice, StudioError } from './studio-fields.mjs';

export const communitySchema = `
  CREATE TABLE community_account (
    id TEXT PRIMARY KEY,
    handle TEXT NOT NULL UNIQUE,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE community_session (
    token_hash TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES community_account(id),
    origin TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX community_session_expiry ON community_session(expires_at);
  CREATE TABLE community_vote (
    project_id TEXT NOT NULL REFERENCES project(id),
    account_id TEXT NOT NULL REFERENCES community_account(id),
    created_at TEXT NOT NULL,
    PRIMARY KEY(project_id, account_id)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 24;
`;

export const releaseRatingSchema = `
  CREATE TABLE release_rating (
    revision_id TEXT NOT NULL REFERENCES revision(id),
    account_id TEXT NOT NULL REFERENCES community_account(id),
    score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
    PRIMARY KEY(revision_id, account_id)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 50;
`;

const handlePattern = /^[a-z][a-z0-9_-]{2,31}$/u;
const derive = promisify(scrypt);
const parameters = { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 };
const dummySalt = randomBytes(16);
const dummyHash = randomBytes(32);
const sessionSeconds = 7 * 86400;
const tokenHash = token => createHash('sha256').update(token).digest('hex');

function cookieName(origin) {
  return origin.startsWith('https:') ? '__Host-gb_community' : 'gb_community';
}

function cookie(origin, token, seconds) {
  const secure = origin.startsWith('https:') ? '; Secure' : '';
  return `${cookieName(origin)}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;
}

function submittedToken(origin, header = '') {
  const name = cookieName(origin) + '=';
  const parts = header.split(';').map(value => value.trim()).filter(value => value.startsWith(name));
  const token = parts.length === 1 ? parts[0].slice(name.length) : '';
  return /^[A-Za-z0-9_-]{43}$/u.test(token) ? token : null;
}

function credentials(input) {
  const handle = String(input.handle ?? '').trim().toLowerCase();
  if (!handlePattern.test(handle)) throw new StudioError('Use a handle of 3–32 letters, digits, underscores or hyphens starting with a letter.');
  const password = String(input.password ?? '').normalize('NFC');
  const length = [...password].length;
  if (length < 15 || length > 128) {
    throw new StudioError('Use a password of 15–128 characters.');
  }
  return { handle, password };
}

export function createCommunityStore(db, write, release) {
  const attempts = new Map();
  let pending = 0;
  async function passwordHash(handle, password, salt) {
    const now = Date.now();
    const prior = attempts.get(handle);
    const recent = prior?.until > now ? prior : { count: 0, until: now + 60_000 };
    if (recent.count >= 8 || pending >= 2) throw new StudioError('Try community sign-in again in a moment.', 429);
    if (attempts.size >= 2048 && !attempts.has(handle)) {
      for (const [name, state] of attempts) if (state.until <= now) attempts.delete(name);
      if (attempts.size >= 2048) throw new StudioError('Try community sign-in again in a moment.', 429);
    }
    recent.count++;
    attempts.set(handle, recent);
    pending++;
    try { return await derive(password, salt, 32, parameters); }
    finally { pending--; }
  }

  function revoke(origin, header) {
    const token = submittedToken(origin, header);
    if (token) db.prepare('DELETE FROM community_session WHERE token_hash = ? AND origin = ?').run(tokenHash(token), origin);
  }

  function session(accountId, origin, priorCookie) {
    const token = randomBytes(32).toString('base64url');
    const at = Date.now();
    revoke(origin, priorCookie);
    db.prepare('DELETE FROM community_session WHERE expires_at <= ?').run(at);
    db.prepare('INSERT INTO community_session VALUES (?, ?, ?, ?)').run(tokenHash(token), accountId, origin, at + sessionSeconds * 1000);
    return cookie(origin, token, sessionSeconds);
  }

  return {
    async register(input, origin, priorCookie) {
      const { handle, password } = credentials(input);
      const salt = randomBytes(16);
      const hash = await passwordHash(handle, password, salt);
      const id = randomUUID();
      const result = write(() => {
        if (!db.prepare(`INSERT INTO community_account VALUES (?, ?, ?, ?, ?) ON CONFLICT(handle) DO NOTHING`)
          .run(id, handle, salt.toString('hex'), hash.toString('hex'), new Date().toISOString()).changes) {
          throw new StudioError('That community handle is already in use.', 409);
        }
        return session(id, origin, priorCookie);
      });
      attempts.delete(handle);
      return result;
    },
    async signIn(input, origin, priorCookie) {
      const { handle, password } = credentials(input);
      const account = db.prepare('SELECT id, salt, password_hash FROM community_account WHERE handle = ?').get(handle);
      const salt = account ? Buffer.from(account.salt, 'hex') : dummySalt;
      const expected = account ? Buffer.from(account.password_hash, 'hex') : dummyHash;
      const hash = await passwordHash(handle, password, salt);
      if (!timingSafeEqual(hash, expected) || !account) throw new StudioError('The community handle or password did not match.', 401);
      attempts.delete(handle);
      return write(() => session(account.id, origin, priorCookie));
    },
    signOut(origin, header) {
      revoke(origin, header);
      return cookie(origin, '', 0);
    },
    viewer(origin, header) {
      const token = submittedToken(origin, header);
      return token && db.prepare(`SELECT a.id, a.handle FROM community_session s JOIN community_account a ON a.id = s.account_id
        WHERE s.token_hash = ? AND s.origin = ? AND s.expires_at > ?`).get(tokenHash(token), origin, Date.now());
    },
    votes(projectId, accountId) {
      return db.prepare(`SELECT count(*) AS total, COALESCE(max(account_id = ?), 0) AS selected FROM community_vote WHERE project_id = ?`)
        .get(accountId ?? '', projectId);
    },
    vote(releaseId, accountId, intent) {
      choice(intent, { add: true, remove: true }, 'upvote action');
      write(() => {
        const { project_id: projectId } = release(releaseId);
        if (intent === 'remove') db.prepare('DELETE FROM community_vote WHERE project_id = ? AND account_id = ?').run(projectId, accountId);
        else db.prepare(`INSERT INTO community_vote VALUES (?, ?, ?) ON CONFLICT DO NOTHING`).run(projectId, accountId, new Date().toISOString());
      });
    },
    ratings(revisionId, accountId) {
      return db.prepare(`SELECT count(*) AS total, avg(score) AS average,
        max(CASE WHEN account_id = ? THEN score END) AS selected FROM release_rating WHERE revision_id = ?`)
        .get(accountId ?? '', revisionId);
    },
    rate(releaseId, accountId, { intent, score }) {
      choice(intent, { save: true, remove: true }, 'rating action');
      if (intent === 'save' && !/^[1-5]$/u.test(score ?? '')) {
        throw new StudioError('Choose a rating from 1 to 5.');
      }
      write(() => {
        const { revision_id: revisionId } = release(releaseId);
        if (intent === 'remove') {
          db.prepare('DELETE FROM release_rating WHERE revision_id = ? AND account_id = ?').run(revisionId, accountId);
        } else {
          db.prepare(`INSERT INTO release_rating (revision_id, account_id, score) VALUES (?, ?, ?)
            ON CONFLICT(revision_id, account_id) DO UPDATE SET score = excluded.score`).run(revisionId, accountId, Number(score));
        }
      });
    }
  };
}
