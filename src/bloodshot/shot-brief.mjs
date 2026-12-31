import {StudioError} from '../studio-fields.mjs';
import {shotJobs,shotForms,trackingMenus} from './shot-roles.mjs';

// A proposal comes from exactly one run. Only typed craft fields can set an
// editor control. The clip, sound, first mark and decision to save stay local.
export function shotProposals({entry,threads},key){
  if(entry.plan.key!==key)throw new StudioError('Choose an assignment for this editor.',409);
  const proposals=[];
  for(const {mission,tasks,state} of threads){
    if(!mission||state!=='ready'||!tasks.every(task=>task.state==='completed'))continue;
    const seats=shotJobs[key].map(([id,shape])=>tasks.find(task=>
      task.role===id&&task.contribution?.shape===shape));
    if(seats.some(task=>!task))continue;
    const settings={},copy={},crew=[];
    for(const {specialist,contribution:{shape,fields,held}} of seats){
      const notes=shotForms[shape].map(([field,label])=>{
        const value=fields[field];
        if(Object.hasOwn(trackingMenus,field)){
          const option=Object.entries(trackingMenus[field][1]).find(([,name])=>name===value);
          if(option)settings[field]=option[0];
        }
        if(shape==='clueWords'||shape==='printWords'||shape==='printControl'&&field==='action')copy[field]=value;
        return {label,value,fixed:!!held?.includes(field)};
      });
      crew.push({specialist,notes,check:fields.check,handoff:fields.handoff});
    }
    const film=key==='reframe';
    const count=film?7:key==='capturemove'?4:key==='printmark'?6:3;
    if(Object.keys(settings).length!==count)continue;
    proposals.push({mission,settings,crew,...((key==='clue'||key==='printmark')&&{copy})});
  }
  return proposals;
}

export function shotOrder(store,p,query,key,allowed){
  if(!query.has('from'))return null;
  const id=query.get('from');
  if(!allowed||query.size!==1||!/^[a-f0-9-]{36}$/u.test(id))throw new StudioError('Open one crew assignment from this project.');
  const details=store.workflows.details(p,id);
  return {id,proposals:shotProposals(details,key)};
}

const workspace=content=>content.slice(0,-'/content'.length)+'/workspace';
export function crewLink(content,order,film,e,print=false){
  const base=workspace(content);
  if(order)return `<a class="back" data-qs-back href="${base}/${e(order.id)}">← Crew assignment</a>`;
  return `<a data-qs-plan href="${base}?job=${print?'printmark':film?'reframe':'clue'}">Plan with a crew →</a>`;
}

export function crewNotes(crew,e){
  return `<details><summary>Read the ${crew.length===6?'six':'five'} handoffs</summary>
    ${crew.map(({specialist,notes,check,handoff})=>`<section>
      <h3>${e(specialist)}</h3>
      ${notes.map(({label,value,fixed})=>`<p><strong>${e(label)}${fixed?' · Yours':''}</strong> ${e(value)}</p>`).join('')}
      <p><strong>Try</strong> ${e(check)}</p><p><strong>Next</strong> ${e(handoff)}</p>
    </section>`).join('')}
  </details>`;
}

export function shotOffer(content,order,film,tracking,e,print=false){
  const link=crewLink(content,order,film,e,print);
  if(!order)return `<p>${link}</p>`;
  const {proposals}=order;
  if(!proposals.length)return `<p>${link}</p>
    <p>Finish one run with all ${print?'six':'five'} original assignments to try its proposal here. You can also start by hand.</p>`;
  const line=(copy,k,label)=>`<label>${label}<textarea data-qs-line="${k}" rows="2" maxlength="${k==='action'?44:k==='prompt'?140:220}">${e(copy[k])}</textarea></label>`;
  const heading=n=>`Proposal ${n+1}`;
  return `<section class="qs-crew" data-qs-brief aria-label="Crew proposals">
    ${link}
    <h2 class="qs-head">${print?'Give the print a purpose':film?'Frame the reveal':'Play the clue'}</h2>
    <p class="qs-guide">Choose your own footage and mark the subject below.</p>
    ${proposals.length>1?`<label>Completed run<select data-qs-order>${proposals.map((row,i)=>
      `<option value="${i}">${heading(i)} · ${e(row.mission.slice(0,8))}</option>`).join('')}</select></label>`:''}
    ${proposals.map(({crew,settings,copy},i)=>{
      const fixed=crew.flatMap(seat=>seat.notes.filter(field=>field.fixed).map(field=>field.label));
      const manual=!print&&settings.method!=='hold'&&!tracking;
      const names=Object.keys(settings).filter(k=>!(k==='patch'&&(manual||settings.method==='hold')))
        .map(k=>k==='method'&&manual?'Hold here':trackingMenus[k][1][settings[k]]);
      return `<div data-qs-offer="${e(JSON.stringify(settings))}"${i?' hidden':''}>
        <p class="qs-target"><strong>${crew[0].notes[0].fixed?'Your choice':e(crew[0].notes[0].label)}</strong> ${e(crew[0].notes[0].value)}</p>
        <p class="qs-values">${e(names.join(' · '))}</p>
        ${manual?`<p>${e(trackingMenus.method[1][settings.method])} needs Bloodshot. Here you can move the ring by hand.</p>`:''}
        ${film&&settings.camera==='keys'?'<p>Place two or more pins after opening the editor to see the crop.</p>':''}
        ${fixed.length?`<p data-qs-kept><strong>Fixed in your assignment</strong> ${e(fixed.join(' · '))}</p>`:''}
        ${crewNotes(crew,e)}
        ${copy?`<section class="qs-story">
          <h3>What changes if they act?</h3>
          <p class="qs-guide">Check which outcome follows each choice. Edits here leave your assignment intact.</p>
          ${line(copy,'prompt',print?'Question':'Prompt')}
          ${print?line(copy,'action','Action button'):''}
          <div class="qs-endings">${line(copy,'found',print?'They touch the print':'They tap the ring')}${line(copy,'missed','They let it pass')}</div>
          <button type="button" class="quiet" data-qs-swap>Swap outcomes</button>
          <button type="button" class="quiet" data-qs-original>Restore original lines</button>
          <label class="qs-wording"><input type="checkbox" data-qs-words> Bring these lines into the editor</label>
          <span role="status" data-qs-word-status></span>
          </section>`:''}
        <button class="quiet" data-qs-try type="button">${manual?'Try with Hold here':'Try these settings'}</button>
      </div>`;
    }).join('')}
    <p data-qs-staged role="status"></p>
    <button class="quiet" data-qs-undo type="button" hidden>Restore my settings</button>
  </section>`;
}
