import {readerCode} from './first-impression.mjs';
import {audienceTeam} from './audience-team.mjs';
import {formats} from './plan.mjs';
import {startingAngles} from './audiences.mjs';
import {campaignLimits} from '../campaign-brief.mjs';

const names={audience:'Who would care?',positioning:'What could you show them?',goal:'How would you know it worked?'};
const examples={audience:'Describe one curious reader, player or viewer.',positioning:'Give one reason to look twice. Anchor it in a moment you can show.',goal:'Name a question or action that could change your mind.'};
const fields=Object.keys(campaignLimits);

function textOf(entry,e){
  return `<dl class="au-copy">${fields.map(key=>`<div><dt>${names[key]}</dt><dd>${e(entry[key])}</dd></div>`).join('')}</dl>`;
}

function transfer({link,row,target,project,audience:desk},e){
  const {active,draft,previous,attached,current,head}=desk;
  const root='/studio/projects/'+target.id,path=root+'/marketing';
  const form=(action,label)=>`<form data-au-transfer method="post" action="${link}/campaign">
    <input type="hidden" name="action" value="${action}">
    <input type="hidden" name="head" value="${head.id}"><input type="hidden" name="draft" value="${draft.id}">
    <input type="hidden" name="version" value="${active?.version??0}">
    <input type="hidden" name="target" value="${target.id}">
    <button class="${action==='apply'?'action':'quiet'}">${label}</button>
  </form>`;
  const earlier=draft?.output_id!==row.id;
  return `<section class="au-target" id="campaign" aria-labelledby="au-campaign">
    <div class="pp-between"><h2 id="au-campaign">${attached?'Active in Marketing':'Campaign brief'}</h2>
      <a href="${path}#campaign-brief">Open Marketing ↗</a></div>
    <p>${row.project?'Linked project':'This project'} · <a href="${root}"><bdi>${e(target.title)}</bdi></a>
      ${active?' · Brief v'+active.version:' · No active brief'}</p>
    ${desk.credits.length?`<nav class="pp-links" aria-label="Suggestions used">${desk.credits.map(c=>
      `<a href="${e('/studio/projects/'+project.id+c.link)}">${e(c.author)} · Draft ${c.version} ↗</a>`).join('')}</nav>`:''}
    ${draft?`<div class="au-compare">
      <div><h3>${attached?'In use':'Selected'} · Draft ${draft.version}</h3>${textOf(draft,e)}</div>
      ${!attached&&active?`<div><h3>In use · Brief v${active.version}</h3>${textOf(active,e)}</div>`:
        attached&&previous?`<div><h3>Previous · Brief v${previous.version}</h3>${textOf(previous,e)}</div>`:''}
    </div>`:active?`<details><summary>Read the active campaign</summary>${textOf(active,e)}</details>`:''}
    ${!current?'<p>Open the current plan to change the campaign.</p>':!draft?'<p>Save a draft above to compare it here.</p>':
      attached?`<p>This private brief is available to the project’s marketing team. Open Marketing to prepare a mission or compare launch materials.</p>
        ${previous?form('restore','Restore the previous brief'):''}`:
      earlier?'<p>Save a draft on the current plan before using it in Marketing.</p>':
      `<p>Use only the three saved fields from Draft ${draft.version} in ${row.project?'the linked project’s':'this project’s'} campaign. ${active?'You can restore the previous brief while this one is active. ':''}No messages or posts will be sent.</p>
        ${form('apply',active?'Replace active brief with Draft '+draft.version:'Use Draft '+draft.version+' in Marketing')}`}
    <p data-au-paused hidden>Save or undo your changes above before switching the campaign.</p>
    <nav class="pp-links" aria-label="Campaign tools"><a href="${root}/workspace?job=trailer">Compare trailer openings</a>
      <a href="${root}/workspace?job=launch">Plan a launch</a><a href="${path}/audience">Audience activity</a></nav>
  </section>`;
}

