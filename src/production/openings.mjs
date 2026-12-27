import {cutAdvice} from './story-meeting.mjs';

// Only a first discussion carries three named contributions and a sentence
// from the creator. Keep the risk, rationale and other option in the rail.
export function rehearsalBrief(idea,{storyAnchor:line},{storyDraft,goal}){
  if(!line||typeof line!=='string'||!idea.body.includes(line)||!storyDraft)return;
  const {book,film,game}=storyDraft;
  if(![book,film,game].every(part=>typeof part==='string'&&part.trim()===part&&part.length>0))return;
  const proposal=`Book · ${book}\nFilm · ${film}\nGame · ${game}`;
  if(proposal!==goal)return;
  const brief=`From my pitch · ${line}\n\nCrew proposal\n${proposal}`;
  if(brief.length<=1100&&brief.isWellFormed()&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(brief))return brief;
}

function ready(idea,mission,plan) {
  return idea && idea.intro_mission === mission.id && mission.project_id === idea.project_id &&
    mission.complete && !mission.stale && [1,2].includes(plan?.recommendation) && plan.options.length === 2 &&
    plan.options.every(option => rehearsalBrief(idea,plan,option));
}

// The lead proposed alternatives. Putting them together is a private timing
// exercise. Neither choice changes the recommended opening or the release.
export function openingCut(idea,mission,plan,first) {
  if (!ready(idea,mission,plan) || ![0,1].includes(first)) return;
  const shots = plan.options.map(({storyDraft},i) => ({
    title: i ? 'Wide shot' : 'Close detail',
    picture: storyDraft.film, notes: '',
    standIn: { scene: i ? 'sunrise' : 'lift', move: i ? 'still' : 'push', seconds: 3, sound: 'silence', cue: 'start' }
  }));
  const cue = cutAdvice(mission.tasks,shots.map(shot => shot.picture));
  if (!cue) return;
  if (first) shots.reverse();
  const board = { title: first ? 'Opening · Wide first' : 'Opening · Detail first', format: 'landscape',
    intent: 'Test what the audience notices before the decision.', shots };
  return {board,cue};
}

// Only the three contributions per take and the already visible advice are part of this
// rehearsal. In particular, never pass a mission, manuscript or form to it.
export function openingTrial(idea,mission,plan,escape) {
  if (!ready(idea,mission,plan)) return '';
  const takes = plan.options.map(({storyDraft:{book,film,game},tradeoff,tasks}) =>
    ({book,film,game,risk:tradeoff,check:tasks[0].instructions}));
  const content = {takes,preferred:plan.recommendation-1,pitch:plan.storyAnchor,reason:plan.rationale};
  return `<button type="button" data-openings="${escape(JSON.stringify(content))}" hidden class="action">Try both openings</button>`;
}
