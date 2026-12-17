import { randomUUID } from 'node:crypto';
import { canConsultSpecialists, findSpecialist } from './specialist-roster.mjs';
import { continuityCrew, readings, storyLead, storyReviewer, writerFor } from './story-direction.mjs';
import { continueStory } from './story-edit-page.mjs';
import { passageInfo } from './story-passages.mjs';
import { storyTarget } from './story-checks.mjs';
import { factMedia, factTopics } from './story-bible.mjs';
import { placeLabel } from './story-bible-page.mjs';
import { e, layout, projectPath } from './studio-pages.mjs';

const name=role=>e(findSpecialist(role).name);
const select=(item,label,current)=>`<option value="${e(item)}"${item===current?' selected':''}>${e(label)}</option>`;
const key=(name,value)=>`<input type="hidden" name="${name}" value="${e(value)}">`;
const where=(path,medium,target)=>path+'?medium='+medium+'&amp;target='+encodeURIComponent(target);
const screen=medium=>medium==='play'?'Play':'Film';

function chooseFacts({medium,options}) {
  return options.map(f=>{
    const [craft]=continuityCrew({medium,facts:[f]});
    return `<label class="story-pick">
      <input type="checkbox" name="fact-${e(f.id)}" value="yes" data-craft="${name(craft)}">
      <span><small>${e(factTopics[f.topic])} · ${e(factMedia[f.medium])} · ${f.place.key==='project'?'Whole project':'Here'}</small>
        <strong>${e(f.title)}</strong><span class="prose">${e(f.direction)}</span>
        <span class="story-specialist">${name(craft)}</span>
      </span></label>`;
  }).join('');
}

export function storyCheckPage(model,scope,configured) {
  const {project,version,medium,target,targets,place,options,picture,token,passage}=model;
  const address=where(projectPath(project.id)+'/bible/check',medium,target)+(passage?'&amp;field='+passage.name:'');
  const base=projectPath(project.id),book=base+'/bible',path=book+'/check';
  const canPlan=canConsultSpecialists(scope);
  const prompt=passage?passage.label:medium==='play'?'What can the player do?':'What happens on screen?';
  const sample=medium==='play'?'The player points at each boat to count it.':'The keeper counts three boats through the window.';
  return layout('Check continuity',`<div class="story-bible story-check"><div class="book-head">
      <div><a class="back" href="${book}">← Story bible · ${e(project.title)}</a>
      <h1>Check continuity</h1><p>Compare a moment with the rules you chose. The crew will try one new line and explain the difference.</p></div>
    </div>
    <form action="${path}" method="get" class="story-range" data-scope-filter>
      <label>Format<select name="medium">${select('film','Film',medium)}${select('play','Play',medium)}</select></label>
      <label>Scene, branch, shot or revision<select name="target">${targets.map(([id,title])=>select(id,title,target)).join('')}</select></label>
      <button class="quiet">Show facts</button>
    </form>
    <p data-range-changed hidden>Choose Show facts to change the location. A new location starts a fresh draft.</p>
    <p class="story-at"><strong>${screen(medium)}</strong> · ${placeLabel(base,place)} · <a href="${book}">Story bible v${version}</a></p>
    ${!options.length?`<section><h2>No matching facts</h2><p>Try another location or choose an accepted decision in the story bible.</p>
      <a class="action" href="${book}${['board','revision'].includes(place.kind)?'?focus='+encodeURIComponent(place.key):''}#choose">Add a fact</a></section>`:
    `<form data-check-scene action="${address}" method="post" class="detail-grid studio-grid">
      ${key('scopeId',scope?.id)}${key('requestId',randomUUID())}${key('token',token)}
      <section class="book-facts"><h2>Choose up to four facts <span id="story-count" role="status"></span></h2>
        <div class="story-options">${chooseFacts(model)}</div></section>
      <section class="panel story-brief">
        <label>${prompt}<textarea name="scene" rows="6" maxlength="800" placeholder="${e(sample)}" required${passage?' readonly':''}>${e(picture)}</textarea></label>
        <p class="muted">${passage?'This is the saved game text.':picture?'Keep the original text here to bring a proposal back to this shot.':'Use one line per action. Up to eight lines.'}</p>
        ${passage?.action?`<label class="story-pass-action"><input type="checkbox" name="includeAction" value="yes">
          Include the player’s preceding choice · <strong>${e(passage.action)}</strong></label>`:''}
        <label class="story-which">Line to rewrite<select name="line">
          <option value="">Let the writer choose</option>
          ${Array.from({length:8},(_,i)=>`<option value="L${i+1}">Line ${i+1}</option>`).join('')}
        </select></label><p class="muted">Every other line stays in place.</p>
        <h2>Your crew</h2>
        <ol class="story-crew"><li>${name(storyLead)}</li><li data-crafts>Choose facts to bring in specialists</li>
          <li data-writer>${name(writerFor(medium))}</li><li>${name(storyReviewer)}</li></ol>
        <details><summary>What the team receives</summary><p>The local team gets this text, the titles and wording of the facts you select, the format, their assigned guides and earlier replies in this check. No media, decision reasons or other facts are attached.</p>
          <p>The original scene stays as it is. Only you can record a new decision.</p></details>
        ${!canPlan?`<p>Allow Plan for Local specialist conversations.</p><a href="${base}/missions?agents=1#scope">Set planning permissions</a>`:
          configured===false?'<p>Start a local text model to ask this crew.</p>':
          `<button class="action">${scope.mode==='yolo'?'Queue continuity check now':'Draft continuity check'}</button>`}
      </section></form>`}
    <script src="/story-bible.js" defer></script></div>`,'studio');
}

