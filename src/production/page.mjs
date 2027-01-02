import { findSpecialist,specialistTeams } from '../specialist-roster.mjs';
import { caption,formats,guideFor,keys,limits,mediaFor,verdicts,visionLimit } from './plan.mjs';
import {stagesFor,stepDeck} from './steps.mjs';
import {testReview} from './improve.mjs';
import {starterPage} from './starter-page.mjs';
import {castPage} from './cast-page.mjs';
import {savedWork} from './work-page.mjs';
import {piecePreview} from './starters.mjs';
import {audiencePage} from './audience-page.mjs';
import {compareResults,retestBox} from './retest.mjs';

const options=(items,selected)=>Object.entries(items).map(([key,name])=>`<option value="${key}"${selected===key?' selected':''}>${name}</option>`).join('');
const url=row=>row.plan+'/'+row.id;
const projectLabel={game:'game',film:'film',content:'content'};
const labels={
  name:'Working title',tool:'Engine or tool and version',target:'Devices or screens',channel:'Stores or channels',
  feeling:'What should the audience feel?',action:'Action or moment',feedback:'Visible or audible response',
  rule:'What makes this work?',test:'How will you know it worked?'
};
const descriptions={
  tool:'Unreal Engine, Blender, your own tools…',target:'PC, Android, cinema…',channel:'Steam, theatrical, your site…',
  feeling:'Awe, unease, the joy of discovery…',action:'Turn the key, or cut away just before the door opens.',
  feedback:'A line of light travels under the door.',rule:'Only the first turn breaks the silence.'
};

function editorForm({base,editor,saved,project,focus},e){
  const item=editor.outputs[focus];
  const field=key=>{
    const attrs=`data-field="${key}" maxlength="${limits[key]}" placeholder="${descriptions[key]||''}"`;
    const input=['name','tool','target','channel'].includes(key)?
      `<input ${attrs} value="${e(item[key])}"${key==='name'?' required':''}>`:`<textarea rows="2" ${attrs}>${e(item[key])}</textarea>`;
    return `<label>${labels[key]}${input}</label>`;
  };
  const names=Object.fromEntries(specialistTeams.flatMap(team=>team.specialists.map(s=>[s.id,s.name])));
  const linked=saved?.outputs.filter(r=>r.project).map(r=>r.id)||[];
  return `<form inert data-planner data-focus="${focus}" data-names="${e(JSON.stringify(names))}" action="${base}" data-initial="${e(JSON.stringify(editor))}" data-media="${project.media}" data-linked="${e(JSON.stringify(linked))}">
    <section class="pp-vision"><label for="pp-vision">What do you want to make?</label>
    <textarea required id="pp-vision" rows="3" maxlength="${visionLimit}" placeholder="An ocean rescue game, a film about its lighthouse keeper and a trailer">${e(editor.vision)}</textarea>
    <div class="pp-between"><p>Local suggestions look for formats you mention. Change any of them.</p>
      <button type="button" data-suggest class="quiet">Suggest missing pieces</button></div></section>
    <div class="pp-columns"><aside class="pp-rail" aria-label="Plan order">
      <div class="pp-between"><h2>Pieces <span class="pp-tag" data-count></span></h2></div>
      <div data-lineup class="pp-lineup"></div>
      <div class="pp-add"><label>Add a piece<select data-kind>${options(formats)}</select></label>
        <button class="quiet" type="button" data-add>Add</button></div>
      <p class="pp-info">Try one row per version that needs its own crew or test.</p>
    </aside><section class="pp-body" aria-label="Edit a piece">
      <div class="pp-between"><h2 data-ordinal tabindex="-1">Piece ${String(focus+1).padStart(2,'0')}</h2>
      <div class="pp-row pp-order">
        <button type="button" data-before>Earlier</button><button type="button" data-after>Later</button>
        <button type="button" data-copy>Duplicate</button><button type="button" data-remove>Remove</button>
      </div></div>
      <div class="pp-fields"><label>Format<select data-field="kind">${options(formats,item.kind)}</select></label>${field('name')}</div>
      <div class="pp-prompt"><strong data-first></strong><p data-people></p></div>
      ${field('tool')}
      <div class="pp-fields">${field('target')}${field('channel')}</div>
      <details data-intent><summary>Direct the first test</summary>
        <p>Keep the whole idea above. Give the crew one moment it can prove.</p>
        ${field('feeling')}<div class="pp-fields">${field('action')}${field('feedback')}</div>
        ${field('rule')}${field('test')}
      </details>
      <div class="pp-between pp-save"><button class="action" type="submit" data-save>Save ${saved?'new version':'production plan'}</button>
        ${saved?`<a href="${base}/${url(saved.outputs[focus])}">Cancel</a>`:''}<span>Private · No work starts</span></div>
      <p role="status" data-message></p>
    </section></div>
  </form><noscript>Enable JavaScript to edit the plan.</noscript>`;
}

