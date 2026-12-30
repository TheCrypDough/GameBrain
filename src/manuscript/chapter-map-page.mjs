import {progressUrl} from './progress-page.mjs';
import {views} from './edition-map.mjs';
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
  const {boards,takes,revision,sourceVersion,active,scripts=[]}=passage;
  const chapterUrl=base+'/'+revision;
  const match=chapter.book?(active?'Approved':'Earlier approval')+(revision===chapter.book.id?' · In book':' · Different from book'):
    active?'Open chapter':revision===chapter.source?'Earlier approval':'Earlier source';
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
      <h3>${passage.line?`Line ${passage.line} · Column ${passage.column}`:'Selection '+(index+1)}</h3>
      <a href="${chapterUrl}"${active?'':' class="mp-earlier"'}>${match} · v${sourceVersion}</a>
    </div>
    <div class="mp-screen">
      ${boards.length||takes.length?`<a href="${screeningUrl(base,passage)}" data-chapter-compare>${screening} <span aria-hidden="true">→</span></a>`:''}
      <a href="${progressUrl(base,passage)}" data-follow>Follow this passage</a>
      ${boards[0]?.version>1?'<small>The comparison uses the original board.</small>':''}
      ${takes.length>1||boards.length>1?'<small>Switch versions in the comparison.</small>':''}
    </div>
    <div class="mp-items">
      ${scripts.map(s=>`<a href="${base}/screenplays?script=${s.id}#scene-${s.key}">
        <span>${s.chosen===s.id?'Chosen script':'Draft script'} v${s.version} · Scene ${s.position+1}</span><bdi>${e(s.title)}</bdi></a>`).join('')}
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

function bookEntry({base,root},row,open,e){
  const {book,decisionVersion,source,passages,same,action,id,version}=row;
  const bookUrl=base+'/'+book.id;
  const chosen=same?'Approved for adaptation':source?'Approved source v'+decisionVersion:
    action==='withdraw'?'Approval withdrawn':'No source approval';
  const other=source&&!same;
  const behind=id!==book.id;
  const countLabel=[row.scripts&&count(row.scripts,'script link'),workLabel(row)].filter(Boolean).join(' · ');
  const link=source?`<a href="${base}/${source}#adapt">Adapt ${same?'a passage':'approved v'+decisionVersion}</a>`:
    `<a href="${base}/${id}">Review draft v${version}</a>`;
  const check=other?'The book and the approved source differ. Compare them before changing an adaptation.':
    !same?'Choose a source in Manuscript before adapting. The book stays as saved.':
    row.check?'Some scenes still use an earlier approval. Open their original words before revising them.':'';
  return `<details data-chapter${open?' open':''}>
    <summary class="mp-row">
      <span class="mp-no">${String(row.number).padStart(2,'0')}</span>
      <span class="mp-name"><bdi>${e(book.title)}</bdi> <small>Book v${book.version}</small>
        <span class="mp-state">${chosen}${row.check?' <strong>Check source</strong>':''}</span>
      </span>
      <span class="mp-count">${countLabel||'No linked scenes'}</span><span class="mp-fold" aria-hidden="true"></span>
    </summary>
    ${check?`<p class="mp-tip">${check}</p>`:''}
    <div class="mp-actions">
      <a href="${bookUrl}">Open book v${book.version}</a>
      ${other?`<a href="${bookUrl}/drafts?with=${source}">Compare with approved v${decisionVersion}</a>`:''}
      ${behind&&id!==source?`<a href="${bookUrl}/drafts?with=${id}">Compare with newest v${version}</a>`:''}
      ${link}
    </div>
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
  const {base,root,project,chapterMap:{rows,show,counts,page,pages,edition}}=view;
  const prefix=edition?'edition='+edition.id+'&amp;':'';
  const link=(filter,n=1)=>base+'/map?'+prefix+'show='+filter+(n>1?'&amp;page='+n:'');
  return `<div class="ms mp" data-chapter-map${edition?' data-edition-map':''}>
    <nav class="ms-heading" aria-label="Writing tools"><a href="${base}">← Manuscript</a>
      ${edition?`<a href="${base}/reading?edition=${edition.id}">← Edition ${edition.number}</a>`:''}
      <a href="${base}/find" target="_blank" rel="noopener">Find in this story ↗</a>
      ${edition?`<a href="${base}/screenplays?edition=${edition.id}">Choose scenes for a screenplay</a>`:`<a href="${base}/new">New chapter</a>`}</nav>
    <p class="ms-kicker">Private · ${e(project.title)}</p>
    <h1>${edition?`<bdi>${e(edition.title)}</bdi> · Edition ${edition.number}`:'Chapter map'}</h1>
    <p>${edition?'Count chapters with linked work. Check source flags missing approvals and differences, including earlier work.':explanations[show]}</p>
    <nav class="mp-filter" aria-label="Filter chapters">
      ${Object.entries(edition?views:filters).map(([key,label])=>`<a href="${link(key)}"${show===key?' aria-current="page"':''}>${label} <span>${counts[key]}</span></a>`).join('')}
    </nav>
    <div class="mp-list">
      ${rows.map((row,i)=>(edition?bookEntry:entry)(view,row,i===0,e)).join('')}
      ${rows.length?'':!counts.all?`<p>Start with a private draft. <a href="${base}/new">Write a chapter</a></p>`:
        `<p>No chapters match this filter. <a href="${link('all')}">Show all chapters</a></p>`}
    </div>
    ${pages>1?`<nav class="mp-pagination" aria-label="Chapter pages">
      ${page>1?`<a href="${link(show,page-1)}">← Previous</a>`:''}
      <span>Page ${page} of ${pages}</span>
      ${page<pages?`<a href="${link(show,page+1)}">Next →</a>`:''}</nav>`:''}
    <footer>Made separately? See all <a href="${root}/content/storyboards">Storyboards</a> or open <a href="${root}/story-lab">Story lab</a>.</footer>
  </div>`;
}
