import { createHash } from 'node:crypto';
import { required, StudioError } from './studio-fields.mjs';

const text = maxLength => ({ type: 'string', minLength: 1, maxLength });
const object = properties => ({ type: 'object', required: Object.keys(properties), properties, additionalProperties: false });
const shot = object({ title: text(60), picture: text(300), notes: text(200) });
const gestures = ['Tap', 'Choose', 'Press'];

// The chosen planning specialist supplies creative material only. Build
// settings, media, script steps and production permissions come from Studio.
export function productionRequest(kind) {
  const game = kind === 'game';
  if (!game && kind !== 'film') throw new Error('Choose a game or film plan.');
  const format = game ? object({ gesture: { type: 'string', enum: gestures }, target: text(110), response: text(180), check: text(180) })
    : object({ opening: shot, next: shot });
  const guidance = 'Follow the selected mission goal and the original Canvas brief. Use the team discussion as advice. ' +
    'Keep the creator’s actions and cues. Return only JSON. Never claim work has already been produced or tested. ' +
    (game ? 'Give a player one button to tap on a phone. Choose a gesture and name its target, such as the Turn button. ' +
      'Describe what the player immediately sees in response and give one manual check with its expected outcome. Never ask a player to change a design setting. No code or scripts. One short sentence each.' :
      'Plan two consecutive shots. Give each a short title, a specific picture with framing and action, and notes on sound or the transition. Make the chosen timing clear. Use different pictures. No file names, IDs or invented footage. One short sentence per field.');
  function read(answer) {
    try {
      const value = JSON.parse(answer);
      const line = (v, size) => required(v, 'Handoff', size).replace(/\s+/gu, ' ');
      const distinct = (a, b) => {
        const key = s => s.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu, '');
        if (!key(a) || !key(b) || key(a) === key(b)) throw new Error();
      };
      if (game) {
        if (!gestures.includes(value.gesture)) throw new Error();
        const move = value.gesture + ' ' + line(value.target, 110);
        const response = line(value.response, 180);
        const check = line(value.check, 180);
        distinct(move, response);
        return { status: 'completed', answer: `First move · ${move}\nResponse · ${response}\nTry this · ${check}`,
          data: { productionHandoff: { kind, move, response, check } } };
      }
      const shots = [value.opening, value.next].map(item => ({
        title: line(item.title, 60), picture: line(item.picture, 300), notes: line(item.notes, 200)
      }));
      distinct(shots[0].picture, shots[1].picture);
      return { status: 'completed', answer: shots.map((s, i) => `${i + 1}. ${s.title}\n${s.picture}\n${s.notes}`).join('\n\n'),
        data: { productionHandoff: { kind, shots } } };
    } catch {
      throw new Error(game ? 'Give the move as a verb and a specific target, e.g. Tap the light. Then give a distinct response and a manual check. Keep each under 15 words.' :
        'Give two different pictures. Include a short title, picture and sound notes for each shot.');
    }
  }
  return { format, guidance, read };
}

// Look up both completed jobs. Neither the current Canvas selection nor any
// submitted text can stand in for the original discussion or its chosen plan.
export function productionHandoff(db, canvasOption, projectId, id, kind, briefId) {
  const row = db.prepare(`SELECT m.brief_id, p.option_index, t.id AS fromTask, t.mission_id AS fromMission,
      s.specialist, j.result -> '$.productionHandoff' AS handoff
    FROM mission m JOIN mission_proposal_draft p ON p.mission_id = m.id
    JOIN mission_task t ON t.id = p.source_task_id
    JOIN mission_task s ON s.mission_id = m.id AND s.position = 1
    JOIN mission_run r ON r.task_id = s.id AND r.state = 'completed'
    JOIN local_job j ON j.id = r.delivery_id AND j.task_id = s.id AND j.status = 'completed'
    WHERE m.project_id = ? AND m.id = ? AND t.input ->> '$.canvasTeamReview.productionKind' = ?`).get(projectId, id, kind);
  if (!row?.handoff || !row.brief_id || (briefId !== undefined && row.brief_id !== briefId)) {
    throw new StudioError('Open a completed team plan for this brief.', 404);
  }
  const plan = canvasOption(projectId, { fromMission: row.fromMission, fromTask: row.fromTask, option: String(row.option_index) });
  const handoff = JSON.parse(row.handoff);
  if (handoff.kind !== kind || plan.briefId !== row.brief_id || plan.canvasReplyPlan.source.kind !== 'brief' ||
      plan.canvasReplyPlan.team?.missionId !== row.fromMission || plan.selected.tasks.length !== 1 ||
      plan.selected.tasks[0].specialist !== row.specialist || plan.selected.tasks[0].action !== 'plan') {
    throw new StudioError('The original production plan is unavailable.', 409);
  }
  const snapshot = { id, briefId: plan.briefId, title: plan.selected.title, goal: plan.selected.goal,
    specialist: row.specialist, handoff };
  return { ...snapshot, digest: createHash('sha256').update(JSON.stringify(snapshot)).digest('hex') };
}
