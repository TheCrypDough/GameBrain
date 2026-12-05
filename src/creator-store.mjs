import { randomUUID } from 'node:crypto';
import { choice, required, StudioError } from './studio-fields.mjs';

export const creatorSchema = `
  CREATE TABLE creator_profile (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    bio TEXT NOT NULL DEFAULT '',
    website TEXT NOT NULL DEFAULT '',
    social TEXT NOT NULL DEFAULT ''
  ) STRICT;
  CREATE TABLE creator_follow (
    account_id TEXT NOT NULL REFERENCES community_account(id),
    creator_id TEXT NOT NULL REFERENCES creator_profile(id),
    PRIMARY KEY(account_id, creator_id)
  ) WITHOUT ROWID, STRICT;
  CREATE INDEX creator_follow_profile ON creator_follow(creator_id);
  PRAGMA user_version = 39;
`;

export const creatorProfileLimits = { bio: 1200, link: 2048 };

export function ensureCreatorProfile(db, name) {
  db.prepare('INSERT INTO creator_profile (id, name) VALUES (?, ?) ON CONFLICT(name) DO NOTHING').run(randomUUID(), name);
}

function link(value, label) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return '';
  const url = URL.parse(required(text, label, creatorProfileLimits.link));
  if (url?.protocol !== 'https:' || url.username || url.password || url.href.length > creatorProfileLimits.link) {
    throw new StudioError(`${label} must be an HTTPS link without credentials.`);
  }
  return url.href;
}

export function createCreatorStore(db, write, visibleWorks) {
  const profiles = `SELECT profile.*, EXISTS(${visibleWorks}) AS visible FROM creator_profile profile`;
  function get(id) {
    const row = db.prepare(`${profiles} WHERE profile.id = ?`).get(id);
    if (!row) throw new StudioError('Creator profile not found.', 404);
    return row;
  }

  function publicProfile(id) {
    const profile = get(id);
    if (!profile.visible) throw new StudioError('Creator profile not found.', 404);
    return profile;
  }

  return {
    get,
    publicProfile,
    byName(name) {
      return db.prepare('SELECT id, name FROM creator_profile WHERE name = ?').get(name);
    },
    save(id, input) {
      const bio = typeof input.bio === 'string' && input.bio.trim() ? required(input.bio, 'Creator bio', creatorProfileLimits.bio) : '';
      const website = link(input.website, 'Website');
      const social = link(input.social, 'Social profile');
      const result = db.prepare('UPDATE creator_profile SET bio = ?, website = ?, social = ? WHERE id = ?')
        .run(bio, website, social, id);
      if (!result.changes) throw new StudioError('Creator profile not found.', 404);
    },
    followers(id, accountId) {
      return db.prepare(`SELECT count(*) AS total, COALESCE(max(account_id = ?), 0) AS selected
        FROM creator_follow WHERE creator_id = ?`).get(accountId ?? '', id);
    },
    followed(accountId) {
      return db.prepare(`${profiles} JOIN creator_follow f ON f.creator_id = profile.id
        WHERE f.account_id = ? ORDER BY profile.name, profile.id`).all(accountId);
    },
    follow(id, accountId, intent) {
      choice(intent, { add: true, remove: true }, 'follow action');
      write(() => {
        if (intent === 'remove') {
          db.prepare('DELETE FROM creator_follow WHERE account_id = ? AND creator_id = ?').run(accountId, id);
        } else {
          publicProfile(id);
          db.prepare('INSERT INTO creator_follow VALUES (?, ?) ON CONFLICT DO NOTHING').run(accountId, id);
        }
      });
    }
  };
}
