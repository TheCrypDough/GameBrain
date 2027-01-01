import { createHash } from 'node:crypto';
import { creativeGuides } from './creative-guide.mjs';
import { gamePlaytest, scanControls, openingControls } from './game-playtest.mjs';
import { outcomeLabel, outcomeTiming } from './film-outcomes.mjs';
import { findSpecialist } from './specialist-roster.mjs';
import { StudioError } from './studio-fields.mjs';
import { webBuildFingerprint } from './web-build.mjs';

// Read the proposal as it was dispatched. The current idea, working version,
// most recent discussion and editable storyboard can all have moved on.
export function createRevisionCrew(db, canvas, playableFilms, canvasOption) {
  function resolve(projectId, revisionId, source) {
    const row = db.prepare(`SELECT v.id, v.label, v.mission_id, p.media, b.build, a.sha256
      FROM revision v JOIN project p ON p.id = v.project_id
      LEFT JOIN revision_web_build b ON b.revision_id = v.id
      LEFT JOIN revision_preview a ON a.revision_id = v.id
      WHERE v.project_id = ? AND v.id = ?`).get(projectId, revisionId);
    if (!row || !['game', 'film'].includes(row.media)) return;
    const web = source === 'web' && row.build && JSON.parse(row.build);
    const film = source === 'preview' && row.sha256;
    const external = source === 'revision' && !row.build && !row.sha256;
    if (!web && !film && !external) return;
    const format = web?.playableFilm ? 'interactive' : external ? row.media : film && row.media === 'film' ? 'film' : 'game';
    const origin = format === 'interactive' && playableFilms.origin(projectId, revisionId);
    const direction = !origin && !external && canvas.productionDirection(projectId, row);
    const move = web && direction?.firstMove;
    const board = film && direction?.storyboard;
    const planId = origin?.id || move?.id || board?.sourcePlanId;
    const guide = creativeGuides[format];
    const crew = { revisionId, source, format, manifest: web ? webBuildFingerprint(web) : film || undefined,
      label: row.label, planId, version: origin?.version ?? board?.version };
    if (planId && !origin?.creatorChoice) {
      const parent = db.prepare(`SELECT lead.id AS fromTask, lead.mission_id AS fromMission,
          d.option_index AS choice, m.title, m.brief_id
        FROM mission m JOIN mission_proposal_draft d ON d.mission_id = m.id
        JOIN mission_task lead ON lead.id = d.source_task_id
        WHERE m.project_id = ? AND m.id = ?`).get(projectId, planId);
      if (!parent) return;
      const plan = canvasOption(projectId, { ...parent, option: String(parent.choice) });
      const { team, source: first } = plan.canvasReplyPlan;
      if (team?.missionId !== parent.fromMission || first.kind !== 'brief' || first.postId !== parent.brief_id) return;
      const members = team.replies.map(reply => reply.roleId);
      if (members[0] === guide.lead) {
        crew.delegate = format;
        members.shift();
      }
      crew.roles = members;
      crew.title = parent.title;
      crew.goal = plan.selected.goal;
      crew.original = true;
    } else {
      // Imported work and an opening written by the creator have no original
      // planning team. Show the proposed recipients before anything is shared.
      crew.delegate = format;
      crew.roles = guide.team.map(([role]) => role);
      if (origin?.creatorChoice) {
        const choice = playableFilms.choices.get(projectId, origin.id);
        crew.title = choice.title;
        crew.goal = choice.goal;
      }
    }
    if (move) crew.check = [move.move, move.response, move.check].join(' · ');
    if (board) crew.check = `Storyboard v${board.version} · ${board.intent}`;
    function identify(team) {
      const members = team.delegate ? [guide.lead, ...team.roles] : team.roles;
      if (team.roles.length < 2 || new Set(members).size !== members.length || members.some(id => !findSpecialist(id))) return;
      team.members = members.map(id => findSpecialist(id).name);
      team.key = createHash('sha256').update(JSON.stringify(team)).digest('hex');
      return team;
    }
    const exercise = !crew.original && format === 'game' && web && gamePlaytest(db, projectId, revisionId, web);
    if (!exercise) return identify(crew);
    // A saved discussion owns its original team and key, including retests.
    // Only offer a different team when no generic review was ever started.
    const generic = identify({ ...crew });
    if (latest(projectId, revisionId, generic.key)) return generic;
    const type = !web.cinematic && !web.storyPaths && web.provenance?.source;
    const playtest = type === 'scan-game' ? 'scan' : type === 'title-game' ? 'opening' : 'game';
    return identify({ ...crew, ...exercise, playtest });
  }

  function latest(projectId, revisionId, key, resultId) {
    if (!/^[0-9a-f]{64}$/u.test(key ?? '')) return;
    return db.prepare(`SELECT m.id, m.state, m.goal, r.state AS delivery, t.specialist, t.id AS taskId,
        (SELECT json_group_object(option_index, mission_id) FROM mission_proposal_draft
          WHERE source_task_id = t.id) AS drafts,
        CASE WHEN r.state = 'completed' THEN r.answer END AS answer,
        CASE WHEN r.state = 'completed' THEN j.result -> '$.leadProposal' END AS proposal,
        first.input ->> '$.specialistWork.canvasSource.revisionReview.mark' AS mark,
        first.input ->> '$.specialistWork.canvasSource.revisionReview.testId' AS testId,
        first.input ->> '$.specialistWork.canvasSource.revisionReview.resultId' AS resultId
      FROM mission m JOIN mission_task first ON first.mission_id = m.id AND first.position = 1
      JOIN mission_task t ON t.mission_id = m.id
      LEFT JOIN mission_run r ON r.task_id = t.id
      LEFT JOIN local_job j ON j.id = r.delivery_id AND j.task_id = t.id AND j.status = 'completed'
      WHERE m.project_id = ? AND first.input ->> '$.specialistWork.canvasSource.revisionReview.key' = ?
        AND first.input ->> '$.specialistWork.canvasSource.canvasReference.revisionId' = ?
        AND (? IS NULL OR first.input ->> '$.specialistWork.canvasSource.revisionReview.resultId' = ?)
      ORDER BY m.rowid DESC, r.state = 'completed' DESC, t.position DESC LIMIT 1`)
      .get(projectId, key, revisionId, resultId ?? null, resultId ?? null);
  }
  return { resolve, latest };
}

export function revisionReviewSource(crew, reference, outcome) {
  const time = reference.view.ms;
  if (crew.format === 'interactive' ? !outcome || outcome.manifest !== crew.manifest : outcome) {
    throw new StudioError('Select the exact path you tried on this playable film.', 409);
  }
  const mark = outcome ? outcomeLabel(outcome) + ' · ' + outcomeTiming(outcome)
    : time !== null ? (time / 1000).toFixed(3) + ' s' : 'Whole revision';
  const body = [crew.label, mark, crew.title, crew.goal, crew.check, crew.playtest === 'scan' && scanControls,
    crew.playtest === 'opening' && openingControls].filter(Boolean).join('\n');
  return { kind: 'direct', author: crew.original ? 'Chosen plan' : 'Saved revision', body,
    revisionReview: { key: crew.key, planId: crew.planId, mark, ...(crew.playtest && { playtest: crew.playtest }),
      ...(crew.openingGenre && { openingGenre: crew.openingGenre }) },
    canvasReference: { ...reference, ...(outcome && { filmOutcome: outcome }) } };
}