function linksFor(kind,media){
  const design=['/game-design','Game design'],weather=['/content/environment','Weather and water'];
  const shots=['/content/storyboards','Storyboards'],recordings=['/content/recordings','Edit recordings'];
  const frames=['/content/frames','Panels and sprites'],launch=['/marketing','Marketing'];
  const base=[['/story-lab','Story lab'],['/content','Content Studio'],['/tools','Project tools']];
  if(kind==='animation')return [['/cels','Cel Studio'],['/multiplane','Multiplane Studio'],shots,frames,recordings,...base];
  if(kind==='feature')return [['/actors','Performance Studio'],['/film-stage','Film stage'],shots,['/content/models','Blender models'],recordings,...base];
  if(kind==='stopmotion')return [['/content/frames/animate','Light table'],frames,['/workspace?job=miniature','Miniature crew'],['/cels','Cel Studio'],recordings,...base];
  if(kind==='book')return [['/manuscript','Manuscript'],['/bible','Story bible'],...base];
  if(kind==='mmo')return [...(media==='game'?[['/harbor','Shared world'],design]:[]),['/content/terrain','Terrain'],['/content/city','City districts'],weather,...base];
  if(mediaFor(kind)==='game')return [...(media==='game'?[design,['/harbor','Shared world']]:[]),frames,weather,['/content/models','Blender models'],...base];
  if(kind==='interactive')return [...(media==='film'?[['/content/playable-film','Playable film']]:[]),shots,['/content/moves','Camera moves'],...base];
  if(mediaFor(kind)==='film')return [shots,['/content/references','Shot references'],['/content/moves','Camera moves'],recordings,...base];
  return [recordings,shots,frames,launch,...base];
}
function work({selected,active,base,latest},e){
  const here=base+'/'+url(selected),media=mediaFor(selected.kind);
  const root='/studio/projects/'+active.id;
  return `<section class="pp-block" data-build>
    <h3>Make the first version</h3>
    ${selected.project?`<p>Working in <a href="${root}">${e(active.title)}</a></p>`:''}
    <nav class="pp-links" aria-label="Start creating">
      ${latest?`<a href="${here}/cast" data-cast-piece>Cast a character</a>`:''}
      <a href="${root}/workspace/lineups?${selected.project?'kind='+selected.kind:'piece='+selected.id}">Plan a team lineup</a>
      ${linksFor(selected.kind,active.media).map(([path,label])=>`<a href="${root}${path}">${label}</a>`).join('')}</nav>
    ${!selected.project&&latest?`<details ${active.media===media?'':'open'}><summary>Give this piece its own ${projectLabel[media]} project</summary>
      <p>Create a linked, blank project for its own team, revisions and release. Your private brief and files stay here.</p>
      <form method="post" action="${here}/project"><button class="quiet" name="create" value="yes">Create linked ${projectLabel[media]} project</button></form></details>`:''}
  </section>`;
}

