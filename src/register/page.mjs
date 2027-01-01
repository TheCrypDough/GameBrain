import {kinds} from './store.mjs';
import {roles} from '../references/plan.mjs';

const label=row=>row.name+' · '+row.state;
const option=(id,text,current,e)=>`<option value="${e(id)}"${current===id?' selected':''}>${e(text)}</option>`;
function identity(row,file,preview,e){
  if(preview&&file?.preview?.startsWith('image/'))
    return `<img loading="lazy" src="/studio/library/assets/${file.asset}/versions/${file.id}/preview" alt="">`;
  return `<span aria-hidden="true">${e(kinds[row.role][0])}</span>`;
}
function edit({base,selected,mode,pins,request},e){
  const prior=mode==='add'?null:selected;
  const missing=mode==='update'&&prior.file&&!pins.some(pin=>pin.id===prior.file);
  const updating=mode==='update',title=updating?'New version of '+prior.code:
    prior?'Add a variant of '+prior.code:'Plan an asset';
  return `<form action="${base}" method="post" data-ar-edit>
    <input type="hidden" name="request" value="${request}">
    <input type="hidden" name="mode" value="${mode}">
    <input type="hidden" name="prior" value="${prior?.id??''}">
    <h2>${title}</h2>
    <p>${updating?'Earlier shots keep the version they used.':prior?'Keep the asset and name the change, such as night or after the storm.':'Start with something that needs to match across two shots. You can attach the file later.'}</p>
    <div class="ar-fields">
      <label>Type<select name="role">${Object.entries(kinds).filter(([id])=>!prior||prior.role===id)
        .map(([id,[,name]])=>option(id,name,prior?.role,e)).join('')}</select></label>
      <label>Name<input name="name" maxlength="80" required value="${e(prior?.name??'')}" placeholder="Mira"></label>
      <label>Variant<input name="state" maxlength="64" required value="${e(updating?prior.state:prior?'':'Base')}" placeholder="Rain soaked"></label>
    </div>
    <label>What must stay the same?
      <textarea name="cue" rows="2" maxlength="280" required placeholder="Freckles across the nose. A single gold earring.">${e(prior?.cue??'')}</textarea></label>
    <label>Pinned Library version
      <select name="file"${missing?' required':''}>${missing?
        '<option value="" disabled selected>Original unpinned · choose a replacement or plan without a file</option>':''}
        <option value="${missing?'plan':''}">Plan without a file</option>
        ${pins.map(pin=>`<option data-kind="${e(pin.kind)}" data-extension="${e(pin.extension)}" value="${pin.id}"${updating&&pin.id===prior.file?' selected':''}>${e(pin.title+' · '+pin.label+' / '+pin.kind)}</option>`).join('')}
      </select></label>
    <small data-ar-file-hint>Use an exact file version pinned to this project.</small>
    <div class="ar-options"><button class="action">${updating?'Save new version':prior?'Save variant':'Add to register'}</button>
    <a href="${prior?base+'/'+prior.id+'#selected':base}">Cancel</a>
    <a href="/studio/library" target="_blank" rel="noopener">Open Library ↗</a></div>
  </form>`;
}

function detail(view,files,uses,e){
  const {base,root,selected:r,history,preview}=view;
  const current=r.id===history[0].id;
  const pin=files.get(r.file),ref=uses.get(r.id)??[];
  return `<section class="ar-focus" aria-label="Selected version">
    <div class="ar-options"><strong>${r.code} · v${r.revision}</strong><a href="${base}">All entries</a></div>
    <h2>${e(label(r))}</h2><p dir="auto">${e(r.cue)}</p>
    ${pin?`<div class="ar-source"><div class="ar-icon">${identity(r,pin,preview,e)}</div><div>
      <strong>${e(pin.title)}</strong><p>${e(pin.label)}</p>
      <small>${pin.credit&&pin.rights?'Credit and rights recorded · check before release':'Check Library credit and rights'}</small></div></div>`:
      `<p class="ar-missing">${r.file?'This file is no longer pinned. Restore the original pin or make a new version.':'Planned · choose a Library version when you have the reference.'}</p>`}
    <div class="ar-options">
      ${current?`<a class="action" href="${base}/${r.id}/update#selected">${pin?'Edit next version':'Choose file or edit'}</a>
      <a href="${base}/${r.id}/variant#selected">Add variant</a>`:
      `<a href="${base}/${history[0].id}#selected">Current version →</a>`}
      ${current&&pin?`<a href="${root}/content/references#asset-${r.id}">Use in shot references →</a>`:''}
    </div>
    <h3>Used in shot references · ${ref.length}</h3>
    ${ref.length?`<ul>${ref.map(s=>`<li><a href="${root}/content/references/${s.id}#review">${e(s.title)} · v${s.version}${s.latest?'':' · earlier set'}</a>
      ${s.board?`<a href="${root}/content/storyboards/${s.board}/${s.board_version}#shot-${s.shot}">Board v${s.board_version} →</a>`:''}</li>`).join('')}</ul>`:
      '<p>No saved set uses this register version yet.</p>'}
    ${history.length>1?`<h3>Version history</h3><ul>${history.map(h=>`<li><a href="${base}/${h.id}#selected"${r.id===h.id?' aria-current="page"':''}>v${h.revision} · ${e(h.state)} · ${h.saved.slice(0,10)} · ${uses.get(h.id)?.length??0} uses</a></li>`).join('')}</ul>`:''}
  </section>`;
}

