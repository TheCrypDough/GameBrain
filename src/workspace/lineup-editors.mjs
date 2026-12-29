import {findSpecialist} from '../specialist-roster.mjs';
import {link as ruleLink} from '../rule-lab/page.mjs';
import {exposureLink} from '../exposure/page.mjs';
import {workLinks} from './workflow-tools.mjs';

function output(base,row,e){
  const {entry,latest,more}=row;
  if(!latest)return '';
  const url=base+'/workspace/'+entry.id;
  return `<div class="ws-line ln-recent"><span class="ws-caption">Latest ${latest.kind==='sheet'?'sheet':'work'}</span>
    <a data-le-output href="${url}/output/${latest.id}"><bdi>${e(latest.title)}</bdi> · v${latest.version}</a>
    ${more?`<a href="${url}#outputs">See earlier work</a>`:''}</div>`;
}

function rowContent(row,view,base,e){
  const {position,entry,work,rule,exposure,issue,stamp}=row;
  const {project,capabilities,lineup}=view;
  const plan=entry?.plan??row.plan;
  const title=e(plan?.title??row.title);
  const name=id=>`<a href="${base}/team/${e(id)}">${e(findSpecialist(id).name)}</a>`;
  const step=`?open=${lineup.id}#team-step-${position}`;
  const url=entry?base+'/workspace/'+entry.id:'';
  const status=work?.decision==='complete'?'Complete':work?.decision==='changes'?'Changes requested':
    work?.mission?'Mission created':entry?'Saved':stamp?'Available':'Review first';
  return `<li class="ln-item" id="editor-step-${position}" data-le-row="${position}" tabindex="-1">
    <span class="ws-counter">${String(position).padStart(2,'0')}</span>
    <div class="ln-description">
      <div class="ws-line ws-between">
        <h2>${title}</h2><span class="ln-state">${status}</span>
      </div>
      ${plan?`<div class="ws-caption">${plan.lead?`Led by ${name(plan.lead)} · ${plan.jobs.length} contributors`:
        `Individual · ${name(plan.jobs[0][0])}`}</div>
        <p dir="auto">${e(plan.lead||plan.need||plan.teach?plan.goal:plan.jobs[0][1])}</p>
        <details><summary>Who does what</summary>
          ${plan.brief!==lineup.brief?`<p class="ws-pre" dir="auto">${e(plan.brief)}</p>`:''}
          ${plan.jobs.map(([role,job])=>`<p>${name(role)} · <bdi>${e(job)}</bdi></p>`).join('')}
          <p><strong>Check the result</strong> · <bdi>${e(plan.test)}</bdi></p>
        </details>`:''}
      ${entry?`${entry.revised?'<p>The source changed. Review the assignment before editing.</p>':
        `${ruleLink(base,entry.id,rule)}${exposureLink(base,entry.id,exposure)}
        <div class="ws-line">${workLinks({project,capabilities,details:{entry}},base,e,true)}</div>`}
        ${output(base,row,e)}
        <div class="ws-line"><a data-le-work href="${url}">Assignment ${entry.version} →</a>
        ${work.mission?`<a href="${base}/missions/${work.mission}">Mission</a>`:''}
        <a href="${url}#creator-decision">Review result</a></div>`:
        `<div class="ws-line">
          ${stamp?`<label><input type="checkbox" data-le-pick="${position}" value="${stamp}" aria-label="Prepare step ${position} · ${title}" autocomplete="off">
            Prepare step ${position}</label>`:`<span>${e(issue)}</span>`}
          <a href="${step}">${stamp?'Customize first':'Review step'} →</a>
        </div>`}
    </div>
  </li>`;
}

export function editorContent(view,base,e){
  const {rows,lineup}=view;
  const saved=rows.filter(r=>r.entry).length;
  const available=rows.filter(r=>r.stamp).length;
  return `<section class="ln-view ln-editors" data-le-lineup="${lineup.id}">
    <nav class="ws-line"><a href="?open=${lineup.id}">← Team lineup</a>
      <a href="?room=${lineup.id}">Producer room</a>
      ${rows.some(r=>r.work?.mission)?`<a href="?replies=${lineup.id}">Crew replies</a>`:''}
      <a href="?editors=${lineup.id}">Refresh</a>
    </nav>
    <div class="ws-top">
      <p class="ws-kicker">Lineup editors · ${saved} of ${rows.length} assignments saved</p>
      <h1 dir="auto">${e(lineup.title)}</h1>
      <p class="ws-pre" dir="auto">${e(lineup.brief)}</p>
      ${available?`<p>Choose the steps to prepare together. Each gets a private production sheet and any matching editors. Saving uses the assignments shown here. It sends nothing to a model and starts no missions.</p>`:
        '<p>Open a sheet or an editor to try an idea. Use the Producer room to ask for crew replies.</p>'}
    </div>
    ${rows.length>3?`<div class="ln-jump"><select data-le-jump aria-label="Jump to a step">
      ${rows.map(({position,plan,entry,title,latest})=>`<option value="${position}">${position} · ${e(entry?.plan.title??plan?.title??title)}${latest?' · v'+latest.version:entry?' · Saved':''}</option>`).join('')}
      </select><button type="button" data-le-go>Go to step</button></div>`:''}
    ${available?`<div class="ln-prep">
      <div class="ws-line ws-between">
        <label><input data-le-all type="checkbox" autocomplete="off">All available (${available})</label>
        <button class="ws-main" type="button" data-le-save disabled>Save private assignments</button>
      </div>
      <div role="status" data-le-info></div><div role="alert" data-le-error></div>
    </div>`:''}
    <ol aria-label="Steps and editors">${rows.map(row=>rowContent(row,view,base,e)).join('')}</ol>
  </section>`;
}
