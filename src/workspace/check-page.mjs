import {sourceKey} from './handoff.mjs';
import {recipientOptions,sourceLink} from './handoff-page.mjs';
import {results} from './field-checks.mjs';

function date(when){
  return '<time datetime="'+when+'">'+when.slice(0,16).replace('T',' ')+' UTC</time>';
}
function detail(notes,e){
  return `<dl>
    <dt>Version or device</dt><dd dir="auto">${e(notes.setup)}</dd>
    <dt>What I tried</dt><dd dir="auto">${e(notes.action)}</dd>
    <dt>What happened</dt><dd dir="auto">${e(notes.observed)}</dd>
  </dl><strong>My assessment · ${results[notes.result]}</strong>`;
}
function buttons(label){
  return `<p data-fc-error role="alert"></p>
    <button class="ws-run" type="submit" data-fc-save>${label}</button>`;
}
function history({id,rows},e){
  return `<h1>My checks</h1>
    <p>Private notes from trying a crew suggestion. Each keeps the exact line you tried.</p>
    ${rows.length?`<ol class="fc-list">
      ${rows.slice(0,20).map(row=>`<li><a href="?checks=${id}&amp;result=${row.id}">
        <strong>${e(row.setup)}</strong> · ${results[row.result]}
        <span>${e(row.author)} · ${e(row.label)}</span>
        ${date(row.created)}</a></li>`).join('')}
    </ol>
    ${rows.length>20?`<a href="?checks=${id}&amp;before=${rows[19].id}">Earlier checks →</a>`:''}`:
    `<p>Open a reply and choose <strong>Record what happened</strong> after you try it.</p>
      <a class="ws-run" href="?replies=${id}">Find a proposal →</a>`}`;
}
function capture({id,source,previous,choices},home,e){
  const locked=previous?.notes;
  return `<form method="post" data-fc-record data-fc-lineup="${id}" data-fc-prev="${previous?.id??''}">
    <fieldset><legend>${locked?'Original proposal':'Which proposal did you try?'}</legend>
      ${(choices??[source.part]).map(part=>`<label class="fc-pick"><input type="radio" name="ref"
          value="${e(sourceKey(part))}" ${part.field===source.part.field?'checked':''}>
          <span><strong>${e(part.label)}</strong><span dir="auto">${e(part.value)}</span></span></label>`).join('')}
    </fieldset>
    <div><h2>Your observation</h2>
      <p class="ws-caption">Describe what you saw or heard. Keep it free of personal details.</p>
      ${locked?`<details><summary>Compare with the previous try</summary>${detail(locked,e)}
        <a href="${home}&amp;result=${previous.id}">Open previous check</a></details>`:''}
      <label>Which version, cut or device?
        <input required maxlength="120" data-fc-setup placeholder="e.g. Cut 3 on a phone"></label>
      <label>What did you try?
        <textarea required maxlength="300" rows="3" data-fc-action>${e(locked?.action??'')}</textarea></label>
      <label>What happened?
        <textarea required maxlength="800" rows="4" data-fc-observed></textarea></label>
      <label>How did it compare?
        <select required data-fc-result><option value="">Choose an assessment</option>
          ${Object.entries(results).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}
        </select></label>
      <p class="ws-caption">This adds a private note here. It sends nothing to the team.</p>${buttons('Save my check')}
    </div>
  </form>`;
}

function follow({id,entry,limit,parts,replies},base,e){
  const {part,role}=entry.source;
  return `<div>
    <form method="post" data-fc-reply="${entry.id}" data-fc-lineup="${id}" data-fc-limit="${limit}">
      <div><h2>Ask for a follow-up</h2>
        <p class="ws-caption">Optional. Prepare a private request for ${e(part.author)} or pick another specialist.</p>
        <label>Who should take this?
          <select data-fc-role>${recipientOptions(e,[role])}</select></label>
        <fieldset><legend>Details to include</legend>
          ${parts.map(({key,text,label})=>`<label class="fc-pick"><input type="checkbox" data-fc-include="${key}" data-fc-text="${e(text)}">
            <span>${label}</span></label>`).join('')}
        </fieldset>
        <label>What should they try next?
          <textarea rows="3" maxlength="${limit}" data-fc-ask required placeholder="Suggest one change and how I could compare it."></textarea></label>
        <h3>Request preview</h3>
        <p class="ws-pre" dir="auto" data-fc-preview></p>
        <p class="ws-caption" data-fc-count role="status"></p>
        <p class="ws-caption">Only this request and the standard specialist instructions go into the draft. You choose when to send it.</p>
        ${buttons('Save private follow-up')}
      </div>
    </form>
    ${replies.length?`<h3>Saved follow-ups</h3>
      ${replies.slice(0,20).map(r=>`<details><summary>${e(r.name)} · Workflow ${r.version}</summary>
        <p class="ws-pre" dir="auto">${e(r.brief)}</p>
        <a href="${base}/workspace/${r.id}">Open workflow →</a></details>`).join('')}
      ${replies.length>20?'<p>Showing the latest 20. Earlier drafts are in Workspace.</p>':''}`:''}
  </div>`;
}
function result(view,home,base,e){
  const {entry:{id,source:{part},created,notes,previous},next}=view;
  return `<div class="fc-pair">
    <div><h2>Agent proposal · ${e(part.label)}</h2>
      <p dir="auto" class="ws-pre">${e(part.value)}</p>
      <h2>My check</h2>${date(created)}${detail(notes,e)}
      <p><a href="${home}&amp;repeat=${id}" data-fc-repeat>Try again on another version →</a></p>
      ${previous?`<p><a href="${home}&amp;result=${previous}">← Previous check</a></p>`:''}
      ${next.length?`<h3>Later tries</h3>
        ${next.slice(0,20).map(r=>`<p><a href="${home}&amp;result=${r.id}">${e(r.setup)} · ${date(r.created)}</a></p>`).join('')}
        ${next.length>20?`<a href="${home}">See all checks</a>`:''}`:''}
    </div>
    ${follow(view,base,e)}
  </div>`;
}

export function checkPage(view,base,e){
  const {id,title,entry,rows}=view;
  const home='?checks='+id;
  const source=entry?.source??view.source;
  return `<section class="ln-view fc-view" data-fc-page>
    <nav class="ws-line">
      <a href="?open=${id}">${e(title)}</a><a href="?replies=${id}">Crew replies</a>
      ${!rows?`<a href="${home}">My checks</a>`:''}
    </nav>
    ${rows?history(view,e):`<h1>${entry?'Saved observation':view.previous?'Repeat a check':'Record what happened'}</h1>
      <div class="ws-line"><strong>${e(source.part.author)}</strong>
        <a href="${base}/workspace/${source.part.source.workflow}">${source.position} · ${e(source.title)}</a>
        ${sourceLink(source.part,base,e)}
      </div>
      ${entry?result(view,home,base,e):capture(view,home,e)}`}
  </section>`;
}
