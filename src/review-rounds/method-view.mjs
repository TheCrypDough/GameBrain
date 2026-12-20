import { findSpecialist } from '../specialist-roster.mjs';
import { guideText } from './methods.mjs';

const checked=(name,text)=>`<label class="rc-tick"><input type="checkbox" required name="${name}" value="yes"> ${text}</label>`;
const field=(name,label,size,hint)=>`<label>${label}<textarea name="${name}" maxlength="${size}" rows="3" required placeholder="${hint}"></textarea></label>`;
const read=(card,e)=>`<pre class="rr-guide-copy">${e(guideText(card))}</pre>`;
const stamp=v=>`<input type="hidden" name="stamp" value="${v.stamp}">`;

export function chooseMethod({methods:m},path,e){
  if(!m?.options?.length)return '';
  if(m.selected)return `<div class="rr-method">
    <h3>Try this method</h3>
    ${read(m.selected,e)}
    <p>Write your own change and test for this project. Use the same specialist for this trial.</p>
    <a href="${path}">Use a different plan</a>
  </div>`;
  return `<details class="rr-method">
    <summary>Try a method from another project</summary>
    <p>Choose before writing your plan. Only the steps you approved are shared. Your findings and other project details stay separate.</p>
    <form method="get" action="${path}">
      <label>Method to test<select name="method" required><option value="">Choose a method</option>
        ${m.options.map(card=>`<option value="${card.id}">${e(card.title)} · ${e(findSpecialist(card.role).name)}</option>`).join('')}
      </select></label>
      <button class="quiet">Read method</button>
    </form>
  </details>`;
}

export function trialFields(card,e){
  return `<input type="hidden" name="method" value="${card.id}">
    <input type="hidden" name="methodStamp" value="${card.sha}">
    <input type="hidden" name="role" value="${e(card.role)}">
    ${checked('trial','Test this method with '+e(findSpecialist(card.role).name)+' on a different original project.')}`;
}

export function trialReminder(methods,e){
  if(methods?.withdrawn)return '<p>The original method was withdrawn. Your project and retests remain available.</p>';
  if(!methods?.card)return '';
  return `<details class="rr-method"><summary>Method on trial · ${e(methods.card.title)}</summary>
    ${read(methods.card,e)}
    <p>This is a private rehearsal. Save a separate version after planning, repeat the test and choose the one you prefer.</p>
  </details>`;
}

function propose(v,task,path,e) {
  const role=e(findSpecialist(v.plan.role).name);
  return `<details class="rr-method">
    <summary>Test this approach in another project</summary>
    <p>Write the technique once for ${role}. Leave out names, private material, links and identifying details. A new round on another original project can try these lines before they become a guide.</p>
    <form method="post" action="${path}?offer=${task.comparison}">
      ${stamp(v)}
      <label>Method name<input name="title" required maxlength="78" placeholder="Carry a sound across a cut"></label>
      ${field('when','When does it help?',180,'When the audience needs to follow a character into the next room.')}
      ${field('steps','Steps to repeat',780,'Begin the sound before the cut. Check the transition with your eyes closed.')}
      ${field('limit','Where could this go wrong?',230,'An early sound can give away a surprise.')}
      ${checked('original','This trial used original work I control.')}
      ${checked('share','Allow these lines and the role to appear in other projects in this private Studio.')}
      <button class="quiet">Offer for a second trial</button>
    </form>
  </details>`;
}

function readyGuide(methods,base,e) {
  const {card,guide,assigned,pinned}=methods;
  const person=e(findSpecialist(card.role).name);
  const team=base+'/team/'+card.role;
  return `<div class="rr-method">
    <h3>Saved as a private guide</h3>
    <a href="/studio/library/assets/${guide.assetId}#version-${guide.versionId}">${e(card.title)} · Open Library version</a>
    <details><summary>Review the guide</summary>${read(card,e)}</details>
    ${!pinned?'<p>Pin the saved version to this project again before using it.</p>':
      assigned?`<p>Assigned to ${person} on this project.</p>`:
      `<p>Assigning a guide makes these lines available to the configured model for future work with this specialist. This action alone sends nothing.</p>
        <form method="post" action="${team}/guides">
          <input type="hidden" name="versionId" value="${guide.versionId}">
          <button class="quiet" name="operation" value="add">Add guide to ${person}</button>
        </form>`}
    <a href="${team}#specialist-guides">Manage specialist guides</a>
  </div>`;
}

export function methodOutcome({methods:m,current:v,root,base},t,e){
  if(!m||!t.qualifies)return '';
  if(!t.afterPlan)return '<p class="rc-meta">A guide needs a version created after you marked the change ready.</p>';
  const path=root+'/'+v.id;
  const prior=m.proposed.find(r=>r.origin===t.comparison);
  if(prior){
    const subtitle=prior.withdrawn?'Offer withdrawn':prior.saved?'Guide saved in Library':'Available for another project';
    return `<div class="rr-method"><h3>${e(prior.title)}</h3><p>${subtitle}</p>
      ${prior.withdrawn||prior.saved?'':`<p>Open another original project. Start a revision round and choose this method before marking the plan ready.</p>
        <form method="post" action="${path}?withdraw=${prior.id}">${stamp(v)}
          <button class="quiet">Withdraw offer</button>
        </form>`}
    </div>`;
  }
  if(m.withdrawn||m.elsewhere)return '';
  if(!m.card)return propose(v,t,path,e);
  if(m.guide)return m.guide.comparison===t.comparison?readyGuide(m,base,e):'';
  return `<details class="rr-method">
    <summary>Save a guide for ${e(findSpecialist(m.card.role).name)}</summary>
    <p>Review the exact document. Studio checks both projects and their latest retests again, then pins only this text to the current project.</p>
    ${read(m.card,e)}
    <form method="post" action="${path}?guide=${t.comparison}">
      ${stamp(v)}<input type="hidden" name="methodStamp" value="${m.card.sha}">
      ${checked('original','This is a separate original project I control.')}
      ${checked('used','I used and verified the same method here.')}
      ${checked('approved','Save this text privately in the Library. I will choose whether to assign it.')}
      <button class="action">Save private guide</button>
    </form>
  </details>`;
}
