import { randomUUID } from 'node:crypto';
import { activeHold } from './moderation-store.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';

export const spotlightNoteLimit = 1600;

export const spotlightSchema = `
  CREATE TABLE spotlight_round (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    eligible_from TEXT NOT NULL,
    opens_at TEXT NOT NULL,
    closes_at TEXT NOT NULL,
    cancelled_at TEXT,
    CHECK(eligible_from < opens_at AND opens_at < closes_at)
  ) STRICT;
  CREATE TABLE spotlight_entry (
    id TEXT PRIMARY KEY,
    round_id TEXT NOT NULL REFERENCES spotlight_round(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    release_id TEXT NOT NULL,
    consent_at TEXT NOT NULL,
    withdrawn_at TEXT,
    FOREIGN KEY (project_id, release_id) REFERENCES release(project_id, id),
    UNIQUE(round_id, project_id),
    UNIQUE(round_id, id)
  ) STRICT;
  CREATE TABLE spotlight_vote (
    entry_id TEXT NOT NULL REFERENCES spotlight_entry(id),
    account_id TEXT NOT NULL REFERENCES community_account(id),
    PRIMARY KEY(entry_id, account_id)
  ) WITHOUT ROWID, STRICT;
  CREATE TABLE spotlight_result (
    round_id TEXT PRIMARY KEY REFERENCES spotlight_round(id),
    entry_id TEXT,
    votes INTEGER NOT NULL,
    note TEXT NOT NULL,
    certified_at TEXT NOT NULL,
    FOREIGN KEY (round_id, entry_id) REFERENCES spotlight_entry(round_id, id),
    CHECK((entry_id IS NULL AND votes = 0) OR (entry_id IS NOT NULL AND votes > 0))
  ) STRICT;
  CREATE INDEX release_revision_publication ON release(revision_id, created_at);
  CREATE INDEX spotlight_round_window ON spotlight_round(opens_at, closes_at);
  CREATE INDEX spotlight_result_date ON spotlight_result(certified_at DESC);
  PRAGMA user_version = 26;
`;

const decisions = { add: true, remove: true };
const firstPublished = `(SELECT min(old.created_at) FROM release old WHERE old.revision_id = r.revision_id)`;
const publicRelease = `l.project_id IS NOT NULL AND r.withdrawn_at IS NULL AND ${activeHold('r.revision_id')} IS NULL`;
const visibleEntry = `e.withdrawn_at IS NULL AND ${publicRelease}`;
const entryFields = `e.id, e.release_id, r.revision_id, p.id AS project_id, p.title, p.creator, p.media, v.label AS revision`;
const fromEntry = `FROM spotlight_entry e JOIN project p ON e.project_id = p.id JOIN release r ON r.id = e.release_id
  JOIN revision v ON v.id = r.revision_id LEFT JOIN listing l ON l.project_id = p.id`;
const readWinners = `SELECT ${entryFields}, w.round_id, q.title AS round_title, w.votes, w.certified_at
  ${fromEntry} JOIN spotlight_result w ON w.entry_id = e.id JOIN spotlight_round q ON w.round_id = q.id WHERE ${visibleEntry}`;
const readRounds = `SELECT q.*, w.certified_at, w.entry_id AS winner_id FROM spotlight_round q
  LEFT JOIN spotlight_result w ON w.round_id = q.id`;
const entryOrder = 'p.title COLLATE NOCASE, p.id';

function utc(value, label) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(value)) {
    const date = new Date(`${value}:00Z`);
    if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 16) === value) return date.toISOString();
  }
  throw new StudioError(`Enter a valid UTC date and time for ${label}.`);
}

function phase(round, at) {
  if (round.cancelled_at) return 'cancelled';
  if (round.certified_at) return 'certified';
  if (at < round.opens_at) return 'scheduled';
  return at < round.closes_at ? 'voting' : 'review';
}

