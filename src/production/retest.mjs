import {changeTable} from './work-settings.mjs';
import {StudioError} from '../studio-fields.mjs';

// Resolve recommendations from the actual shared run, never the submitted
// button text, the current model assignment or another discussion on this piece.
const adviceSql=`SELECT t.specialist AS author,r.answer AS body,t.id AS task,t.mission_id AS mission
  FROM mission_task t JOIN mission m ON m.id=t.mission_id
  JOIN creative_discussion d ON d.project_id=m.project_id AND d.mission_id=m.id
  JOIN mission_run r ON r.task_id=t.id
  LEFT JOIN specialist_message c ON c.mission_id=m.id
  WHERE m.project_id=? AND d.subject='improve.'||? AND d.version=? AND t.id=?
    AND r.state='completed' AND r.answer IS NOT NULL AND (c.id IS NULL OR c.shared_at IS NOT NULL)`;

export function checkRetest(db,p,row,note){
  if(!note.retest)return;
  const prior=db.prepare("SELECT json_extract(note,'$.stage') AS stage FROM production_observation WHERE id=? AND output_id=?")
    .get(note.retest,row.id);
  if(!prior||prior.stage!==note.stage)throw new StudioError('Retest the same milestone on the same piece.',409);
  if(note.advice&&!db.prepare(adviceSql).get(p,note.retest,row.version,note.advice))
    throw new StudioError('Use a shared reply from the test you are repeating.',409);
}

export function retestAdvice(db,p,row){
  const lookup=db.prepare(adviceSql);
  const chosen=new Map();
  for(const n of row.notes)if(n.advice)chosen.set(n.id,lookup.get(p,n.retest,row.version,n.advice));
  return chosen;
}

export function compareResults(here,prior,current,tip,verdicts,e){
  if(!prior)return '';
  const before=prior.evidence,now=current.evidence;
  let comparison='Compare the sources by hand';
  if(prior.proof===current.proof&&prior.proof!=='external'){
    if(prior.proof==='work')comparison=before.id===now.id?'Same saved version':
      before.kind===now.kind?'Different saved versions':'Different editors';
    else if(before.id===now.id)comparison=current.proof==='revision'?'Same revision':'Same Library version';
    else if(current.proof==='revision')comparison='Different revisions';
    else comparison=before.sha256&&before.sha256===now.sha256?'Different versions · identical file':'Different Library versions';
  }
  return `<section class="pp-comparison" aria-label="Compare tests">
    <div class="pp-between">
      <h4>Retest</h4><a href="#test-${prior.id}">Go to original</a>
    </div>
    <small>${comparison}</small>
    <div class="pp-fields">
      ${[prior,current].map((n,i)=>`<div><h5>${i?'Now':'Before'} · ${e(n.evidence.label)}</h5>
        ${n.proof==='work'?`<a href="${e(n.evidence.href)}" target="_blank" rel="noopener">Open ${i?'retest':'original'} version ↗</a>`:''}
        <small>${e(n.where)} · ${verdicts[n.result]}</small><p${i?' data-observed':''}>${e(n.observed)}</p></div>`).join('')}
    </div>
    ${prior.proof==='work'&&current.proof==='work'&&before.id!==now.id?changeTable(before,now,e):''}
    ${tip?`<details><summary>Tested a suggestion from ${e(tip.author)}</summary>
      <p>${e(tip.body)}</p>
      <a href="${here}?discussion=mission.${tip.mission}#test-${prior.id}">See the original discussion</a></details>`:
      current.advice?'<p>That reply is unavailable.</p>':''}
  </section>`;
}

export function retryAction(n,reply,e){
  return `<button type="button" hidden class="quiet" data-retest="${n.id}" data-milestone="${n.stage}"${reply?` data-advice="${e(reply.sourceTask)}"`:''}>${reply?'Try in a retest':'Repeat this test'}</button>`;
}
export const retestBox=`<div class="pp-comparison" data-repeating hidden>
  <input disabled type="hidden" name="retest">
  <input disabled type="hidden" name="advice">
  <h4 data-source-title></h4>
  <p data-source-observed></p>
  <p data-retry-proposal></p>
  <p>Try the test again. Record only what happened this time.</p>
  <a href="#record" data-standalone>Record as a separate test</a>
</div>`;
