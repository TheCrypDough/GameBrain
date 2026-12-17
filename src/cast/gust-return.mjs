import { randomUUID } from 'node:crypto';
import { StudioError, required } from '../studio-fields.mjs';
import { canConsultSpecialists, findSpecialist } from '../specialist-roster.mjs';
import { offsetLabel } from './gust-clock.mjs';

export const returnKeys=['scopeId','requestId','frameA','frameB','fitA','fitB','observation'];
const escape=text=>String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// Reuse only a completed handoff, never a comparison or a specialist chosen
// by the form. Its last specialist answer still carries the original view.
export function exerciseCrew(detail) {
  const q=detail.canvasQuestion;
  const unavailable=()=>new StudioError('Open a completed crew handoff with both cues.',409);
  if(!detail.complete || q?.delegate!=='custom' || !q.watchPlay || q.inputReview) throw unavailable();
  const {roleId:lead,crew,creatorHandoff}=JSON.parse(detail.tasks[0].input).specialistWork;
  if(!Array.isArray(crew) || crew.length<2 || crew.length>6) throw unavailable();
  const ids=[lead,...crew];
  for(const [i,id] of ids.entries()){
    const task=detail.tasks[i];
    if(!task?.answer || !findSpecialist(id) || JSON.parse(task.input).specialistWork?.roleId!==id) throw unavailable();
  }
  return {lead,crew,brief:creatorHandoff?.practice?.brief ?? detail.goal,names:ids.map(id=>findSpecialist(id).name),
    postId:detail.tasks[crew.length].id, watchPlay:q.watchPlay,reference:detail.canvasReference};
}

export function exerciseForm(team,scope,configured) {
  const {names,watchPlay,reference}=team;
  const info=`<p>${names.map(escape).join(' → ')}</p>
    <p>Film · ${escape(watchPlay.film)}<br>Play · ${escape(watchPlay.play)}</p>
    ${reference ? '<p>Original revision · '+escape(reference.label)+'</p>':''}`;
  const head='<section id="return" class="return"><h2>Bring the lesson to your crew</h2>';
  if(!configured || !canConsultSpecialists(scope)) return head+info+
    '<p>Enable local specialist conversations and Plan in Missions to ask this crew.</p></section>';
  return head+info+`
    <form method="post" id="return-crew">
      <input type="hidden" name="scopeId" value="${escape(scope.id)}">
      <input type="hidden" name="requestId" value="${randomUUID()}">
      <input type="hidden" name="frameA"><input type="hidden" name="fitA">
      <input type="hidden" name="frameB"><input type="hidden" name="fitB">
      <p id="pair-prompt">Play at least twice. You can then select your two latest turns.</p>
      <button type="button" id="choose-turns" disabled>Use my last two turns</button>
      <div hidden id="pair-review">
        <p id="pair-summary" role="status"></p>
        <label>What did you notice?<textarea name="observation" rows="3" maxlength="260" required
          placeholder="I lost sight of her cheek on the loose take."></textarea></label>
        <p>The team gets your times, hood choices and note with the original discussion. These are your observations from the example. No footage is sent.</p>
        <button>${scope.mode==='yolo'?'Queue crew review · Scoped YOLO':'Draft crew review'}</button>
        <p id="review-status" role="status"></p>
      </div>
    </form></section>
    <script type="module" src="/cast/gust-note.mjs"></script>`;
}

export function returnQuestion(team,fields) {
  const turns=['A','B'].map(k=>{
    const position=fields['frame'+k];
    const fit=fields['fit'+k];
    if (!/^(0|[1-9]\d*)$/u.test(position) || !Number.isSafeInteger(Number(position)) ||
        !['secured','loose'].includes(fit)) throw new StudioError('Select two turns from the exercise.');
    return {fit,frame:Number(position)};
  });
  const note=required(fields.observation,'Your observation',260);
  const practice={brief:team.brief,note,turns,
    fitChanged:turns[0].fit!==turns[1].fit, timingChanged:turns[0].frame!==turns[1].frame};
  const label=({fit,frame})=>fit+' at frame offset '+frame+' ('+offsetLabel(frame).toLowerCase()+')';
  const question='Practice in The Second Bell at 24 fps. The second bell is at offset 54. I tried '+turns.map(label).join(' and ')+
    '.\nMy note · '+note+'\nThis is a separate exercise. Suggest one check on the original project. Keep my two cues.';
  return {fields:{scopeId:fields.scopeId, ...Object.fromEntries(team.crew.map(id=>['role-'+id,'yes']))},
    source:{kind:'direct',postId:team.postId,handoffLead:team.lead,watchPlay:team.watchPlay,practice,question,requestId:fields.requestId}};
}