function observations({selected,base,latest,sources,next,project,feedback,retests,work},e){
  const item=selected,here=base+'/'+url(item),list=item.notes;
  const stages=stagesFor(item.kind),notes=new Map(list.map(n=>[n.id,n]));
  const prepared=new Map(work.rows.map(r=>[r.id,r]));
  for(const n of list)if(n.proof==='work'&&!prepared.has(n.evidence.id))prepared.set(n.evidence.id,n.evidence);
  const created=prepared.size?`<optgroup label="Saved with this piece">${[...prepared.values()].map(r=>
    `<option value="work:${e(r.id)}" data-open="${e(r.href)}">Plan v${r.planVersion} · ${e(r.title)} · ${e(r.detail)} · ${e(r.versionId.slice(0,8))}</option>`).join('')}</optgroup>`:'';
  const choices=Object.entries(sources).map(([type,items])=>items.length?`<optgroup label="${type==='revision'?'Project revisions':'Library versions'}">${items.map(s=>
    `<option value="${type}:${s.id}">${s.project===project.id?'Here':'Linked'} · ${e(s.label)} · ${s.id.slice(0,8)}</option>`).join('')}</optgroup>`:'').join('');
  return `<section class="pp-block" id="observations">
    <div class="pp-between"><h3>Test log</h3><span class="pp-tag">v${item.version} · ${list.length} saved</span></div>
    ${list.length?`<dl class="pp-progress">${Object.entries(stages).map(([id,label])=>{
      const recent=list.find(n=>n.stage===id);
      return `<div><dt>${label}</dt><dd>${recent?verdicts[recent.result]:'No test yet'}</dd></div>`;
    }).join('')}</dl>`:''}
    <p>Record what someone actually tried. Tests stay on this version. Each new version starts with an empty log.</p>
    ${list.map(n=>{
      const revision=n.proof==='revision'&&sources.revision.find(r=>r.id===n.evidence.id);
      return `<article class="pp-result" id="test-${n.id}"${n.proof==='work'?` data-original="${e(n.evidence.id)}"`:''}>
        <div class="pp-between"><h4>${stages[n.stage]}</h4><strong>${verdicts[n.result]}</strong></div>
        <p>${e(n.where)} · ${e(n.created.slice(0,10))}</p>
        ${n.retest&&notes.has(n.retest)?compareResults(here,notes.get(n.retest),n,retests.get(n.id),verdicts,e):
          `<p data-observed>${e(n.observed)}</p>`}
        ${n.keep?`<p><b>Keep</b> · ${e(n.keep)}</p>`:''}${n.next?`<p><b>Next</b> · ${e(n.next)}</p>`:''}
        <details><summary>${n.proof==='external'?'Owner report':n.proof==='revision'?'Studio revision':n.proof==='work'?'Saved editor version':'Library version'} · ${e(n.evidence.label)}</summary>
          ${n.proof==='work'?`<a href="${e(n.evidence.href)}" target="_blank" rel="noopener">Open saved ${e(n.evidence.kind)} ↗</a>
            <p>${e(n.evidence.detail)} · Plan v${n.evidence.planVersion} · ${e(n.evidence.versionId)}</p>`:
            n.evidence.id?`<p>${e(n.evidence.id)}</p>`:'<p>Recorded by hand. No independent verification.</p>'}
          ${revision?`<p>GameBrain listing now · ${revision.listed?'Live':'Not listed'}</p>`:''}
          ${n.evidence.sha256?`<p>SHA-256 · ${e(n.evidence.sha256)}</p>`:''}
        </details>
        ${testReview({here,root:'/studio/projects/'+project.id,row:item,n,latest,post:feedback.get(n.id)},e)}</article>`;
    }).join('')}
    ${latest?`<details id="record" data-observe><summary>Record a test</summary>
      <form method="post" action="${here}/observe">
        <input type="hidden" name="id" value="${next}">
        <div role="status" data-draft-status></div>
        ${retestBox}
        <div class="pp-fields"><label>Milestone<select name="stage">${options(stages)}</select></label>
        <label>Result<select name="result">${options(verdicts)}</select></label></div>
        <label>What was tested?<select name="proof"><option value="external">Outside build, screening or other test</option>${created}${choices}</select></label>
        <a data-proof-link hidden target="_blank" rel="noopener">Open this saved version ↗</a>
        <label data-label>Build, receipt or study name<input name="label" required maxlength="180"></label>
        <label>Device, screen or setting<input name="where" required maxlength="180" placeholder="Android · phone · train station"></label>
        <label>What happened?<textarea name="observed" required rows="3" maxlength="600"></textarea></label>
        <div class="pp-fields"><label>Keep this strength<textarea name="keep" rows="2" maxlength="300"></textarea></label>
        <label>Change one thing<textarea name="next" rows="2" maxlength="300" required></textarea></label></div>
        <button class="action">Save observation</button><p>Only you can record the result. This won’t approve or publish a build.</p>
      </form>
    </details>`:''}
  </section>`;
}