function lineComparison(check,draft) {
  const lines=check.scene.split('\n');
  if (!draft) return `<h3>Original</h3><p class="prose">${e(check.scene)}</p>${check.line?`<p>Only line ${e(check.line.slice(1))} can change.</p>`:''}`;
  return `<div class="story-lines">${lines.map((line,i)=>{
    const changed=draft.line==='L'+(i+1);
    return changed?`<div class="story-pair">
        <div><h3>Original · Line ${i+1}</h3><p>${e(line)}</p></div>
        <div><h3>${name(writerFor(check.medium))} · Try this</h3><p>${e(draft.replacement)}</p></div>
      </div>`:`<p class="muted">${e(line)}</p>`;
  }).join('')}</div>`;
}

function concerns({check,review,priority}) {
  if (!review) return '';
  const entries=check.facts.map((fact,i)=>{
    const key='F'+(i+1);
    const {original,proposed}=review[key];
    return {key,title:fact.title,from:original.verdict,to:proposed.verdict};
  });
  const order=priority==='gaps'?{open:0,conflict:1,question:2,fits:3}:{conflict:0,question:1,open:2,fits:3};
  entries.sort((a,b)=>order[a.to]-order[b.to]||order[a.from]-order[b.from]);
  return `<nav aria-label="Findings" class="story-concerns">${entries.map(({key,title,from,to})=>`<a href="#reading-${key}">
    <span>${e(title)}</span><span data-reading="${to}">${from===to?readings[to]+' in both':readings[from]+' → '+readings[to]}</span></a>`).join('')}</nav>`;
}

function comparison(note) {
  const {support}=note;
  const earlier=note.verdict==='question';
  return `<p>${earlier?'First concern · ':''}${e(note.comparison)}</p>
    ${earlier?`<p>The second reading ${support?'found no direct clash.':'could not match both excerpts.'} Check the original text.</p>`:''}
    ${support?`<details><summary>Compare exact words</summary>
      <p>Rule · <q>${e(support.ruleText)}</q></p><p>Scene · <q>${e(support.sceneText)}</q></p></details>`:''}`;
}

function findings(base,report) {
  const {check,suggestions,review}=report;
  const crew=continuityCrew(check);
  return check.facts.map((f,i)=>{
    const key='F'+(i+1),result=review?.[key];
    const n=suggestions?.findIndex(item=>item.fact===key);
    const talk=n>=0?suggestions[n]:null;
    return `<li id="reading-${key}">
      <h3>${key} · ${e(f.title)}</h3><p class="prose">${e(f.direction)}</p>
      ${result?`<div class="story-pair story-status">
        <div><strong data-reading="${result.original.verdict}">Original · ${readings[result.original.verdict]}</strong>
        ${comparison(result.original)}</div>
        <div><strong data-reading="${result.proposed.verdict}">Proposal · ${readings[result.proposed.verdict]}</strong>
        ${comparison(result.proposed)}</div></div>`:''}
      ${talk?`<details><summary>${name(crew[n])} · Line ${e(talk.line.slice(1))}</summary>
        <p>${e(talk.idea)}</p></details>`:''}
      <div class="row fact-tools"><a href="${base}/bible?v=${check.version}#fact-${e(f.id)}">Fact in v${check.version}</a>
        <a href="${base}/decisions?saved=${e(f.decision)}#decision-${e(f.decision)}">Source decision</a></div>
    </li>`;
  }).join('');
}

export function continuityReport(base,report,missionId) {
  if (report.unavailable) return `<p>The original handoffs could not be matched. <a href="${base}/bible">Review the story bible</a>.</p>`;
  const {check,draft,stale,writerTask}=report;
  const link=stale?base+'/bible':where(base+'/bible/check',check.medium,storyTarget(check.place))+(check.game?'&amp;field='+check.game.field:'');
  return `<section id="continuity" class="story-report" aria-label="Story review">
    <p><strong>${screen(check.medium)}</strong> · ${placeLabel(base,check.place)} · <a href="${base}/bible?v=${check.version}">Story bible v${check.version}</a></p>
    ${stale?'<p><strong>Earlier direction.</strong> The selected facts or the shot have changed. Check the current story bible before using this advice.</p>':''}
    ${check.game?`<p>${e(passageInfo(check.game.field).label)}${check.game.action?' · Player choice · '+e(check.game.action):''}</p>`:''}
    ${lineComparison(check,draft)}
    ${concerns(report)}
    ${continueStory(base,missionId,report.destination)}
    <h2>${draft?'How the two versions read':'Selected facts'}</h2>
    ${draft?`<p>${name(storyReviewer)} read each version separately. Check the evidence before deciding.</p>`:''}
    <ol class="story-readings">${findings(base,report)}</ol>
    <div class="row fact-tools">
      ${draft&&!stale?`<a href="${base}/decisions?reply=${e(writerTask)}">Decide about the new line</a>`:''}
      <a href="${link}">${stale?'Current story bible':'Check another moment'}</a>
    </div></section>`;
}
