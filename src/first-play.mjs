import { randomBytes, randomUUID } from 'node:crypto';
import { editionSubject } from './story-lab/first-reader.mjs';
import { audienceSubject } from './invitation-responses.mjs';
import { bindRetest, guestInstructions, reportQuestion } from './impression-retests.mjs';
import { screeningTime, teaserQuestion, teaserSubject } from './teaser-responses.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { readMove, moveText } from './cue-moves.js';

export const firstPlaySchema = `
  CREATE TABLE IF NOT EXISTS first_play (
    id TEXT PRIMARY KEY,
    comparison_id TEXT NOT NULL REFERENCES revision_comparison(id),
    revision_id TEXT NOT NULL REFERENCES revision(id),
    reaction TEXT NOT NULL CHECK (reaction IN ('clear', 'guessed', 'stuck')),
    observation TEXT NOT NULL,
    exit TEXT CHECK (exit IN ('ended', 'skipped')),
    muted INTEGER CHECK (muted IN (0, 1)),
    move TEXT,
    submitted_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS first_play_review ON first_play(comparison_id, submitted_at);
  PRAGMA user_version = 89;
`;

export const reactions = { clear: 'I knew what to do', guessed: 'I guessed', stuck: 'I got stuck' };

export function readGuestResponse(input) {
  const reaction = choice(input.reaction, reactions, 'response');
  const observation = required(input.observation, 'Your note', 320).replace(/\s+/gu, ' ');
  const exit = input.exit ? choice(input.exit, { ended: true, skipped: true }, 'exit') : null;
  if (exit ? !['true', 'false'].includes(input.muted) : input.muted || input.move) {
    throw new StudioError('Check the scene details before sharing.');
  }
  const muted = exit ? Number(input.muted === 'true') : null;
  let move;
  if (input.move) {
    try { move = readMove(JSON.parse(input.move)); } catch { /* Validate the parsed suggestion below. */ }
    if (!move || Number(move.muted) !== muted) throw new StudioError('Uncheck the move and try again.');
  }
  return { reaction, observation, exit, muted, move: move ? JSON.stringify(move) : null };
}

export function firstPlayReport(saved, row) {
  const marker = row.revision_id === saved.baseline_id;
  const exit = row.exit === 'ended' ? 'Full playback' : row.exit === 'skipped' ? 'Skip' : 'No scene exit reported';
  const move = row.move && JSON.parse(row.move);
  return { id: row.id, ...(row.question && { question: row.question }), cue: marker ? 'Marker' : 'Sound', exit: exit + (row.muted ? ' · Muted' : ''),
    reaction: reactions[row.reaction], observation: row.observation, move: move && moveText(move),
    check: !row.exit ? 'Ask what they tried before reaching the scene. Test the route to it first.'
      : row.reaction === 'stuck' ? 'Watch where a new player looks when control returns. Check whether the cue points to an available action.'
      : row.reaction === 'guessed' ? 'Ask what they expected before acting. A successful move can still be a guess.'
      : 'Try the other cue with a different new player. Check whether they can explain the next action.' };
}

