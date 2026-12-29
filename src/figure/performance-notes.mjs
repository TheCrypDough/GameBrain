import {poseQuestions} from '../workspace/pose-questions.mjs';
import {approvalNotice} from '../workspace/claims.mjs';
import {craftFields} from '../workspace/crafts/index.mjs';

export function rehearsal(plan){
  if(['acting','creaturemotion'].includes(plan.key))return plan.key;
  if(plan.key!=='solo'||plan.teach||plan.need)return;
  const role=plan.jobs[0][0];
  if(role==='creature-animator')return 'creaturemotion';
  if(['animation-supervisor','movement-director','motion-capture-specialist','facial-animator','gameplay-animator'].includes(role))return 'acting';
}

// Read the actual saved tasks per mission. Never use the latest answer
// from a different run or interpret written directions as control inputs.
export function performanceNotes(threads){
  return threads.flatMap(({mission,tasks})=>{
    if(!mission)return [];
    const people=[],fixed=[];
    for(const task of tasks){
      const {contribution:c,id,specialist:name}=task;
      if(!c||c.shape!=='craft-'+task.role||!Object.hasOwn(craftFields,c.shape))continue;
      const questions=poseQuestions(task);
      const slots=[...craftFields[c.shape],['check','Check'],['handoff','Next step']];
      const notes=[];
      for(const [key,label] of slots){
        const text=c.fields[key];
        if(!text)continue;
        if(c.held?.includes(key))fixed.push({name,label,text});
        else notes.push({label,text,question:questions.find(row=>row.key===key)?.note});
      }
      people.push({name,id,notes});
    }
    return people.length?[{mission,people,fixed}]:[];
  });
}

function oneRun({mission,people,fixed},base,e){
  const total=people.reduce((n,p)=>n+p.notes.filter(note=>note.question).length,0);
  return `<section class="ac-brief">
    ${fixed.length?`<div class="ac-lock"><b>Fixed by you</b>${fixed.map(row=>
      `<p dir="auto">${e(row.text)}</p><small>${e(row.name)} · ${e(row.label)}</small>`).join('')}</div>`:''}
    ${total?`<p class="ac-hint">Check the highlighted wording against your direction. The comparison can miss changes or flag an example.</p>`:''}
    ${people.map(({name,id,notes})=>{
      const flag=notes.some(r=>r.question);
      return `<details class="ac-notes"${flag?' open':''}>
        <summary>${e(name)}${flag?' · Compare':''}</summary>
        ${notes.map(r=>`<div${r.question?' class="ac-ask"':''}><strong>${e(r.label)}</strong>
        <p dir="auto">${e(r.text)}</p>${approvalNotice(r.text)}
        ${r.question?`<small>${e(r.question)}</small>`:''}</div>`).join('')}
        <a href="${base}/missions/${mission}#task-${id}">Original task →</a>
      </details>`;
    }).join('')}
  </section>`;
}

export function directionPanel(crew,base,e){
  if(!crew?.rehearsal)return '';
  const [first,...past]=crew.notes;
  return `<details class="ac-crew ac-directions" data-ac-directions${first?' open':''}>
    <summary>Performance notes · ${first?first.people.length+' in this run':'Waiting for replies'}</summary>
    <p class="ac-hint">The crew proposes. You set the controls. Saving keeps the workflow link. Notes follow its runs.</p>
    ${first?oneRun(first,base,e):''}
    ${past.map((row,i)=>`<details class="ac-earlier"><summary>Earlier run · ${past.length-i}</summary>${oneRun(row,base,e)}</details>`).join('')}
    <a href="${base}/workspace/${crew.id}">Review the assignment →</a>
  </details>`;
}

export function studyPanel(rival=false){
  return `<details class="ac-crew ac-study" data-ac-study>
    <summary>${rival?'Rehearse the warning':'Compare two poses'}</summary>
    ${rival?`<canvas data-ac-sample width="960" height="600" aria-label="Creature study without the player"></canvas>
    <div class="ac-links" data-ac-stops>
      <button type="button">Signal</button><button type="button">Guard opens</button>
      <button type="button">Contact</button><button type="button">Recover</button>
    </div>
    <label>First round · 60 fps <input type="range" data-ac-scrub min="0" value="0" aria-label="Creature frame"></label>
    <output data-ac-position></output>
    <p>Scrub a separate, silent rehearsal. Adjust the creature and warning below. Your live round is separate.</p>`:
    '<p>Stop on a gesture, pin A, then change the frame, angle or expression and pin B. Look for a sliding foot or a change of gaze.</p>'}
    <div class="ac-pins">${['A','B'].map(k=>`<div>
      <button type="button" data-ac-pin="${k}">Pin ${k}</button>
      <canvas width="720" height="${rival?450:600}" aria-label="Pose ${k}" hidden></canvas>
      <small></small></div>`).join('')}</div>
    <div class="ac-links">
      <button type="button" data-ac-pair-png disabled>Download pair PNG ↓</button>
      <button type="button" data-ac-clear-pins disabled>Clear pins</button>
    </div>
    <small data-ac-pin-status role="status">Pins stay here until you leave. The PNG contains the two pictures and settings only.</small>
  </details>`;
}
