import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { choice, StudioError } from './studio-fields.mjs';
import { savedPrototype } from './production-handoff.mjs';
import { comparisonLimits } from './revision-comparison.mjs';
import { releaseExperiment } from './release-experiment.mjs';
import { screeningChoice } from './comparison-coaching.mjs';

// The brief remains readable by every existing specialist. Only this relation can
// make a link back to a specific player, clip or time in the private project.
export const canvasNoteSchema = `
  CREATE TABLE canvas_note (
    brief_id TEXT PRIMARY KEY REFERENCES project_brief(id),
    revision_id TEXT NOT NULL REFERENCES revision(id),
    source TEXT NOT NULL CHECK(source IN ('web', 'preview', 'clip', 'revision')),
    clip_id TEXT REFERENCES library_gameplay(version_id),
    position_ms INTEGER CHECK(position_ms BETWEEN 0 AND 86399999),
    CHECK((source = 'clip') = (clip_id IS NOT NULL)),
    CHECK(position_ms IS NULL OR source IN ('preview', 'clip'))
  ) STRICT;
  CREATE TABLE gameplay_finding (
    finding_id TEXT PRIMARY KEY REFERENCES workbench_finding(id),
    clip_id TEXT NOT NULL REFERENCES library_gameplay(version_id)
  ) STRICT;
  PRAGMA user_version = 76;
`;

export const noteLimit = 1500;

// The private working version is a choice among immutable revisions. The
// release listing, execution scope and source workspace have separate owners.
export const canvasVersionSchema = `
  CREATE TABLE canvas_version_change (
    sequence INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('keep', 'restore', 'follow')),
    from_id TEXT NOT NULL,
    revision_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (project_id, from_id) REFERENCES revision(project_id, id),
    FOREIGN KEY (project_id, revision_id) REFERENCES revision(project_id, id)
  ) STRICT;
  CREATE INDEX canvas_version_history ON canvas_version_change(project_id, sequence DESC);
  PRAGMA user_version = 77;
`;

