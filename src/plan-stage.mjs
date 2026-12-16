import { stageOptions, stageSettings } from './animatic.mjs';
import { choice, StudioError } from './studio-fields.mjs';
import { cueTime } from './stage-sound.mjs';
import { openingId } from './creator-choice.mjs';

// Order is part of the proposal. The two endings are alternatives, never
// adjacent shots in a film. Labels are display text, not lookup keys.
export const stageSlots = ['opening', 'first', 'second'];
export const stageActions = { team: 'Stage the choices', scenes: 'Render playable scenes', sound: 'Retimed scene',
  first: 'Film · first ending', second: 'Film · second ending' };

export function stageTitles(plan) {
  return [plan.opening, ...plan.choices.map(item => item.outcome)];
}

export function stageBoard(plan) {
  return { staging: true, title: plan.opening, format: 'landscape',
    intent: 'Shot 1 leads to either shot 2 or shot 3. The two endings are alternatives. ' + plan.goal,
    shots: stageTitles(plan).map((title, i) => ({ title, picture: title,
      notes: i ? 'Outcome of “' + plan.choices[i - 1].action + '”' + (i === plan.waitChoice ? ' (also without input).' : '.')
        : plan.waitChoice && plan.mode === 'during' ? 'Keep the choices readable over the opening.' : 'Hold the last frame for the decision.' })) };
}

export function planStageRequest(planId, fields, original) {
  const { requestId, scopeId } = fields;
  const intent = choice(fields.intent, stageActions, 'stage action');
  const source = { planId, intent, requestId, scopeId };
  if (intent === 'sound') {
    if (!original || original.planId !== planId) throw new StudioError('Open the recorded scene in the film editor.', 409);
    const { index, shots, teamId, renderId } = original;
    const cue = choice(fields.cue, stageOptions.cue, 'sound timing');
    if (shots[index].sound === 'silence' || cueTime(shots[index]) === cueTime({ ...shots[index], cue })) {
      throw new StudioError('Choose a different start for an audible sound.');
    }
    return { ...source, index, renderId, ...(teamId && { teamId }),
      shots: shots.map((shot, i) => i === index ? { ...shot, cue } : shot) };
  }
  if (intent === 'team') return source;
  const shots = stageSlots.map((_, i) => stageSettings(Object.fromEntries(
    Object.keys(stageOptions).map(key => [key, fields[key + i]]))));
  return { ...source, shots, ...(fields.teamId && { teamId: fields.teamId }) };
}

export function stageOutputs(plan, request) {
  const { shots, intent } = request;
  const titles = stageTitles(plan);
  if (intent === 'sound') {
    const shot = shots[request.index];
    return [{ title: titles[request.index] + ' · ' + stageOptions.cue[shot.cue], shots: [shot] }];
  }
  if (intent === 'scenes') return shots.map((shot, i) => ({ title: titles[i], shots: [shot] }));
  const end = stageSlots.indexOf(intent);
  return [{ title: titles[0] + ' → ' + titles[end], shots: [shots[0], shots[end]] }];
}

export function stageTeamShots(artist, editor) {
  return stageSlots.map((_, i) => {
    const key = 'shot' + (i + 1);
    return stageSettings({ ...artist.picks[key], ...editor.picks[key] });
  });
}

// Supply render IDs to the editor only while the three placements are
// unchanged. Never merge by array position into a renamed or rerouted draft.
export function stagePlacements(plan, draft, renders) {
  if (!renders || renders.length !== 3) throw new StudioError('Finish rendering all three scenes first.', 409);
  if (!draft) return renders.map(item => item.id);
  const byId = new Map(draft.scenes.map(scene => [scene.id, scene]));
  const opening = byId.get('s1');
  const matches = openingId(plan) && openingId(draft.direction) === openingId(plan) && draft.opening === 's1' && draft.scenes.length === 3 &&
    opening?.label === plan.opening && opening.choices.length === 2 && plan.choices.every(({ action, outcome }, i) => {
      const id = 's' + (i + 2), end = byId.get(id);
      return opening.choices[i].label === action && opening.choices[i].next === id && end?.label === outcome && !end.choices.length;
    });
  if (!matches) throw new StudioError('Your draft has a different structure. Choose these renders individually in the film editor.', 409);
  return renders.map((item, i) => byId.get('s' + (i + 1)).renderId || item.id);
}
