import { randomUUID } from 'node:crypto';
import { required, StudioError } from './studio-fields.mjs';
import { canConsultSpecialists, findSpecialist } from './specialist-roster.mjs';
import { endFrame, secondBell, shotLength } from './cast/gust-motion.mjs';

export const inputCrew = ['editor','controls-designer','godot-specialist','independent-evidence-reviewer'];
export const observationKeys = ['requestId','scopeId','key','cause','handover','turn','through','note','film','play'];
const e = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const invalid = () => new StudioError('Choose a moment from Watch & play. Keep the handoff and your turn separate.');

function frame(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,8})$/u.test(value)) throw invalid();
  return Number(value);
}

export function observedHandoff({ cause, handover, turn, through }) {
  const given = frame(handover);
  const end = frame(through);
  const acted = turn === 'wait' ? null : frame(turn);
  if ((cause !== 'bell' && cause !== 'skip') || (cause === 'bell' ? given !== secondBell : given >= secondBell) ||
      end < given || acted !== null && (acted < given || acted > end || end >= shotLength(acted))) throw invalid();
  return { cause, handover: given, turn: acted, through: end };
}

export function observedLabel({ cause, handover, turn, through }) {
  const control = (cause === 'skip' ? 'Skip gave control' : 'The bell gave control') + ' at frame ' + handover + '. ';
  if (turn === null) return control + 'No turn through frame ' + through + '.';
  return control + (turn === handover ? 'A separate press turned Mina in that same frame.' :
    'A fresh press turned Mina at frame ' + turn + '.');
}

// Keep literal rehearsal frames on the private record. Give the crew the
// order of events so a sample time cannot become a cue for another project.
export function inputLesson({ target, version, score, sample, note }) {
  const { cause, handover, turn, through } = sample;
  const control = cause === 'skip' ? 'Skip before the authored cue' : 'Automatic at the authored cue';
  const response = turn === null ? (through >= endFrame ? 'No action even after the film ending' : 'No action yet')
    : turn === handover ? 'A fresh press in the same frame as the handoff'
    : turn >= endFrame ? 'A fresh press after the film ending'
    : turn < secondBell ? 'A fresh press before the authored cue' : 'A fresh press after control returned';
  return { target, version, score, control, response, note };
}

export function checkPracticeContent(ticket, practice) {
  const sample = observedHandoff(Object.fromEntries(Object.entries(practice.sample ?? {}).map(([k,v])=>[k, v===null?'wait':String(v)])));
  return { kind:'control', report:ticket.id, key:ticket.key, scene:ticket.scene, brief:ticket.problem,
    target:ticket.target, version:ticket.version, score:ticket.score, sample, note:required(practice.note,'Your observation',260) };
}

export function controlDebriefForm(ticket, scope, configured) {
  const intro = '<section class="return" id="input-review"><h2>Ask the crew about this moment</h2>';
  if (!configured || !canConsultSpecialists(scope)) return intro + '<p>Allow local specialist planning to bring a moment back to your team.</p></section>';
  const names = ['project-lead', ...inputCrew].map(id => e(findSpecialist(id).name)).join(' → ');
  return intro + `<p>${names}</p>
    <form id="input-note" method="post">
      <input type="hidden" name="scopeId" value="${e(scope.id)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="key" value="${e(ticket.key)}">
      <input type="hidden" name="cause"><input type="hidden" name="handover">
      <input type="hidden" name="turn"><input type="hidden" name="through">
      <p id="input-instructions">Choose Watch &amp; play above. When you have control, mark your wait or your turn.</p>
      <button type="button" id="capture-input" disabled>Mark this moment</button>
      <div id="input-details" hidden>
        <p id="selected-input" role="status"></p>
        <label>What did you notice?<textarea name="note" rows="3" maxlength="260" required placeholder="I saw the camera change, but I was still waiting for permission to move."></textarea></label>
        <fieldset><legend>Keep these two cues separate in my project</legend>
          <label>Film cue<input name="film" maxlength="72" required value="The cut ends"></label>
          <label>Player action<input name="play" maxlength="72" required value="A new press after control returns"></label>
        </fieldset>
        <details><summary>Review what goes to the team</summary>
          <p>${e(ticket.problem)}</p><p>Godot ${e(ticket.version)} · ${e(ticket.target)}</p><p>${e(ticket.score)}</p>
          <p>Studio saves the exact frames here. The team gets the order of events, your note and cues, the question and the measured Godot scores. Specialists can use their assigned project guides. They receive no recording or original research excerpts.</p>
        </details>
        <button type="submit">${scope.mode === 'yolo' ? 'Queue the team debrief now' : 'Draft a team debrief'}</button>
        <p role="status" id="input-status"></p>
      </div>
    </form></section><script type="module" src="/cast/input-note.mjs"></script>`;
}

export function debriefQuestion({ brief, version, target, score, sample, note }) {
  return `${brief}
Godot ${version} · ${target}
${score}
My browser rehearsal · 24 fps · The film cue was frame ${secondBell}. ${observedLabel(sample)}
My note · ${note}
Help me test the handoff in my own scene. Keep this rehearsal separate from the project.`;
}

export function debriefSource(ticket, fields) {
  if (fields.key !== ticket.key) throw new StudioError('Return to the latest Godot input report.', 409);
  const sample = observedHandoff(fields);
  const note = required(fields.note, 'Your observation', 260);
  const practice = { scene:ticket.scene, kind:'control', report:ticket.id, key:ticket.key, brief:ticket.problem,
    target:ticket.target, version:ticket.version, score:ticket.score, sample, note };
  const question = debriefQuestion(practice);
  return {
    fields: { scopeId: fields.scopeId, ...Object.fromEntries(inputCrew.map(id => ['role-'+id, 'yes'])) },
    source: { kind:'direct', handoffLead:'project-lead', requestId:fields.requestId, practice, question,
      watchPlay:{ film:fields.film, play:fields.play } }
  };
}