function impression({link,row,audience:{draft,current}},e){
  if(!draft||draft.output_id!==row.id)return '';
  const code=readerCode(draft);
  return `<section id="first-impression" class="au-target au-test" data-au-test aria-labelledby="au-heading">
    <div class="pp-between"><h2 id="au-heading">Test the invitation</h2><span class="pp-tag">Draft ${draft.version}</span></div>
    <p>Read it as a stranger would. If this is still a direction to your team, rewrite it for a reader and save a new draft first.</p>
    <blockquote class="au-words" dir="auto">${e(draft.positioning)}</blockquote>
    <details data-au-export>
      <summary>Make an offline reader test</summary>
      <p>They’ll see the words above, then “What would you expect to happen next?” Your audience, goal and other drafts stay here.</p>
      <form method="post" action="${link}/invitation">
        <input type="hidden" name="draft" value="${draft.id}">
        <input type="hidden" name="code" value="${code}">
        <label><input type="checkbox" name="include" value="yes" required> Include this saved invitation and matching code <code>${code.slice(0,8)}</code>.</label>
        <button class="quiet" type="submit">Download reader test</button>
        <p data-au-test-paused hidden>Save or undo your edits before downloading.</p>
        <p>Open the HTML file in a browser or share it yourself. The reader can return a JSON reply file. Nothing is sent automatically.</p>
      </form>
    </details>
    <details data-au-return hidden>
      <summary>Read a reply on this device</summary>
      <p>Choose a reply for code <code>${code.slice(0,8)}</code>. The code matches this draft, but can’t verify who responded. This page reads one file locally. Keep the file to revisit it.</p>
      <label>Reply file<input type="file" accept=".json,application/json"></label>
      <p role="status"></p>
      <section data-au-reaction hidden>
        <h3>What the reader expects</h3><p class="au-words" data-au-answer dir="auto"></p>
        <div data-au-reason><h3>Words they noticed</h3><p class="au-words" dir="auto"></p></div>
        <h3>Your original test</h3><p class="au-words" dir="auto">${e(draft.goal)}</p>
        <p>Where did the invitation give them a different idea? Try changing one phrase and ask a new reader. One response tells you about one person.</p>
        ${current?'<a class="quiet" href="#audience-draft">Revise your invitation ↑</a>':''}
        <button class="quiet" type="button" data-au-clear>Clear reply</button>
      </section>
    </details>
  </section>`;
}

function composer({row,here,next,firstAudience:first,audience:{draft,head,current}},e){
  if(!current)return '';
  const options=startingAngles(row.kind);
  return `<section id="audience-draft">
    <div class="pp-between"><h2>${draft?'Try a different angle':'Start a private draft'}</h2>
      <span class="pp-tag">Draft ${(head?.version??0)+1}</span></div>
    <form action="${here}" method="post" data-au-editor>
      <input type="hidden" name="id" value="${next}">
      ${first?`<input type="hidden" name="plan" value="${first.id}">
        <input type="hidden" name="piece" value="${first.position}">
        <input type="hidden" name="stamp" value="${first.stamp}">`:
        `<input type="hidden" name="prior" value="${head?.id??''}">
        <input type="hidden" name="source" value="${draft?.id??''}">`}
      <p>${draft?'Starting with Draft '+draft.version+'. Saving keeps both versions.':'Write your own or try a starting angle. Change any part.'}</p>
      <div class="au-angles${first?' au-options':''}" data-au-tools hidden>
        ${options.map((item,i)=>`<button type="button" data-au-angle="${e(JSON.stringify(item))}"><span>${i?'B':'A'}</span>${e(item.name)}${first?`<small>${e(item.audience)}</small>`:''}</button>`).join('')}
        <button type="button" data-au-angle="{}">Blank</button>
        <button type="button" data-au-undo disabled>Undo</button>
      </div>
      <div class="au-status" role="status" data-au-status></div>
      ${fields.map((key,i)=>`<label><span><b>${i+1}</b>${names[key]}</span>
        <textarea name="${key}" rows="${i===1?4:3}" required maxlength="${campaignLimits[key]}" placeholder="${e(examples[key])}">${e(draft?.[key]??'')}</textarea>
        <small class="au-status" data-au-credit="${key}"></small>
      </label>`).join('')}
      ${first?`<p>Your first private plan will include ${first.plan.outputs.length===1?'this piece':'all '+first.plan.outputs.length+' pieces above'}. Only this piece gets a draft. You can invite the team next. Nothing is sent or published.</p>`:''}
      <div class="pp-row"><button class="action" type="submit">${first?'Save private plan and draft':'Save private draft'}</button>
        ${first?'':'<a href="#campaign">Campaign brief ↓</a>'}</div>
    </form>
  </section>`;
}

