import {StudioError} from '../studio-fields.mjs';
import {isPrivateIOSPackage} from '../revision-package.mjs';
import {canConsultSpecialists} from '../specialist-roster.mjs';
import {e,formatPostTime,layout,preferredExport,releaseQuestion} from '../studio-pages.mjs';
import {feedbackForm,reviewRoute} from './route.mjs';
import {reviewKind} from './game.mjs';
import {locateReturn,readReturn} from './reply.mjs';

const capacity=8;
function choose(store,p,query){
  const working=store.canvasVersions.state(p);
  const id=query.get('revision')??working?.current.id;
  if(query.has('notes')&&(!query.has('revision')||!/^[1-9]\d{0,8}$/u.test(query.get('notes'))))throw new StudioError('Choose a version and a page of notes.');
  const q=(query.get('q')??'').trim();
  const page=query.get('page')??'1';
  if([...query.keys()].some(k=>!['q','revision','page','notes'].includes(k)||query.getAll(k).length!==1)||
    q.length>80||/\p{Cc}/u.test(q)||!(/^[1-9]\d{0,8}$/u.test(page)))throw new StudioError('Choose a saved version.');
  const all=store.comparisonRevisions(p);
  const rows=q?all.filter(row=>row.label.toLowerCase().includes(q.toLowerCase())):all;
  const start=(Number(page)-1)*capacity;
  if(start&&start>=rows.length)throw new StudioError('Choose an available page.');
  if(id!==undefined&&!all.some(row=>row.id===id))throw new StudioError('Choose a version from this project.',404);
  return {working,id,q,total:all.length,count:rows.length,start,page:Number(page),rows:rows.slice(start,start+capacity)};
}

function picker(link,{id,q,total,count,start,page,rows,working}){
  if(total<=1)return '';
  const other=n=>link+'?'+new URLSearchParams({revision:id,q,page:n})+'#pick';
  return `<details id="pick"${q||page>1?' open':''}>
    <summary>Change version · ${total}</summary>
    <p>Your choice here leaves Canvas and your listing as they were.</p>
    ${total>capacity?`<form method="get" action="${link}#pick">
      <input type="hidden" name="revision" value="${id}">
      <label>Find a version<input type="search" name="q" value="${e(q)}" maxlength="80"></label>
      <button class="quiet">Search</button> ${q?`<a href="${link}?revision=${id}#pick">Clear</a>`:''}</form>`:''}
    <nav aria-label="Versions">${rows.map(row=>`<a href="${link}?revision=${row.id}"${row.id===id?' aria-current="true"':''}>
      <bdi>${e(row.label)}</bdi> ${row.id===working.latest.id?'<small>Newest</small>':
        row.id===working.current.id?'<small>Canvas</small>':''}</a>`).join('')||'<p>No matching versions.</p>'}</nav>
    ${count>capacity?`<div class="row">${page>1?`<a href="${e(other(page-1))}">Newer</a>`:''}
      <span>${start+1}–${start+rows.length} of ${count}</span>
      ${start+capacity<count?`<a href="${e(other(page+1))}">Older</a>`:''}</div>`:''}
  </details>`;
}

