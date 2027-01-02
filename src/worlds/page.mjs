import {e,layout} from '../studio-pages.mjs';
import {slots} from './store.mjs';
import {readingPreview} from './reading-page.mjs';

const labels={game:'Game',film:'Film',content:'More'};
const enter={game:'Explore game',film:'Explore film',content:'Explore release'};

export function worldLinks(worlds){
  if(!worlds.length)return '';
  return `<section class="world-links"><h2>${worlds.length===1?'Story world':'Story worlds'}</h2>
    <ul>${worlds.map(item=>`<li><a href="/worlds/${item.id}">${e(item.title)} <span aria-hidden="true">→</span></a></li>`).join('')}</ul></section>`;
}
function portal({title,invitation,entries,reading},profile,preview=false){
  const heading=preview?'h2':'h1',sub=preview?'h3':'h2';
  return `<section class="world-portal">
    <header>
      <a href="/creators/${profile.id}">${e(profile.name)}</a>
      <${heading}>${e(title)}</${heading}>
      <p>${e(invitation)}</p>
    </header>
    ${readingPreview(reading,preview)}
    <ol>${entries.map(({work,note},i)=>{
      if(!work)return `<li class="world-missing">Part ${i+1} is unavailable. Choose a current release below.</li>`;
      const link='/releases/'+work.id;
      return `<li><a class="world-piece" href="${link}">
        <div class="world-view" data-format="${e(work.media)}">${work.coverAlt?
          `<img src="${link}/cover" alt="${e(work.coverAlt)}" decoding="async">`:''}</div>
        <div class="world-label">${labels[work.media]} <span aria-hidden="true">/</span> 0${i+1}</div>
        <${sub}>${e(work.title)}</${sub}>
        ${note?`<p>${e(note)}</p>`:''}
        <strong>${enter[work.media]} <span aria-hidden="true">→</span></strong>
      </a></li>`;
    }).join('')}</ol></section>`;
}

export function worldPage(world,origin){
  const url=origin+'/worlds/'+world.id;
  const cover=world.entries.find(x=>x.work.coverAlt)?.work;
  const graph={title:world.title,type:'website',url,description:world.invitation};
  if(cover)Object.assign(graph,{image:origin+'/releases/'+cover.id+'/cover','image:alt':cover.coverAlt});
  return layout(world.title,portal(world,{id:world.creator,name:world.name})+
    `<details class="world-share"><summary>Share this world</summary>
      <label>World link<input readonly value="${e(url)}"></label></details>`,'discovery',graph);
}

function editor(path,choices,saved,row){
  if(choices.length<2&&!row)return `<p class="notice">Start with two current releases under this creator credit.
    A film and its game can point to one another here. Both keep their own ratings and destinations.</p>`;
  return `<section class="panel world-compose" id="edit">
    <h2>${saved?'Edit the next version':'Create a story world'}</h2>
    <p>Give a visitor a reason to try each part. Choose which one to show first. Saving opens a private preview.</p>
    <form action="${path}" method="post" class="review">
      ${row?`<input type="hidden" name="guard" value="${row.guard}">`:''}
      <label>World title<input name="title" required maxlength="100" placeholder="The Last Crossing" value="${e(saved?.title??'')}"></label>
      <label>Invitation<textarea name="invitation" required maxlength="400" rows="3"
        placeholder="The last ferry left an hour ago. Who is signalling from the island?">${e(saved?.invitation??'')}</textarea></label>
      ${slots.map(n=>{
        const part=saved?.entries[n-1];
        return `<fieldset><legend>Part ${n}${n===3?' · optional':''}</legend>
          <label>Release<select name="release${n}"${n===3?'':' required'}>
            <option value="">${part&&!part.work?'Unavailable · choose a current release':n===3?'No third part':'Choose a current release'}</option>
            ${choices.map(work=>`<option value="${work.id}"${part?.release===work.id?' selected':''}>${labels[work.media]} · ${e(work.title)} · ${e(work.revision)}</option>`).join('')}
          </select></label>
          <label>Introduction · optional<input name="note${n}" maxlength="180" value="${e(part?.note??'')}"></label>
        </fieldset>`;
      }).join('')}
      <button class="action" name="intent" value="save">Save private preview</button>
    </form></section>`;
}

function preview({profile,row,saved,live},path){
  if(!row)return '';
  const visible=live.has(row.id),updated=row.latest===row.live;
  return `<div class="world-draft">
    <div class="row"><strong>${updated&&visible?'Published':'Private preview'} · version ${row.latest}</strong>
      <a class="quiet" href="#edit">Edit selection</a>
      ${saved.ready?`<a href="${path}/reading" class="quiet">${saved.reading?'Replace reading':'Add a reading'}</a>`:''}
      ${saved.reading&&saved.ready?`<form action="${path}/reading" method="post">
        <input type="hidden" name="guard" value="${row.guard}">
        <button class="quiet" name="intent" value="remove">Remove from preview</button>
      </form>`:''}
      ${visible?`<a class="quiet" href="/worlds/${row.id}">View public version ${row.live}</a>`:''}
    </div>
    ${row.live&&!visible?'<p role="status">The public page is paused. A selected release left Discover. Restoring the exact selection can make it visible again. Choose Hide to keep it private.</p>':''}
    ${row.live&&visible&&saved.reading?'<p class="muted">Replacing or removing a reading changes the preview. Hide the public world or publish a new version to change what visitors can read.</p>':''}
    ${portal(saved,profile,true)}
    <div class="world-actions">
    ${!updated&&saved.ready?`<form method="post" action="${path}">
      <input type="hidden" name="guard" value="${row.guard}">
      <label><input type="checkbox" name="confirm" value="${row.latest}" required>
        Show version ${row.latest} to everyone who can reach Discover, including this text and all ${saved.entries.length} releases.</label>
      ${saved.reading?`<label><input type="checkbox" name="allowReading" value="${row.latest}" required>
        Include the exact reading, title and credit shown above. I can share these words publicly.</label>`:''}
      <button name="intent" value="publish" class="action">${row.live?'Replace public version':'Publish world'}</button>
    </form>`:''}
    ${row.live?`<form method="post" action="${path}">
      <input type="hidden" name="guard" value="${row.guard}">
      <button name="intent" value="hide" class="quiet">Hide public world</button>
      <p class="muted">The individual releases stay on Discover.</p>
    </form>`:''}
    </div></div>`;
}

export function worldStudio(view){
  const {profile,worlds,live,choices,row,saved}=view;
  const creator='/studio/creators/'+profile.id,base=creator+'/worlds';
  const path=row?base+'/'+row.id:base;
  return layout('Story worlds',`<div class="world-studio">
    <a class="back" href="${creator}">← ${e(profile.name)} · Creator profile</a>
    <${row?'div':'h1'} class="world-heading">${row?`<a href="${base}">Story worlds</a>`:'Story worlds'}</${row?'div':'h1'}>
    ${row?'<h1 class="sr-only">Review story world</h1>':''}
    ${preview(view,path)}
    ${!row&&worlds.length?`<section class="world-links"><h2>Your worlds</h2>
      <ul>${worlds.map(x=>`<li><a href="${base}/${x.id}">${e(x.title)} →</a>
        <span>Version ${x.latest} · ${live.has(x.id)?'Public version '+x.live:x.live?'Public page paused':'Private'}</span></li>`).join('')}</ul></section>`:''}
    ${editor(path,choices,saved,row)}
  </div>`,'studio');
}
