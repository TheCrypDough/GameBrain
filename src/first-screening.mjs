import { randomUUID } from 'node:crypto';
import { bindRetest, reportQuestion } from './impression-retests.mjs';
import { delegationReport } from './creative-guide.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { checkFilmTime, editorialChoices, filmPreview } from './film-feedback.mjs';

export const firstScreeningSchema = `
  CREATE TABLE IF NOT EXISTS first_screening (
    id TEXT PRIMARY KEY,
    revision_id TEXT NOT NULL REFERENCES revision(id),
    position_ms INTEGER NOT NULL CHECK (position_ms BETWEEN 0 AND 86399999),
    observation TEXT NOT NULL,
    muted INTEGER NOT NULL CHECK (muted IN (0, 1)),
    captions INTEGER NOT NULL CHECK (captions IN (0, 1)),
    submitted_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS first_screening_revision ON first_screening(revision_id, submitted_at);
  PRAGMA user_version = 90;
`;

export function viewerReport(row) {
  if (!row) throw new StudioError('Choose a response from this cut.', 409);
  const playback = [row.muted ? 'Muted' : 'Sound on', row.captions ? 'Captions on' : 'Captions off'].join(' · ');
  return { id: row.id, ...(row.question && { question: row.question }), ms: row.position_ms, observation: row.observation, playback,
    muted: Boolean(row.muted), captions: Boolean(row.captions) };
}

export function screeningReport(db, projectId, revisionId, id) {
  filmPreview(db, projectId, revisionId);
  return viewerReport(db.prepare(`SELECT *, ${reportQuestion('viewer')} FROM first_screening WHERE revision_id = ? AND id = ?`).get(revisionId, id));
}

export function createScreeningStore(db, write) {
  return {
    save(projectId, revisionId, film, input, trial) {
      return write(() => {
        const preview = filmPreview(db, projectId, revisionId);
        if (preview.id !== film.media.id || preview.sha256 !== film.media.sha256) {
          throw new StudioError('The screening video changed.', 410);
        }
        const ms = checkFilmTime(preview, input.positionMs, film.measurement);
        const observation = required(input.observation, 'Your note', 320).replace(/\s+/gu, ' ');
        const flag = value => Number(choice(value, { true: true, false: true }, 'playback setting') === 'true');
        const muted = flag(input.muted);
        const captions = flag(input.captions);
        if (captions && !film.captions) throw new StudioError('This video has no caption track.');
        const id = randomUUID();
        db.prepare(`INSERT INTO first_screening (id, revision_id, position_ms, observation, muted, captions, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, revisionId, ms, observation, muted, captions, new Date().toISOString());
        bindRetest(db, trial, projectId, revisionId, id);
      });
    },
    list(projectId, revisionId) {
      filmPreview(db, projectId, revisionId);
      return db.prepare(`SELECT *, ${reportQuestion('viewer')} FROM first_screening WHERE revision_id = ? ORDER BY submitted_at DESC, rowid DESC LIMIT 30`)
        .all(revisionId).map(viewerReport);
    },
    report: (projectId, revisionId, id) => screeningReport(db, projectId, revisionId, id)
  };
}

// Pair each edit with its own control. A guest's mute setting is evidence
// about this moment only. An audio-only edit cannot explain a muted pass.
export function firstScreeningAdvice(roleId, { muted, captions }, crew) {
  if (crew) {
    const lead = editorialChoices({ focus: {
      order: 'which event the viewer thinks came first',
      meaning: 'what the viewer thinks caused the action',
      attention: 'which detail the viewer noticed first',
      emotion: 'how the scene made the viewer feel'
    }, approach: {
      picture: 'a change in visual emphasis',
      ...(!muted && { audio: 'a change to a sound the viewer mentioned' }),
      ...(captions && { text: 'a change in caption wording' })
    } }, (focus, approach) => JSON.stringify({
      'film-director': `Check for a gap between the intent and ${focus}.`,
      editor: `Consider ${approach}. Choose one edit to test the director’s concern.`,
      'sound-effects-designer': `Keep the same playback settings. Design a neutral question about ${focus}.`
    }));
    return { ...lead, read: raw => delegationReport(crew, lead.read(raw).answer) };
  }
  if (roleId === 'film-director') return editorialChoices({ viewer: {
    order: 'Check which part of the action seems complete and which part the viewer expects next.',
    cause: 'Compare the cause the viewer inferred with the one you intended.',
    focus: 'Check what the viewer noticed before the detail you wanted to emphasize.',
    feeling: 'Compare the mood the viewer described with the feeling you wanted.'
  }, risk: {
    guessing: 'A correct prediction might be a guess. Ask what led to it.',
    reversal: 'A clue can suggest the opposite sequence of events.',
    ambiguity: 'The same detail may support two interpretations.',
    prompting: 'Naming the intended feeling could steer the answer.'
  } }, (viewer, risk) => `Audience — ${viewer}\nRisk — ${risk}`);
  if (roleId === 'editor') {
    const changes = {
      emphasis: ['On a copy, crop closer to the detail that carries the meaning.', 'Keep the timing and soundtrack identical.'],
      context: ['Try a wider framing on a copy to show the surrounding action.', 'Keep the timing and soundtrack identical.'],
      light: ['Brighten just the intended point of attention on a copy.', 'Keep the framing, cut and soundtrack identical.'],
      ...(!muted && {
        earlier: ['On a copy, try starting the relevant sound earlier.', 'Use the same sound, volume and pictures.'],
        later: ['On a copy, try starting the relevant sound later.', 'Use the same sound, volume and pictures.'],
        level: ['On a copy, lower the sound that could distract from the picture.', 'Keep the sound timing and pictures identical.']
      }),
      ...(captions && { wording: ['On a copy, clarify one caption near the mark.', 'Keep its timing, picture and sound identical.'] })
    };
    return editorialChoices({ change: changes, purpose: {
      order: 'Test whether the order of events is clearer.',
      cause: 'Test what the viewer thinks caused the change.',
      focus: 'Test which detail the viewer remembers first.',
      feeling: 'Test whether the mood comes across.'
    } }, ([edit, keep], question) => `Edit — ${edit} ${question}\nHold steady — ${keep}`);
  }
  const playback = [muted ? 'muted' : 'with sound', captions ? 'captions on' : 'captions off'].join(', ');
  return editorialChoices({ ask: {
    order: 'What do you expect to happen next?',
    cause: 'What made you think that happened?',
    focus: 'What first caught your attention?',
    feeling: 'How did the scene feel to you?',
    ...(!muted && { sound: 'What did the sound make you expect?' })
  }, compare: {
    inference: 'Compare the two explanations with your intent before revealing it.',
    detail: 'Ask what gave it away. Compare the details each person names.',
    confidence: 'Ask which part felt uncertain. A correct answer can be a guess.'
  } }, (ask, compare) => `Replay check — Show the copy to a new viewer ${playback}. Ask what happened here, then “${ask}” ${compare}`);
}