function notes(base,id,{count,page,start,rows}){
  if(!count)return '';
  const link=base+'/finish?revision='+id;
  const open=n=>link+'&amp;notes='+n+'#version-notes';
  const heading='Canvas notes on this version · '+count;
  if(!rows)return `<a class="finish-note-open" href="${open(1)}">${heading} →</a>`;
  return `<section id="version-notes"><h3>${heading}</h3>
    <p>Choose a report to check. Reopen its original moment, or prepare a question without sharing the comment.</p>
    ${rows.map(({id,body,source,ms,created_at,mission})=>`<article>
      <div class="finish-stripe"><span>${{web:'Player',preview:'Film',clip:'Gameplay clip'}[source]}${ms===null?'':' · '+(ms/1000).toFixed(3)+' s'}</span>
      <span>${e(formatPostTime.format(new Date(created_at)))}</span></div>
      <p dir="auto" class="prose">${e(body)}</p>
      <div class="finish-line"><a href="${base}/canvas?note=${id}">Open original</a>
      <a href="${base}/canvas?studioWork=retest.${id}">Plan a retest</a>
      <a href="${base}/checks/${id}">Check this note</a>
      ${mission?`<a href="${base}/missions/${mission}">Latest crew question</a>`:''}</div>
    </article>`).join('')}
    <div class="finish-line">${page>1?`<a href="${open(page-1)}">Newer notes</a>`:''}
      <span>${start+1}–${start+rows.length} of ${count}</span>
      ${start+rows.length<count?`<a href="${open(page+1)}">Older notes</a>`:''}<a href="${link}">Close notes</a>
    </div></section>`;
}

function options(base,variant,kind,step,listing,draft,scope,savedNotes){
  const {id,build,playable,media,videoAvailable,nativeBuild}=variant;
  const path=base+'/revisions/'+id;
  const link=(url,label)=>`<a href="${e(url)}">${e(label)}</a>`;
  const preview=path+'/listing-preview'+(draft?'?savedDraft=yes':'');
  const review=base+'#revision-'+id;
  const held=!!listing.held;
  const state=held?'On hold':listing.isCurrent?'Listed':listing.decision==='accepted'?'Review accepted':
    listing.decision==='changes'?'Changes requested':'Awaiting review';
  const place=kind==='movie'||kind==='story'?'Playable movie':kind==='level'?'Game with cinematics':
    build&&media?'Game and video':build?'Browser build':media?'Film':listing.target?.label||(variant.url?'External link':'Revision');
  const question=releaseQuestion(base,step,scope);
  const previewOnly=media&&!listing.entry.hasHostedVideo&&!build&&!nativeBuild&&!variant.url;
  const hideListing=held||isPrivateIOSPackage(nativeBuild);
  const exports=held?'':preferredExport(base,variant);
  const playtest=kind&&!held,screening=videoAvailable&&!held;
  const privateLinks=playtest||screening||playable&&build.playableFilm&&!held;
  return `<section class="finish-cut" data-edition="${id}">
    <div class="finish-stripe"><span>${e(place)}</span><span>${state}</span></div>
    <h2 dir="auto">${e(variant.label)}</h2>
    <div class="finish-line">
      ${playable?link(path+'/play','Play'):''}${videoAvailable?link(path+'/preview','Watch'):''}
      ${variant.url&&!held?`<a target="_blank" rel="noopener noreferrer" href="${e(variant.url)}">Open link ↗</a>`:''}
      ${link(base+'/canvas?revision='+id,'Open on Canvas')}${link(review,'Version details')}
      ${variant.pin?.pinned?link(base+'/content/frame-notes/'+variant.pin.pin,'Source and frame notes'):''}
    </div>
    ${variant.pin&&!variant.pin.pinned?'<p>The original video was unpinned. This screening keeps its own copy.</p>':''}
    <div class="finish-next" data-next="${e(step.stage)}">
      <h3>Up next</h3>
      <p>${e(step.why)}</p><a class="action" href="${e(step.href)}">${e(step.label)} →</a>
      ${question?`<details><summary>Ask the team</summary>${question}</details>`:''}
    </div>
    ${notes(base,id,savedNotes)}
    ${privateLinks?`<section class="finish-review"><h3>Private feedback</h3>
      <div class="finish-line">
        ${playtest?link(path+'/play-copy','Offline playtest'):''}
        ${screening?link(path+'/review-copy','Offline screening'):''}
        ${screening?link(path+'/first-screening','First screening'):''}
        ${playable&&build.playableFilm?link(path+'/first-choice','First viewer'):''}
        ${playable&&build.storyPaths?.format==='reading-v1'?link(path+'/first-reader','First reader'):''}
      </div>
      <p>Offline copies stay with the recipient. Invitations use Studio and expire.</p></section>`:''}
    ${exports?`<details class="finish-exports"><summary>Download for yourself</summary>${exports}</details>`:''}
    <section class="finish-launch"><h3>${held?'Review':'Prepare a release'}</h3>
      ${previewOnly?'<p>This video is a private preview. Add a finished render or a watch link as a new revision for release.</p>':''}
      ${isPrivateIOSPackage(nativeBuild)?'<p>This private iOS archive needs a separate App Store Connect version for distribution.</p>':''}
      <div class="finish-line">
        ${previewOnly&&!held?link(base+'#revisions','Add a revision'):''}
        ${link(path+'/council','Review council')}
        ${!held?link(base+'/marketing?revision='+id+'#launch-team','Launch team'):''}
        ${!hideListing?link(preview,draft?'Saved listing':'Preview listing'):''}
        ${!held&&listing.isCurrent?link('/releases/'+listing.expectedReleaseId,'Public release ↗'):''}
        ${listing.published?link(base+'/release-history','Release history'):''}
      </div>
      ${!held&&step.copyHref?link(step.copyHref,step.drafts+' marketing drafts · '+step.approved+' approved'):''}
    </section>
  </section>`;
}