export function createFirstPlayStore(db, write, get, cuePair) {
  return {
    save(projectId, comparisonId, revisionId, input, trial) {
      return write(() => {
        const saved = get(projectId, comparisonId);
        if (![saved.baseline_id, saved.candidate_id].includes(revisionId) || !cuePair(projectId, comparisonId)) {
          throw new StudioError('Reopen the cue comparison.', 409);
        }
        const { reaction, observation, exit, muted, move } = readGuestResponse(input);
        const id = randomUUID();
        db.prepare(`INSERT INTO first_play (id, comparison_id, revision_id, reaction, observation, exit, muted, move, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, comparisonId, revisionId, reaction, observation, exit,
            muted, move, new Date().toISOString());
        bindRetest(db, trial, projectId, revisionId, id, comparisonId);
      });
    },
    list(projectId, comparisonId) {
      const saved = get(projectId, comparisonId);
      return db.prepare(`SELECT *, ${reportQuestion('player')} FROM first_play WHERE comparison_id = ? ORDER BY submitted_at DESC, rowid DESC LIMIT 30`)
        .all(comparisonId).map(row => firstPlayReport(saved, row));
    },
    report(projectId, comparisonId, id) {
      const saved = get(projectId, comparisonId);
      const row = db.prepare(`SELECT *, ${reportQuestion('player')} FROM first_play WHERE comparison_id = ? AND id = ?`).get(comparisonId, id);
      if (!row) throw new StudioError('Choose a response from this comparison.', 409);
      return firstPlayReport(saved, row);
    }
  };
}

// Only submitted responses persist. An invitation, a media URL and the right
// to send a single response are distinct and expire with the host session.
const key = () => randomBytes(24).toString('base64url');
export const retestSubject = (id, side) => 'retest:' + id + ':' + side;
export const choiceSubject = revisionId => 'choice:' + revisionId;
export const returnSubject = reportId => 'return:' + reportId;
export function guestChannel(item) {
  if (item.reader) return 'invitation';
  if (item.edition) return 'reader';
  if (item.choice) return 'choice';
  return item.film ? 'screening' : 'play';
}
export function createFirstPlays({ sessions, clock, comparisons, firstScreenings, choiceResponses, firstReaders, teaserResponses, returnFeedback, screenings, reserveScreening }) {
  const invites = new Map();
  function end(item) {
    if (item.screen) screenings.delete(item.screen);
    invites.delete(item.id);
  }
  function guard(item, check) {
    item.check = () => {
      try { check(); }
      catch (error) {
        if (!(error instanceof StudioError)) throw error;
        end(item);
        throw new StudioError('This invitation has ended.', 410);
      }
    };
  }
  function prune() {
    const now = clock();
    const hosts = new Set(sessions.list().map(session => session.id));
    for (const item of invites.values()) {
      if (item.until <= now || !hosts.has(item.sessionId) || (item.screen && !screenings.has(item.screen))) end(item);
    }
  }
  function current(session, id) {
    prune();
    const item = [...invites.values()].find(entry => entry.sessionId === session.id && entry.subject === id);
    try {
      item?.check?.();
    } catch (error) {
      if (!(error instanceof StudioError)) throw error;
      end(item);
      return;
    }
    return item;
  }
  function open(session, projectId, subject, data) {
    if (current(session, subject)) throw new StudioError('Close the current link before creating another.', 409);
    if (data.trial) {
      if ([...invites.values()].some(item => item.subject === subject)) {
        throw new StudioError('Another Studio session has an invitation open for this version.', 409);
      }
      const { id, side } = data.trial;
      const trial = comparisons.impressions.retests.read(projectId, data.comparisonId, id);
      if (trial[side]) throw new StudioError('This version already received a response. Refresh the retest.', 409);
    }
    if (invites.size >= 32) throw new StudioError('Close another invitation first.', 429);
    const item = { id: randomUUID(), origin: session.origin, sessionId: session.id, projectId, subject,
      ...data, until: clock() + 15 * 60_000, invite: key() };
    invites.set(item.id, item);
    return item;
  }
  return {
    current,
    inviteReturn(session, projectId, { original, check, report }) {
      open(session, projectId, returnSubject(report.id), { reportId: report.id, revisionId: original.id,
        build: original.build, event: check.event });
    },
    invite(session, projectId, saved, pair, side, build, trial) {
      open(session, projectId, trial ? retestSubject(trial.id, trial.side) : saved.id, { trial, comparisonId: saved.id,
        revisionId: side === 'marker' ? saved.baseline_id : saved.candidate_id,
        build, event: pair.event, side });
    },
    inviteChoice(session, projectId, revisionId, build, paths) {
      const manifest = paths.values().next().value.reference.manifest;
      open(session, projectId, choiceSubject(revisionId), { revisionId, build, choice: { paths, manifest } });
    },
    inviteFilm(session, projectId, revisionId, film, trial) {
      open(session, projectId, trial ? retestSubject(trial.id, trial.side) : 'film:' + revisionId,
        { revisionId, film, trial, comparisonId: trial?.comparisonId });
    },
    inviteReader(session, projectId, revisionId, reader, preview, check) {
      const subject = audienceSubject(reader.assetId, reader.slot);
      const item = open(session, projectId, subject, { revisionId, reader, ...preview });
      guard(item, check);
    },
    inviteEdition(session, projectId, revisionId, edition) {
      edition.check();
      const item = open(session, projectId, editionSubject(revisionId), { revisionId, edition, build: edition.build });
      guard(item, edition.check);
    },
    inviteTeaser(session, projectId, revisionId, render) {
      open(session, projectId, teaserSubject(render.id), { revisionId, teaserId: render.id,
        film: { media: render.preview, durationMs: screeningTime(render) } });
    },
    film(origin, nonce) {
      prune();
      const item = [...invites.values()].find(entry => entry.origin === origin && entry.film && nonce && entry.mediaKey === nonce);
      if (!item) throw new StudioError('This screening has ended.', 410);
      item.check?.();
      return item.film;
    },
    cancel(session, subject, id) {
      const item = current(session, subject);
      if (!item || item.id !== id) throw new StudioError('This invitation has ended.', 409);
      end(item);
    },
    respond(origin, input, channel = 'play', responses) {
      prune();
      const { action, token } = input;
      const item = token && [...invites.values()].find(entry =>
        entry.origin === origin && guestChannel(entry) === channel &&
        (action === 'start' ? entry.invite : entry.reply) === token);
      let film = channel === 'screening';
      if (!item) throw new StudioError(film ? 'This screening is closed or already in use.' : 'This playtest is closed or already in use.', 410);
      if (action !== 'leave') item.check?.();
      // Show just one message first. The expectation stays on the guest's
      // device until they explicitly send both answers together.
      if (action === 'start' && item.reader) {
        item.invite = undefined;
        item.reply = key();
        return { token: item.reply, medium: item.reader.medium, ...item.reader.words };
      }
      if (action === 'reveal' && item.reader && item.revealed) return item.revealed;
      const reveal = action === 'reveal' && item.reader;
      if (action === 'start' || reveal) {
        if (reveal) film = Boolean(item.film);
        if (!film && item.reader?.medium !== 'words') reserveScreening();
        const access = result => {
          if (reveal) item.revealed = result;
          return result;
        };
        if (reveal) {
          if (item.reader.medium === 'words') return access({ token: item.reply });
        } else {
          item.invite = undefined;
          item.reply = key();
        }
        const plan = item.reportId ? { instruction: 'Play at your own pace. Finish when you have tried the game or get stuck.',
          question: 'What did you try after the scene? If you got stuck earlier, where did that happen?' }
          : item.teaserId ? { question: teaserQuestion, muted: false,
          instruction: 'Watch the clip once. Then mark the moment that shaped your expectation.' } : item.trial ? guestInstructions(item.trial) : {};
        if (film) {
          item.mediaKey = key();
          const { durationMs, captions } = item.film;
          return access({ src: '/first-screening/' + item.mediaKey, token: item.reply, durationMs, ...plan,
            ...(captions && { track: { language: captions.language, burned: captions.burned } }) });
        }
        item.screen = randomBytes(16).toString('base64url');
        const { sessionId, revisionId, until, build, event } = item;
        screenings.set(item.screen, { origin, sessionId, revisionId, until, build, firstPlay: true, check: item.check });
        // Only the public labels already in the player go to the guest.
        if (item.choice) plan.paths = [...item.choice.paths.values()].map(({ reference }) => {
          const { key, from, action, to, trigger } = reference;
          return { key, from, action, to, trigger };
        });
        return access({ src: '/screen-assets/' + item.screen + '/', event, token: item.reply, ...plan });
      }
      if (action === 'active') return { active: true };
      if (action === 'send' && item.reader) {
        if (!item.revealed) throw new StudioError('Read the invitation first.', 409);
        responses.save(item.projectId, item.reader, input);
      } else if (action === 'send' && item.reportId) returnFeedback.save(item.projectId, item.reportId, item.revisionId, input);
      else if (action === 'send' && item.edition) firstReaders.save(item.projectId, item.revisionId, item.edition, input);
      else if (action === 'send' && item.choice) choiceResponses.save(item.projectId, item.revisionId, item.choice, input);
      else if (action === 'send' && item.teaserId) teaserResponses.save(item.projectId, item.revisionId, item.teaserId, item.film, input);
      else if (action === 'send' && film) firstScreenings.save(item.projectId, item.revisionId, item.film, input, item.trial);
      else if (action === 'send') comparisons.firstPlays.save(item.projectId, item.comparisonId, item.revisionId, input, item.trial);
      else if (action !== 'leave') throw new StudioError('Choose whether to send a note.');
      end(item);
      return { closed: true };
    }
  };
}