function side({row,audience:{drafts,draft,current},here,link},e){
  return `<aside class="au-aside">
    <h2>Your direction</h2>
    ${row.feeling||row.action||row.rule?`<dl class="au-copy">
       ${[['Feeling',row.feeling],['Moment',row.action],['Rule',row.rule]].filter(([,s])=>s).map(([key,s])=>`<div><dt>${key}</dt><dd>${e(s)}</dd></div>`).join('')}
    </dl>`:'<p>Choose one moment that belongs to this piece. Show just enough for someone to decide whether to keep going.</p>'}
    <a href="${link}">Read the production plan →</a>
    <div class="pp-between" id="audience-drafts"><h2>Saved drafts</h2><span class="pp-tag">${drafts.length}</span></div>
    ${drafts.length?`<nav aria-label="Audience drafts">
      ${drafts.map(d=>`<a href="${here}?draft=${d.id}#campaign"${draft?.id===d.id?' aria-current="page"':''}>
        <strong>Draft ${d.version}</strong> <small>Plan ${d.planVersion} · ${e(d.created_at.slice(0,10))}</small></a>`).join('')}
    </nav>`:'<p>Each version stays here. Saving a draft leaves the project campaign untouched.</p>'}
    ${!current?'<p>Earlier plan · Read only</p>':''}
  </aside>`;
}

function pieces({saved,base,row,firstAudience:first,here},e){
  const rows=(saved??first.plan).outputs;
  if(rows.length<2)return '';
  return `<nav class="au-pieces" aria-label="Choose an audience by piece">
    ${rows.map((piece,i)=>{
      const href=saved?base+'/'+saved.id+'/'+piece.id+'/audience':here+'?piece='+i;
      const count=rows.filter(r=>r.kind===piece.kind&&r.name===piece.name).length;
      const label=formats[piece.kind];
      return `<a href="${href}"${piece===row?' aria-current="page"':''}>${count>1?(i+1)+' · ':''}${e(label)}${piece.name!==label?' · '+e(piece.name):''}</a>`;
    }).join('')}
  </nav>`;
}

function opening(view,e){
  const {base,project,row,firstAudience:{plan}}=view;
  const root='/studio/projects/'+project.id;
  return `<div class="pp au" data-audience-desk>
    <nav class="pp-links" aria-label="Audience navigation">
      <a href="${root}">← Project</a>
      <a href="${base}">Adjust production plan</a>
      <a href="${root}/marketing">Marketing</a>
    </nav>
    <header>
      <div class="pp-tag">First audience · ${e(formats[row.kind])}</div>
      <h1>Who would want more?</h1>
      <p>Pick one moment and one question to ask. A rough sketch or a short description is enough to start.</p>
      ${pieces(view,e)}
    </header>
    <div class="au-layout">
      <aside><h2>Your idea</h2><p class="au-words" dir="auto">${e(plan.vision)}</p></aside>
      <div class="au-work">${composer(view,e)}</div>
    </div>
  </div><script type="module" src="/production/audience.js"></script>`;
}

export function audiencePage(view,e){
  if(view.firstAudience)return opening(view,e);
  const {base,project,link,row,audience:{current},saved}=view;
  return `<div class="pp au" data-audience-desk>
    <nav class="pp-links" aria-label="Audience navigation">
      <a href="/studio/projects/${project.id}#pieces">← Production home</a><a href="${link}">Plan v${saved.version}</a>
      <a href="${link}#observations">Test log</a>
      ${view.audience.review?'<a href="#audience-team">Audience team</a><a href="#first-impression">Test invitation</a>':''}
      ${view.audience.drafts.length?'<a href="#audience-drafts">Saved drafts</a>':''}
      ${current?'':`<a href="${base}">Open current plan</a>`}
    </nav>
    <header><div class="pp-tag">${e(formats[row.kind])} · <bdi>${e(row.name)}</bdi></div>
      <h1>First audience</h1>
      <p>Who will care about this piece, and what would make them want more?</p>
      ${pieces(view,e)}
    </header>
    <div class="au-layout">
      ${side(view,e)}<div class="au-work">
        ${composer(view,e)}
        ${impression(view,e)}
        ${audienceTeam(view,e)}
        ${transfer(view,e)}
      </div>
    </div>
  </div><script type="module" src="/production/audience.js"></script>`;
}
