import {progressUrl} from './progress-page.mjs';
import {filters} from './chapter-map.mjs';

const count=(n,label)=>n+' '+label+(n===1?'':'s');

export const workLabel=({films,scenes})=>[films&&count(films,'film board'),scenes&&count(scenes,'playable scene')].filter(Boolean).join(' · ');

export const screeningLabel=({boards,takes})=>
  boards.length&&takes.length?'Read, watch and play':boards.length?'Read and watch':'Read and play';

export function screeningUrl(base,{revision,boards,takes}){
  const board=boards[0],take=takes[0];
  return base+'/'+revision+'/compare?'+(board?'board='+board.id:'')+
    (take?(board?'&amp;':'')+'take='+take.id:'&amp;watch=board');
}

function selection(base,root,chapter,passage,index,e){
  const {boards,takes,revision,sourceVersion,active}=passage;
  const chapterUrl=base+'/'+revision;
  const match=active?'Open chapter':revision===chapter.source?'Earlier approval':'Earlier source';
  const link=(row,film)=>{
    const target=film?root+'/content/storyboards/'+row.id+'/'+row.version:root+'/story-lab/'+row.id;
    const label=film?'Board v'+row.version:'Take '+row.version;
    const original=`<a href="${target}"><span>${label}</span> <bdi>${e(row.title)}</bdi></a>`;
    if(active||!chapter.source)return original;
    const kind=film?'board':'take';
    const action=film?'Rework film':'Rework scene';
    const url=base+'/'+chapter.source+'?source='+chapter.decision+'&amp;'+kind+'='+row.id;
    return `<div class="mp-redo">${original}
      <a href="${url}#adapt" data-rework-${kind} aria-label="${action} · ${e(row.title)}">${action} →</a>
    </div>`;
  };
  const screening=screeningLabel(passage);
  return `<section class="mp-passage" data-passage-group>
    <div class="mp-source">
      <h3>Selection ${index+1}</h3>
      <a href="${chapterUrl}"${active?'':' class="mp-earlier"'}>${match} · v${sourceVersion}</a>
    </div>
    <div class="mp-screen">
      <a href="${screeningUrl(base,passage)}" data-chapter-compare>${screening} <span aria-hidden="true">→</span></a>
      <a href="${progressUrl(base,passage)}" data-follow>Follow this passage</a>
      ${boards[0]?.version>1?'<small>The comparison uses the original board.</small>':''}
      ${takes.length>1||boards.length>1?'<small>Switch versions in the comparison.</small>':''}
    </div>
    <div class="mp-items">
      ${boards.map(row=>link(row,true)).join('')}
      ${takes.map(row=>link(row,false)).join('')}
    </div>
  </section>`;
}

function entry({base,root},row,open,e){
  const {id,title,version,source,decisionVersion,drafts,changed,ready,passages}=row;
  const sourceState=source?'Source v'+decisionVersion:row.action==='withdraw'?
    'Approval withdrawn for v'+decisionVersion+(decisionVersion===version?'':' · Draft v'+version):'Draft v'+version;
  const titleUrl=base+'/'+id;
  const names=`<bdi>${e(title)}</bdi>${drafts?` <small>v${version}</small>`:''}`;
  const state=`<span class="mp-state">${sourceState}${drafts?' · Newer draft':''}
    ${changed?' <strong>Source changed</strong>':''}</span>`;
  const info=`<span class="mp-no">${String(row.number).padStart(2,'0')}</span>
    <span class="mp-name">${names}${state}</span>`;
  const adapt=`<a href="${base}/${source}#adapt">Adapt a passage</a>`;
  if(!passages.length)return `<div class="mp-row" data-chapter>
    ${info}<div class="mp-plain">
    ${source?adapt:`<a href="${titleUrl}">Review draft</a>`}
    ${drafts?`<a href="${titleUrl}">Open v${version}</a>`:''}</div></div>`;
  return `<details data-chapter${open?' open':''}>
    <summary class="mp-row">${info}
      <span class="mp-count">${workLabel(row)}</span>
      <span class="mp-fold" aria-hidden="true"></span>
    </summary>
    ${changed||drafts?`<div class="mp-actions">
      <a href="${titleUrl}">Open chapter v${version}</a>
      ${drafts?`<a href="${base}/${source}">Open source v${decisionVersion}</a>`:''}
      ${ready?adapt:''}
    </div>`:''}
    ${changed?'<p class="mp-tip">Earlier work still opens with the words it used. Check what changed before you revise it.</p>':''}
    ${passages.map((item,i)=>selection(base,root,row,item,i,e)).join('')}
  </details>`;
}

const explanations={
  all:'Open a chapter to see the film boards and playable scenes made from its passages.',
  changed:'At least one adaptation uses an earlier or withdrawn approval. Open the original passage before you revise it.',
  drafts:'A newer draft is waiting. Adaptations can still use the approved source.',
  ready:'These approved chapters have no film board or playable scene from the current approval.'
};

export function chapterMapPage(view,e){
  const {base,root,project,chapterMap:{rows,show,counts,page,pages}}=view;
  const link=(filter,n=1)=>base+'/map?show='+filter+(n>1?'&amp;page='+n:'');
  return `<div class="ms mp" data-chapter-map>
    <nav class="ms-heading" aria-label="Writing tools"><a href="${base}">← Manuscript</a>
      <a href="${base}/find" target="_blank" rel="noopener">Find in this story ↗</a>
      <a href="${base}/new">New chapter</a></nav>
    <p class="ms-kicker">Private · ${e(project.title)}</p>
    <h1>Chapter map</h1>
    <p>${explanations[show]}</p>
    <nav class="mp-filter" aria-label="Filter chapters">
      ${Object.entries(filters).map(([key,label])=>`<a href="${link(key)}"${show===key?' aria-current="page"':''}>${label} <span>${counts[key]}</span></a>`).join('')}
    </nav>
    <div class="mp-list">
      ${rows.map((row,i)=>entry(view,row,i===0,e)).join('')}
      ${rows.length?'':!counts.all?`<p>Start with a private draft. <a href="${base}/new">Write a chapter</a></p>`:
        `<p>No chapters match this filter. <a href="${base}/map">Show all chapters</a></p>`}
    </div>
    ${pages>1?`<nav class="mp-pagination" aria-label="Chapter pages">
      ${page>1?`<a href="${link(show,page-1)}">← Previous</a>`:''}
      <span>Page ${page} of ${pages}</span>
      ${page<pages?`<a href="${link(show,page+1)}">Next →</a>`:''}</nav>`:''}
    <footer>Made separately? See all <a href="${root}/content/storyboards">Storyboards</a> or open <a href="${root}/story-lab">Story lab</a>.</footer>
  </div>`;
}