// Two states of the same garment. Keep the tear and the two buttons in
// both designs so the beginner can test a specific continuity decision.
function wardrobePair(){
  const coat=(x,wet)=>`<g transform="translate(${x},0)">
    <path d="M-22 58 0 67 22 58 46 69 66 133 47 141 32 104 38 168Q0 178-38 168L-32 104-48 141-66 133-45 69Z" fill="${wet?'#305063':'#47879b'}" stroke="#192f39" stroke-width="3"/>
    <path d="M-25 57 0 106 25 57 18 47-18 47Z" fill="#162f42"/>
    <path d="M-21 53-30 64-22 70-31 74 0 104 26 73 18 68 29 65 21 53 0 86Z" fill="${wet?'#7196a0':'#8cc7cd'}"/>
    <path d="M0 104v65m-29-34 17 4m41-4-17 4" stroke="#1b3947" fill="none" stroke-width="3"/>
    <path d="m46 133 18-7 2 7-7 3-5-3 1 5-8 3zM-46 134l-17-8-3 7 18 8z" fill="#c38140"/>
    <path d="m53 136 1 8 3 2" fill="none" stroke="#e7ae62" stroke-width="1.7"/>
    <circle r="4" cy="112" cx="6" fill="#f8bf63"/><circle r="4" cy="128" cx="6" fill="#f8bf63"/>
    ${wet?'<path d="M-38 145C-23 145-14 160 0 152S25 144 35 150L38 168Q0 178-38 168Z" fill="#182e45" opacity=".85"/><path d="m32 76-3 9m-47 30-2 6m-21-37-4 11m61 42-4 10m30-46-3 10" stroke="#b8e2e4" stroke-width="2" stroke-linecap="round"/>':''}
    <path d="M-19 47 0 36 19 47M0 36V26" fill="none" stroke="#c0c4bc" stroke-width="3"/>
    <circle cx="0" cy="23" r="5" fill="#e7a354"/>
  </g>`;
  return `<figure class="ar-pair"><svg viewBox="0 0 340 196" role="img" aria-label="A blue coat with two brass buttons and a torn cuff. In the second shot only the hem is dark with rain.">
    <path d="M0 0H340V196H0Z" fill="#1d2c32"/><path d="M170 0H340V196H170Z" fill="#263745"/>
    <path d="M16 23H324" stroke="#9ab3be" stroke-width="2"/>
    ${coat(85,false)}${coat(255,true)}
  </svg><figcaption><span><b>WD01</b> · Dry</span><span><b>WD01-2</b> · Wet</span></figcaption></figure>`;
}

export function registerPage(view,e){
  const {root,base,project,pins,rows,selected,mode,preview}=view;
  const files=new Map(pins.map(f=>[f.id,f])),uses=new Map();
  for(const use of view.uses){
    if(!uses.has(use.entry))uses.set(use.entry,[]);
    uses.get(use.entry).push(use);
  }
  const ready=rows.filter(r=>files.has(r.file)).length;
  const items=Object.entries(kinds).map(([role,[,title]])=>{
    const group=rows.filter(row=>row.role===role);
    if(!group.length)return '';
    return `<section data-ar-group><h3>${e(title)} <small>· ${group.length}</small></h3>
    ${group.map(r=>{
      const file=files.get(r.file),count=uses.get(r.id)?.length??0;
      const state=file?'pinned':r.file?'missing':'planned';
      return `<a data-ar-row="${state}" data-ar-match="${e([title,r.code,r.name,r.state,r.cue,file?.title,file?.label].join(' '))}"
        href="${base}/${r.id}#selected"${r.id===selected?.id?' aria-current="page"':''}>
        <div class="ar-icon">${identity(r,file,preview,e)}</div>
        <div><b>${r.code} <small>· v${r.revision}</small></b><strong>${e(label(r))}</strong>
        <small>${file?e(file.title+' · '+file.label):r.file?'Pin missing':'Planned'}${count?' · '+count+' '+(count===1?'use':'uses'):''}</small></div>
        <span aria-hidden="true">→</span></a>`;
    }).join('')}</section>`;
  }).join('');
  return `<section class="ar-book" data-asset-book>
    <div class="ar-options"><a href="${root}/content">← ${e(project.title)} · Content Studio</a>
      <a href="${root}/content/storyboards">Storyboards</a><a href="${root}/content/references">Shot references</a><a href="${root}/content/matches">Match shots</a>
      <a href="/studio/library">Library</a></div>
    <header><div><h1>Asset register</h1><p>Plan what has to match. Reuse a character, costume or location in every shot.</p></div>
      ${rows.length?`<a class="action" href="${base}#selected">Plan an asset</a>`:''}</header>
    <div class="ar-layout">
      <div id="selected">${selected&&mode==='add'?detail(view,files,uses,e):edit(view,e)}</div>
      <section class="ar-list" aria-label="Project assets">
        ${rows.length?`<div class="ar-tools"><label>Find an asset<input type="search" data-ar-search placeholder="Name, code or detail"></label>
          <label>Show<select data-ar-filter><option value="">All · ${rows.length}</option><option value="pinned">Pinned · ${ready}</option>
          <option value="needed">Needs a file · ${rows.length-ready}</option></select></label></div>
          <output data-ar-total aria-live="polite">${ready} of ${rows.length} have a pinned file</output>
          ${items}`:`<h2>One asset, two states</h2>
          <p>Choose Wardrobe and plan a coat for a dry scene. Then add a wet variant for the next shot. Both get their own code. Editing either keeps earlier versions intact.</p>
          ${wardrobePair()}
          <p>In Shot references, choose the code to bring in the exact file and its direction. Only you decide what to share.</p>`}
      </section>
    </div></section>
    <script type="module" src="/register/page.js"></script>`;
}