function detail(view,e){
  const {project,base,saved,selected:r,latest,current}=view;
  const guide=guideFor(r),here=base+'/'+url(r);
  const inputs=keys.filter(key=>key!=='name'&&r[key]);
  const roles=guide.crew.map(id=>findSpecialist(id).name);
  return `<details class="pp-vision"><summary>The whole idea · Version ${saved.version}</summary><p class="prose">${e(saved.vision)}</p></details>
    <div class="pp-columns"><aside class="pp-rail">
      <div class="pp-between"><h2>Pieces</h2>${latest?`<a href="${here}/edit">Edit plan</a>`:`<a href="${base}">Open latest</a>`}</div>
      <nav class="pp-lineup" aria-label="Pieces">${saved.outputs.map((o,i)=>`<a href="${base}/${url(o)}"${r.id===o.id?' aria-current="page"':''}>
        <span>${String(i+1).padStart(2,'0')}</span><span>${e(o.name)}<small>${e(caption(o))}</small>${o.last?`<small class="pp-last">${stagesFor(o.kind)[o.last.stage]} · ${verdicts[o.last.result]}</small>`:''}</span></a>`).join('')}</nav>
      <details class="pp-history"><summary>${current.length} saved version${current.length===1?'':'s'}</summary>
        ${current.map(h=>`<a href="${base}/${h.id}/${h.output}" data-version="${h.id}">v${h.version} · ${e(h.created_at.slice(0,10))}${h.id===saved.id?' · Open':''}</a>`).join('')}</details>
    </aside>
    <div class="pp-body">
      <div class="pp-between"><span class="pp-tag">${formats[r.kind]} · v${r.version}</span>
        <a href="#observations">${r.notes.length?'Test log ('+r.notes.length+')':latest?'Record a test':'Test log'}</a></div>
      <h2 class="pp-title">${e(r.name)}</h2>
      ${!latest?`<p class="pp-prompt">Earlier plan · <a href="${base}">Return to the current version</a></p>`:''}
      <p class="pp-focus">${e(r.test||guide.first)}</p>
      ${savedWork(view,e)}
      ${piecePreview(view,e)}
      ${latest?stepDeck(view,guide,e):''}
      ${inputs.some(k=>k!=='test')?`<dl>${inputs.filter(k=>k!=='test').map(key=>`<div><dt>${labels[key]}</dt><dd>${e(r[key])}</dd></div>`).join('')}</dl>`:''}
      <p>Tools and targets in this plan still need verification.</p>
      <div class="pp-block" data-pp-crew>
        <h3>First review</h3><p>${e(roles.join(' → '))}</p>
        <a class="action" href="/studio/projects/${project.id}/canvas?studioWork=delivery.${r.id}">Prepare a crew question</a>
        <details><summary>Who else can help?</summary>
          <p>${e(guide.roles.filter(id=>!guide.crew.includes(id)).map(id=>findSpecialist(id).name).join(' · '))}</p>
          <a href="/studio/projects/${project.id}/team">Meet the team</a></details>
      </div>
      ${work(view,e)}
      <section class="pp-block" data-checks><h3>What to prove</h3><ol>${guide.checks.map(c=>`<li>${c}</li>`).join('')}</ol></section>
      ${observations(view,e)}
      <details data-packet><summary>Give another agent a brief</summary>
        <p>Download JSON. The exercise has the format, suggested team and tests only. The full brief also includes your entire vision and the fields of this piece. Review it before sharing.</p>
        <form class="pp-row" method="post" action="${here}/packet">
          <button class="quiet" name="scope" value="exercise">Exercise only</button>
          <button class="quiet" name="scope" value="creative">Include my creative brief</button>
        </form>
      </details>
    </div></div>`;
}

export function planPage(view,e){
  if(view.advice)return starterPage(view,e);
  if(view.cast)return castPage(view,e);
  if(view.audience)return audiencePage(view,e);
  const {project,editor,origin}=view,root='/studio/projects/'+project.id;
  return `<div class="pp" data-production>
    <nav class="pp-links" aria-label="Production navigation">
      <a href="${root}">← ${e(project.title)}</a>${view.hasIdea?`<a href="${root}/idea">Idea and team</a>`:''}<a href="${root}/canvas">Canvas</a>
      <a href="${root}/content">Content Studio</a><a href="${root}/marketing">Marketing</a>
      ${origin?`<a href="/studio/projects/${origin.owner}/production/${origin.plan}/${origin.output}">Original plan · v${origin.version}</a>`:''}
    </nav>
    <div class="pp-between pp-heading"><h1>Production plan</h1><span class="pp-tag">Private · ${editor?'Draft':'Saved'}</span></div>
    ${editor?editorForm(view,e):detail(view,e)}
    </div><script type="module" src="/production/editor.js"></script>`;
}