export function createSpotlightStore(db, write, release, clock) {
  const now = () => new Date(clock()).toISOString();
  function round(roundId, at = now()) {
    const found = db.prepare(`${readRounds} WHERE q.id = ?`).get(roundId);
    if (!found) throw new StudioError('Spotlight round not found.', 404);
    return { ...found, phase: phase(found, at) };
  }
  function tally(roundId) {
    return db.prepare(`SELECT ${entryFields}, e.consent_at, e.withdrawn_at, ${visibleEntry} AS eligible,
        (SELECT count(*) FROM spotlight_vote b WHERE b.entry_id = e.id) AS votes
      ${fromEntry} WHERE e.round_id = ? ORDER BY ${entryOrder}`).all(roundId);
  }
  function winner(roundId) {
    return db.prepare(`${readWinners} AND w.round_id = ?`).get(roundId);
  }

  return {
    rounds(includeCertified = false) {
      const at = now();
      const query = includeCertified ? 'ORDER BY q.opens_at DESC, q.id' : 'WHERE w.round_id IS NULL AND q.cancelled_at IS NULL ORDER BY q.opens_at, q.id';
      return db.prepare(`${readRounds} ${query}`).all()
        .map(item => ({ ...item, phase: phase(item, at) }));
    },
    featured() {
      return db.prepare(`${readWinners} ORDER BY w.certified_at DESC, w.round_id LIMIT 1`).get();
    },
    archive(number = 1) {
      const size = 24;
      const offset = (number - 1) * size;
      if (!Number.isSafeInteger(number) || number < 1 || !Number.isSafeInteger(offset)) throw new StudioError('Choose a valid archive page.');
      const rows = db.prepare(`${readWinners} ORDER BY w.certified_at DESC, w.round_id LIMIT ? OFFSET ?`).all(size + 1, offset);
      return { rows: rows.slice(0, size), number, hasNext: rows.length > size };
    },
    publicRound(roundId, accountId) {
      const item = round(roundId);
      if (item.phase === 'cancelled') throw new StudioError('This Spotlight round was cancelled.', 404);
      const entries = db.prepare(`SELECT ${entryFields}, EXISTS(SELECT 1 FROM spotlight_vote b WHERE b.entry_id = e.id AND b.account_id = ?) AS selected
        ${fromEntry} WHERE e.round_id = ? AND ${visibleEntry} ORDER BY ${entryOrder}`).all(accountId ?? '', roundId);
      return { item, entries, winner: winner(roundId) };
    },
    operatorRound(roundId) {
      const item = round(roundId);
      const result = db.prepare('SELECT entry_id, votes, note, certified_at FROM spotlight_result WHERE round_id = ?').get(roundId);
      const eligible = item.phase === 'scheduled' ? db.prepare(`SELECT r.id, p.title, v.label
        FROM listing l JOIN release r ON r.id = l.release_id JOIN revision v ON v.id = r.revision_id JOIN project p ON p.id = l.project_id
        WHERE ${publicRelease} AND ${firstPublished} >= ? AND ${firstPublished} < ?
          AND NOT EXISTS (SELECT 1 FROM spotlight_entry e WHERE e.round_id = ? AND e.project_id = p.id)
        ORDER BY p.title COLLATE NOCASE, r.id`).all(item.eligible_from, item.opens_at, roundId) : [];
      return { item, entries: tally(roundId), eligible, result };
    },
    schedule({ title, eligibleFrom, opensAt, closesAt }) {
      const id = randomUUID();
      const eligibility = utc(eligibleFrom, 'first eligible publication');
      const open = utc(opensAt, 'voting opens');
      const close = utc(closesAt, 'voting closes');
      if (eligibility >= open || open <= now() || open >= close) {
        throw new StudioError('Choose an eligibility start before future voting dates, with closing after opening.');
      }
      db.prepare('INSERT INTO spotlight_round (id, title, eligible_from, opens_at, closes_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, required(title, 'Round title', 120), eligibility, open, close);
      return id;
    },
    cancel(roundId) {
      write(() => {
        const at = now();
        const item = round(roundId, at);
        if (item.phase === 'cancelled') return;
        if (item.phase !== 'scheduled') throw new StudioError('A round can be cancelled before voting opens.', 409);
        db.prepare('UPDATE spotlight_round SET cancelled_at = ? WHERE id = ?').run(at, roundId);
      });
    },
    enter(roundId, { releaseId, consent }) {
      if (consent !== 'yes') throw new StudioError('Record creator consent to feature this revision.');
      return write(() => {
        const at = now();
        const item = round(roundId, at);
        if (item.phase !== 'scheduled') throw new StudioError('Entries close when voting opens.', 409);
        const saved = release(releaseId ?? '');
        const existing = db.prepare('SELECT id, release_id, withdrawn_at FROM spotlight_entry WHERE round_id = ? AND project_id = ?')
          .get(roundId, saved.project_id);
        if (existing?.release_id === saved.id && !existing.withdrawn_at) return existing.id;
        if (existing) throw new StudioError('This project already has an entry for this round.', 409);
        const { published } = db.prepare('SELECT min(created_at) AS published FROM release WHERE revision_id = ?').get(saved.revision_id);
        if (!saved.current || published < item.eligible_from || published >= item.opens_at) {
          throw new StudioError('Choose a current release first published within the round’s eligibility window.', 409);
        }
        const id = randomUUID();
        db.prepare('INSERT INTO spotlight_entry VALUES (?, ?, ?, ?, ?, NULL)').run(id, roundId, saved.project_id, saved.id, at);
        return id;
      });
    },
    withdraw(roundId, entryId) {
      const result = db.prepare(`UPDATE spotlight_entry SET withdrawn_at = COALESCE(withdrawn_at, ?) WHERE round_id = ? AND id = ?`)
        .run(now(), roundId, entryId);
      if (!result.changes) throw new StudioError('Spotlight entry not found.', 404);
    },
    vote(roundId, entryId, accountId, intent) {
      choice(intent, decisions, 'Spotlight vote action');
      write(() => {
        if (round(roundId).phase !== 'voting') throw new StudioError('Voting is closed for this round.', 409);
        const entry = db.prepare('SELECT release_id FROM spotlight_entry WHERE round_id = ? AND id = ? AND withdrawn_at IS NULL').get(roundId, entryId);
        if (!entry) throw new StudioError('This Spotlight entry is unavailable.', 404);
        release(entry.release_id);
        if (intent === 'remove') db.prepare('DELETE FROM spotlight_vote WHERE entry_id = ? AND account_id = ?').run(entryId, accountId);
        else db.prepare('INSERT INTO spotlight_vote VALUES (?, ?) ON CONFLICT DO NOTHING').run(entryId, accountId);
      });
    },
    certify(roundId, { entryId, note }) {
      const reason = required(note, 'Certification note', spotlightNoteLimit);
      const id = entryId === 'none' ? null : required(entryId, 'Winner', 36);
      write(() => {
        const at = now();
        const item = round(roundId, at);
        if (item.phase === 'certified') {
          const saved = db.prepare('SELECT entry_id, note FROM spotlight_result WHERE round_id = ?').get(roundId);
          if (saved.entry_id === id && saved.note === reason) return;
        }
        if (item.phase !== 'review') throw new StudioError('Certify a result after voting closes and before a decision has been recorded.', 409);
        let votes = 0;
        if (id !== null) {
          const entries = tally(roundId).filter(entry => entry.eligible);
          const selected = entries.find(entry => entry.id === id);
          if (!selected?.votes || entries.some(entry => entry.votes > selected.votes)) {
            throw new StudioError('Choose an eligible entry with the highest vote count.', 409);
          }
          votes = selected.votes;
        }
        db.prepare('INSERT INTO spotlight_result VALUES (?, ?, ?, ?, ?)').run(roundId, id, votes, reason, at);
      });
    }
  };
}
