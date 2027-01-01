import {specialistModelName,localDefaultName} from './subscriptions/page.mjs';

// Shared Canvas only. Keep raw provider errors, dispatch diagnostics and
// private notes out of the brief.
export function catchUpPanel(base,id,view,e){
  if(!view)return '';
  const {people,total,answered,round,next,root,key,mode,choices,reason}=view;
  const mission=m=>base+'/missions/'+e(m);
  const going=choices?.filter(c=>!c.planner).length;
  const requests=choices?.filter(c=>c.online).length;
  const label=c=>c.model?specialistModelName(c.model):view.required?'Choose a model':localDefaultName(view.defaultModel);
  const complete=answered===total;
  const compare=complete&&choices?.length===1&&choices[0].planner;
  const action=compare?(mode==='yolo'?'Compare saved answers · Scoped YOLO':'Draft one comparison'):
    (mode==='yolo'?'Ask ':'Draft for ')+going+' missing '+(going===1?'specialist':'specialists')+(mode==='yolo'?' · Scoped YOLO':'');
  const recap=people.map(t=>{
    const link=mission(t.mission)+'#task-'+e(t.id);
    const status=t.state==='failed'?'No answer':t.state==='interrupted'?'Interrupted':t.state==='completed'?'Answered':'In this round';
    return `<li><div><a href="${link}">${e(t.name)}</a><span class="${t.answer?'kept':'waiting'}">${status}</span></div>
      ${t.answer?`<details><summary>Read answer</summary><p class="prose">${e(t.answer)}</p></details>`:''}</li>`;
  }).join('');
  const send=key&&`<div class="catch-assign">
    <h3>Who goes next</h3>
    <p>${compare?'All '+total+' specialist answers are saved. Only the Main Studio Agent receives them for this comparison.':
        view.ordered?'Continue in order. Each person gets the original question, the lead’s saved assignment and the previous specialist’s reply when there is one.':'Only the missing specialists get the original question again.'}${view.planning&&!compare?' The lead compares all answers once everyone replies.':''}</p>
    <ul>${choices.map(c=>`<li><strong>${e(c.name)}</strong><span>${e(label(c))}</span>${c.changed?
      `<span>(previously ${c.prior?e(specialistModelName(c.prior)):'local default'})</span>`:''}</li>`).join('')}</ul>
    ${requests?`<p><strong>Up to ${requests} subscription request${requests===1?'':'s'}</strong>. Each service may receive the question, project context, decisions and reference text.${view.ordered&&!compare?' A handoff includes the assignment and preceding reply.':''} A comparison includes the earlier answers.</p>`:''}
    <form method="post" action="${mission(id)}/catch-up">
      <input type="hidden" name="key" value="${e(key)}">
      ${view.required&&choices.some(c=>!c.model)?'<p>Choose a model for each assignment first.</p>':`<button class="action" type="submit">${e(action)}</button>`}
      <a href="${base}/providers">Change models</a>
    </form>
    <p class="muted">${mode==='yolo'?'Starts these assignments now.':'You can review the draft before sending.'} After switching models, reload to see the new choices.</p>
  </div>`;
  return `<section class="panel catch-up" id="catch-up" aria-labelledby="catch-title">
    <div>
      <h2 id="catch-title">${compare?'Retry the comparison':complete?'All '+total+' answers together':answered+' of '+total+' specialists answered'}</h2>
      ${round>1?`<p>Round ${round} · <a href="${mission(root)}">Original question</a> · <a href="${base}/canvas">Open Canvas</a></p>`:''}
      <ul>${recap}</ul>
    </div>
    ${next?`<a class="action" href="${mission(next)}#catch-up">Open round ${round+1}</a>`:
      reason?`<p>${e(reason)} <a href="${base}/providers">Providers &amp; models</a></p>`:
      key?send:
      complete?`<p>${view.planning?(view.plannerState==='completed'?'Check the lead’s comparison below. ':'The comparison is still pending. '):''}Open Canvas to pick the lines worth taking forward.</p>`:
      '<p>The other answers stay here while you finish this round.</p>'}
  </section>`;
}