function selected(p,id,{store,runner,reviewMedia,webBuilds,query}){
  const base='/studio/projects/'+p;
  const v=store.comparisonVariant(p,id);
  const variant={...v,pin:store.pinReviews.original(p,id),videoAvailable:!!(reviewMedia&&v.media),playable:!!(webBuilds&&v.build)};
  const kind=variant.playable&&reviewKind(store,p,id,v.build);
  const permissions=store.missions.scope(p);
  const scope=runner.localTextConfigured&&typeof runner.validateTask==='function'&&canConsultSpecialists(permissions)?permissions:null;
  const step=store.releaseGuide(p,id,scope?.id);
  return options(base,variant,kind,step,store.listingPreview(p,id,[]),store.listingDraft(p,id),scope,
    store.canvasNotes(p,id,Number(query.get('notes'))));
}

export async function finishRoute([,p,action],tools){
  const {query,store,request,response,check,page}=tools;
  const project=store.project(p);
  const base='/studio/projects/'+p,link=base+'/finish';
  if(action==='find'&&request.method==='POST'&&!query.size){
    const text=await readReturn(request);
    const info=locateReturn(text);
    const id=await store.findReviewCopy(p,info,check);
    return reviewRoute([,p,id,info.game?'play-copy':'review-copy','read'],tools,text);
  }
  if(action||request.method!=='GET')throw new StudioError('Open Finish & share from this project.',405);
  const list=choose(store,p,query);
  const {working,id}=list;
  const single=id===working?.current.id;
  const context=single?working?.pinned?'Pinned on Canvas':'Latest version':'Selected here';
  return page(response,layout('Finish & share',`<article class="finish-desk" data-finish>
    <header><a href="${base}">← ${e(project.title)}</a><h1>Finish &amp; share</h1></header>
    ${id?`<div class="finish-grid"><aside>
      <p class="finish-tag">${context}</p>
      ${picker(link,list)}
      ${!single?`<a href="${link}">Back to the Canvas version</a>`:''}
      <details id="find-reply"><summary>Bring feedback back</summary>
        <p>Use a reply from any offline copy of this project. We’ll open the version it came from. You decide whether to save the note.</p>
        ${feedbackForm(link+'/find','Find the original')}
      </details>
    </aside>
    ${selected(p,id,tools)}</div>`:`<section class="panel">
      <h2>Save a version to try with someone</h2><p>Build a game for Canvas or save a cut as a private preview. You can also attach an existing build, video or link.</p>
      <div class="finish-line"><a href="${base}/levels">Level Studio</a><a href="${base}/content">Content Studio</a>
      <a href="${base}#revisions">Add a revision</a><a href="${base}/marketing">Plan your launch</a></div></section>`}
    </article>`,'studio'));
}
