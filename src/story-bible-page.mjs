import { randomUUID } from 'node:crypto';
import { storyTarget } from './story-checks.mjs';
import { factMedia, factTopics } from './story-bible.mjs';
import { e, layout, projectPath } from './studio-pages.mjs';

export function placeLabel(base,place) {
  const [kind,id,version,shot] = place.key.split('/');
  if (kind==='board') return `<a href="${base}/content/storyboards/${e(id)}/${e(version)}#shot-${e(shot)}">${e(place.label)}</a>`;
  if (kind==='revision') return `<a href="${base}#revision-${e(id)}">${e(place.label)}</a>`;
  return (kind==='branch' ? 'Branch · ' : kind==='scene' ? 'Scene · ' : '')+e(place.label);
}

const option = (id,text,selected) => `<option value="${e(id)}"${selected===id?' selected':''}>${e(text)}</option>`;
const choose = (items,current) => Object.entries(items).map(([id,label])=>option(id,label,current)).join('');
const field = (name,value) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const saveFields = (version,entry,action) => field('requestId',randomUUID())+field('version',version)+field('entry',entry)+field('action',action);
const source = (base,id) => `${base}/decisions?saved=${e(id)}#decision-${e(id)}`;

function editor(base,path,model) {
  const {version,selected,pick,decisions,focus,destinations} = model;
  const original = decisions.find(d=>d.decision_id===pick);
  const named = focus==='scene'||focus==='branch';
  const active = selected || original;
  if (!decisions.length) return `<section class="panel" id="choose">
    <h2>Start with one fact</h2><p>For example, the lighthouse keeper counts boats by sound because steel shutters cover every window.</p>
    <p>Record a decision, choose Accepted, then choose Add to story bible.</p>
    <a class="action" href="${base}/decisions#new-decision">Record the first decision</a></section>`;
  return `<section class="panel" id="choose"><h2>${selected?'Change where this fact applies':'Add a fact'}</h2>
    <form method="post" action="${path}" data-story-editor>
      ${saveFields(version,selected?.id,'keep')}
      ${active?`<h3>${e(original.title)}</h3><p class="prose">${e(original.direction)}</p>
        ${field('decision',pick)}<p><a href="${source(base,pick)}">Read source decision</a></p>`:`
        <label>Accepted decision<select name="decision" required>
          <option value="">Choose a recent decision</option>
          ${decisions.map(d=>`<option value="${e(d.decision_id)}" data-direction="${e(d.direction)}">${e(d.title)} · ${e(d.direction.slice(0,65))}</option>`).join('')}
        </select></label><p class="prose" data-story-preview hidden></p><p class="muted">For an older decision, use <a href="${base}/decisions">Decision history</a>.</p>`}
      <label>Topic<select name="topic" required><option value="">Choose a topic</option>${choose(factTopics,selected?.topic)}</select></label>
      <label>Applies to<select name="medium" required><option value="">Choose a format</option>${choose(factMedia,selected?.medium)}</select></label>
      <label>Where<select name="where" required>${destinations.map(([key,label])=>option(key,label,focus)).join('')}</select></label>
      <label data-story-name>Scene or branch name<input name="name" maxlength="80" value="${e(named?selected?.place.label:'')}" placeholder="Only for a named scene or branch"></label>
      <p class="row"><button class="action">${selected?'Save new scope':'Keep this fact'}</button>
        ${active||focus?`<a href="${path}">Cancel</a>`:''}</p>
    </form></section>`;
}

function card(base,path,model,fact) {
  const live = model.version===model.latest;
  const scope = placeLabel(base,fact.place);
  const stale = fact.replacedBy;
  return `<li class="fact-item" id="fact-${e(fact.id)}" data-medium="${e(fact.medium)}">
    <p class="fact-kicker">${e(factTopics[fact.topic])} <span>${e(factMedia[fact.medium])}</span></p>
    <h3>${e(fact.title)}</h3>
    <p class="prose">${e(fact.direction)}</p>
    <p class="fact-place">${scope}</p>
    ${stale ? `<p><strong>${live?'Needs review':'Source later revised'}</strong> · <a href="${source(base,stale)}">Read the revision</a></p>` : ''}
    <div class="row fact-tools"><a href="${source(base,fact.decision)}">Source decision</a>
      ${live&&!stale?`<a href="${path}/check?medium=${fact.medium==='both'?(model.project.media==='game'?'play':'film'):fact.medium}&amp;target=${encodeURIComponent(storyTarget(fact.place))}">Check here</a>
        <a href="${path}?edit=${e(fact.id)}#choose">Change scope</a>`:''}
    ${live?`<details><summary>Retire this entry</summary>
      <p>This keeps the original decision and earlier versions of the bible.</p>
      <form method="post" action="${path}">${saveFields(model.version,fact.id,'retire')}
        <button class="quiet">Retire from the bible</button></form></details>`:''}</div>
  </li>`;
}

export function storyBiblePage(model) {
  const {project,latest,version,change,facts}=model;
  const base=projectPath(project.id);
  const path=base+'/bible';
  const current=version===latest;
  const stale=facts.filter(f=>f.replacedBy);
  const arranged=current?facts.filter(f=>!f.replacedBy):facts;
  return layout('Story bible',`<div class="story-bible"><div class="book-head"><div><a class="back" href="${base}">← ${e(project.title)}</a>
    <h1>Story bible</h1>
    <p>Choose what must stay true across scenes, shots and player choices.</p></div>
    <nav class="row" aria-label="Story bible">
      ${current?`<a href="#choose">${model.selected?'Edit scope':'Add a fact'}</a>`:`<a href="${path}">Current version · ${latest}</a>`}
      ${current && arranged.length?`<a href="${path}/check">Check continuity</a>`:''}
      <a href="${base}/decisions">Project decisions</a>
    </nav></div>
    ${version ? `<section id="changes" class="book-history">
      <h2>Version ${version} · ${current?'Current':'History'}</h2>
      <span><time datetime="${e(change.created_at)}">${e(change.created_at.slice(0,10))}</time></span>
      <nav class="row" aria-label="Version history">
        ${version>1?`<a href="${path}?v=${version-1}">Previous version</a>`:''}
        ${!current?`<a href="${path}?v=${version+1}">Next version</a>`:''}
      </nav>${change.action==='retire'?`<p>Retired ${e(change.title)}</p>`:''}</section>`:''}
    <div class="detail-grid studio-grid"><section class="book-facts">
      ${current && stale.length ? `<h2>Revised decisions</h2><p>These facts are on hold. Check the new direction before including it.</p>
        <ul class="index">${stale.map(f=>card(base,path,model,f)).join('')}</ul>` : ''}
      <h2>${current?'Current facts':'Facts at this version'} <span class="muted" id="fact-count" role="status">${arranged.length}</span></h2>
      ${arranged.length>1?`<div class="book-filter" hidden>
        <label>Find a fact<input type="search" aria-controls="fact-list" placeholder="Character, scene or detail"></label>
        <label>Format<select aria-controls="fact-list">
          <option value="all">All formats</option><option value="film">Film</option><option value="play">Play</option>
        </select></label>
        <button type="button" class="quiet">Clear</button>
      </div>`:''}
      ${arranged.length?`<ul id="fact-list" class="index">${arranged.map(f=>card(base,path,model,f)).join('')}</ul>`:`<p>No facts selected. Start with a detail that would change a character’s next move.</p>`}
      <p id="no-matches" hidden>No matching facts. Clear the filters to see the full list.</p>
    </section>${current?editor(base,path,model):''}</div>
    <script src="/story-bible.js" defer></script></div>`,'studio');
}