export function createCanvasVersions(db, write, revision) {
  function latest(projectId) {
    return db.prepare('SELECT id, label FROM revision WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(projectId);
  }

  function history(projectId, limit = 10) {
    return db.prepare(`SELECT c.id, c.action, c.created_at, c.from_id, prior.label AS from_label, c.revision_id, chosen.label
      FROM canvas_version_change c JOIN revision prior ON prior.id = c.from_id JOIN revision chosen ON chosen.id = c.revision_id
      WHERE c.project_id = ? ORDER BY c.sequence DESC LIMIT ?`).all(projectId, limit);
  }

  function state(projectId) {
    const newest = latest(projectId);
    if (!newest) return null;
    const [last] = history(projectId, 1);
    const pinned = Boolean(last && last.action !== 'follow');
    const current = pinned ? { id: last.revision_id, label: last.label } : { ...newest };
    const previous = last && last.from_id !== current.id ? { id: last.from_id, label: last.from_label } : null;
    // Include the newest ID because following it can change the target without an explicit choice.
    return { current, pinned, previous, latest: { ...newest }, key: (last?.id ?? 'initial') + '.' + newest.id };
  }

  function change(projectId, { action, revisionId, expected }) {
    return write(() => {
      choice(action, { keep: true, restore: true, follow: true }, 'working version action');
      const saved = state(projectId);
      if (!saved || expected !== saved.key) throw new StudioError('The project changed. Check the working version again.', 409);
      const target = action === 'keep' ? revision(projectId, revisionId ?? '') :
        action === 'restore' ? saved.previous : saved.latest;
      if (!target || target.id !== revisionId || (action === 'follow' ? !saved.pinned : saved.pinned && target.id === saved.current.id)) {
        throw new StudioError('Choose a different working version.', 409);
      }
      db.prepare(`INSERT INTO canvas_version_change (id, project_id, action, from_id, revision_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`).run(randomUUID(), projectId, action, saved.current.id, target.id, new Date().toISOString());
      return state(projectId);
    });
  }

  return { latest, state, change, history };
}

export function createCanvasReader(db, revision) {
  function note(projectId, briefId) {
    const row = db.prepare(`SELECT n.*, b.body, f.outcome FROM canvas_note n
      JOIN project_brief b ON b.id = n.brief_id JOIN revision v ON v.id = n.revision_id
      LEFT JOIN film_outcome_note f ON f.brief_id = n.brief_id
      WHERE b.project_id = ? AND v.project_id = ? AND b.id = ?`).get(projectId, projectId, briefId);
    if (!row) return;
    const { outcome, ...post } = row;
    const link = db.prepare('SELECT check_id, observation_id FROM team_check_note WHERE brief_id = ?').get(briefId);
    if (link) post.teamCheck = { id: link.check_id, observation: link.observation_id };
    return outcome ? { ...post, filmOutcome: JSON.parse(outcome) } : post;
  }

  // A finish page initially needs just the count. Fetch private words
  // only on request and always on the chosen revision of this project.
  function notes(projectId,revisionId,page){
    revision(projectId,revisionId);
    const select=` FROM canvas_note n JOIN project_brief b ON b.id=n.brief_id
      WHERE b.project_id=? AND n.revision_id=? AND n.source IN ('preview','web','clip')`;
    const {count}=db.prepare('SELECT count(*) count'+select).get(projectId,revisionId);
    if(!page)return {count};
    const limit=6,start=(page-1)*limit;
    if(!Number.isSafeInteger(page)||page<1||start>=count)throw new StudioError('Choose a page of notes in this version.');
    const rows=db.prepare(`SELECT n.brief_id id,n.source,n.position_ms ms,b.body,b.created_at,
      (SELECT mission_id FROM creative_discussion d WHERE d.project_id=b.project_id
        AND d.subject='retest.'||b.id AND d.mission_id IS NOT NULL ORDER BY d.rowid DESC LIMIT 1) AS mission
      ${select} ORDER BY b.rowid DESC LIMIT ? OFFSET ?`).all(projectId,revisionId,limit,start);
    return {count,page,start,rows:rows.map(row=>({...row,body:row.body.slice(row.body.indexOf('\n')+1)}))};
  }

  function outcomes(projectId, revisionId) {
    revision(projectId, revisionId);
    return db.prepare(`SELECT b.id, b.body, f.outcome FROM canvas_note n
      JOIN film_outcome_note f ON f.brief_id = n.brief_id JOIN project_brief b ON b.id = n.brief_id
      WHERE b.project_id = ? AND n.revision_id = ? ORDER BY b.rowid DESC LIMIT 30`)
      .all(projectId, revisionId).map(row => ({ ...row, outcome: JSON.parse(row.outcome) }));
  }

  // A team question is a mission, never a new project brief. Reopen its
  // original view from the first recipient's immutable task snapshot.
  function question(projectId, missionId) {
    const row = db.prepare(`SELECT m.goal, json_extract(t.input, '$.specialistWork.canvasSource.canvasReference') AS ref
      FROM mission m JOIN mission_task t ON m.id = t.mission_id AND t.position = 1
      WHERE m.project_id = ? AND m.id = ? AND json_extract(t.input, '$.canvasQuestion.direct') = 1`).get(projectId, missionId);
    const ref = row?.ref && JSON.parse(row.ref);
    if (!ref?.view) return;
    const { source, clipId, ms } = ref.view;
    return { revision_id: ref.revisionId, source, clip_id: clipId, position_ms: ms, body: '\n' + row.goal };
  }

  function sources(projectId, revisionId, clipId) {
    const selected = revision(projectId, revisionId);
    const { web, preview } = db.prepare(`SELECT EXISTS(SELECT 1 FROM revision_web_build WHERE revision_id = ?) web,
      EXISTS(SELECT 1 FROM revision_preview WHERE revision_id = ?) preview`).get(revisionId, revisionId);
    const clips = db.prepare(`SELECT g.version_id, v.asset_id, g.duration, a.title
      FROM library_gameplay g JOIN library_version v ON v.id = g.version_id JOIN library_asset a ON a.id = v.asset_id
      WHERE g.revision_id = ? ORDER BY g.version_id = ? DESC, v.created_at DESC, v.rowid DESC LIMIT 30`)
      .all(revisionId, clipId ?? '');
    return { selected, web, preview, clips };
  }

  function bind(projectId, { revisionId, source, clipId, positionMs }) {
    const { selected, web, preview, clips } = sources(projectId, revisionId, clipId);
    const clip = source === 'clip' && clips.find(item => item.version_id === clipId);
    if (!(source === 'web' && web || source === 'preview' && preview || clip || source === 'revision') ||
        (clipId && !clip)) throw new StudioError('Choose a saved source on this revision.', 409);
    let ms = null;
    if (positionMs !== undefined && positionMs !== '') {
      if (!(source === 'preview' || clip) || !/^\d{1,8}$/u.test(positionMs) || Number(positionMs) >= 86400000 ||
          (clip && Number(positionMs) > Math.ceil(clip.duration * 1000))) {
        throw new StudioError('Choose a time in the selected footage.');
      }
      ms = Number(positionMs);
    }
    const label = selected.label.replace(/\s+/gu, ' ');
    const view = clip ? 'Gameplay clip ' + clip.version_id : { web: 'Player', preview: 'Preview', revision: 'Revision' }[source];
    const time = ms === null ? '' : ' at ' + (ms / 1000).toFixed(3) + ' s';
    return { revisionId, source, clipId: clip ? clip.version_id : null, ms,
      prefix: `${label} (${revisionId}) · ${view}${time}\n` };
  }

  function attach(projectId, id, binding, created, filmOutcome) {
    if (created && binding) {
      db.prepare('INSERT INTO canvas_note VALUES (?, ?, ?, ?, ?)')
        .run(id, binding.revisionId, binding.source, binding.clipId, binding.ms);
      if (filmOutcome) db.prepare('INSERT INTO film_outcome_note VALUES (?, ?)').run(id, JSON.stringify(filmOutcome));
    } else if (!created) {
      const old = note(projectId, id);
      if (old?.revision_id !== binding?.revisionId || old?.source !== binding?.source ||
          old?.clip_id !== binding?.clipId || old?.position_ms !== binding?.ms ||
          !isDeepStrictEqual(old?.filmOutcome, filmOutcome)) {
        throw new StudioError('That post belongs to another view. Reopen the Canvas.', 409);
      }
    }
  }

  function comparison(projectId, candidate, { revisionId: baseline, noteId }) {
    if (!baseline || !noteId || baseline === candidate) return;
    const original = note(projectId, noteId);
    if (original?.revision_id !== baseline) return;
    const experiment = releaseExperiment(db, projectId, noteId);
    const prior = db.prepare(`SELECT c.id FROM revision_comparison c
      LEFT JOIN release_experiment_comparison x ON x.comparison_id = c.id
      WHERE c.project_id = ? AND c.baseline_id = ? AND c.candidate_id = ?
        AND x.brief_id IS ? ORDER BY c.rowid DESC LIMIT 1`)
      .get(projectId, baseline, candidate, experiment ? noteId : null);
    const text = original.body.slice(original.body.indexOf('\n') + 1);
    const viewer = db.prepare('SELECT 1 FROM first_screening WHERE id = ? AND revision_id = ? AND position_ms = ?')
      .get(noteId, baseline, original.position_ms);
    const link = original.teamCheck;
    return { baseline, candidate, noteId, ...(experiment && { experiment }), ...(viewer && { viewer: true }),
      criterion: experiment?.question ?? (viewer ? 'What did a first-time viewer understand in each cut?' : text.slice(0, comparisonLimits.criterion)), prior: prior?.id,
      ...(link && { checkId: link.id, ms: original.position_ms }), ...(link?.observation && { observation: link.observation }) };
  }

  // A later draft of the same board may have a different shot order.
  function productionDirection(projectId, selected) {
    if (!selected.mission_id) return;
    const game = savedPrototype(db, projectId, selected.id);
    if (game) {
      const pair = comparison(projectId, selected.id, game);
      if (game.firstMove || pair?.experiment) return { firstMove: game.firstMove, comparison: pair };
    }
    const edit = screeningChoice(db, projectId, selected.id);
    if (edit) return { comparison: comparison(projectId, selected.id, edit.review) };
    // Only a render of this copy can continue its comparison. A scene from
    // a branching movie needs reassembly and a new viewer path first.
    const copy = db.prepare(`SELECT x.brief_id AS noteId, n.revision_id AS revisionId
      FROM mission_task t JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
      JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id
      JOIN revision_preview p ON p.id = j.result ->> '$.preview.id' AND p.sha256 = j.result ->> '$.preview.sha256'
      JOIN screening_copy x ON x.cut_id = j.input ->> '$.cutId' AND x.brief_id = t.input ->> '$.screeningNoteId'
      JOIN canvas_note n ON n.brief_id = x.brief_id AND n.source = 'preview'
      WHERE t.mission_id = ? AND p.revision_id = ? AND j.provider = 'ffmpeg' AND j.status = 'completed'`)
      .get(selected.mission_id, selected.id);
    if (copy) return { comparison: comparison(projectId, selected.id, copy) };
    const board = db.prepare(`SELECT b.id, v.version, v.content
      FROM mission_task t JOIN mission_run r ON r.task_id = t.id AND r.state = 'completed'
      JOIN local_job j ON r.delivery_id = j.id AND r.task_id = j.task_id
      JOIN revision_preview p ON j.result ->> '$.preview.id' = p.id
      JOIN storyboard_cut c ON c.cut_id = j.input ->> '$.cutId'
        AND c.storyboard_id = j.input ->> '$.storyboard.id' AND c.version = j.input ->> '$.storyboard.version'
      JOIN storyboard b ON b.id = c.storyboard_id
      JOIN storyboard_version v ON v.storyboard_id = b.id AND v.version = c.version
      WHERE b.project_id = ? AND t.mission_id = ? AND p.revision_id = ?
        AND j.provider = 'ffmpeg' AND j.status = 'completed'`).get(projectId, selected.mission_id, selected.id);
    if (board) {
      const { sourcePlanId, shots, intent } = JSON.parse(board.content);
      if (sourcePlanId) return { storyboard: { id: board.id, version: board.version, sourcePlanId, intent,
        shots: shots.map(({ title, picture, notes }) => ({ title, picture, notes })) } };
    }
  }

  return { note, notes, outcomes, question, sources, bind, attach, productionDirection };
}
