import {maxChapters} from './reading-copy.mjs';

function bookRow(versions,e,chosen){
  const current=chosen?versions.find(v=>v.id===chosen.id):versions[0];
  return `<li>
    <label><span dir="auto">${e(current.title)}</span>
      <select aria-label="Version of ${e(current.title)}"${versions.length===1?' disabled':''}>
        ${versions.map(v=>`<option value="${v.id}" data-size="${v.characters}" data-title="${e(v.title)}"${v.id===current.id?' selected':''}>Version ${v.version} · ${versions.length===1?v.characters.toLocaleString('en')+' characters':e(v.title)}</option>`).join('')}
      </select>
    </label>
    <div class="ms-line">
      <button type="button" class="quiet" data-add>Add</button>
      <button type="button" class="quiet" data-up>Earlier</button>
      <button type="button" class="quiet" data-down>Later</button>
      <button type="button" class="quiet" data-remove>Remove</button>
    </div>
  </li>`;
}

function chooseEdition(base,shelf,edition,e){
  const choices=shelf?.filter(row=>row.id!==edition?.id);
  if(!choices?.length)return '';
  const comparing=Boolean(edition);
  return `<form class="ms-editions" action="${base}/reading" method="get">
      ${comparing?`<input type="hidden" name="edition" value="${edition.id}">`:''}
      <label>${comparing?'Compare with':'Saved editions'}
        <select name="${comparing?'against':'edition'}">
          ${choices.map(v=>`<option value="${v.id}"${v.id===edition?.against?.id?' selected':''}>${v.number} · ${e(v.title)} · ${v.count} ch · ${v.created.slice(0,10)}</option>`).join('')}
        </select>
      </label>
      <button type="submit" class="quiet">${comparing?'Compare':'Open edition'}</button>

    </form>`;
}

function editionInfo(base,edition,shelf,e){
  const {against,number,entries}=edition;
  const newer=entries.filter(row=>row.latest).length;
  const changed=entries.filter(row=>row.labels?.length).length;
  return `<section class="ms-edition" aria-label="Private edition">
    <div class="ms-line">
      <h2>Edition ${number}</h2>
      <small>Saved ${edition.created.slice(0,10)} · Private</small>
    </div>
    ${newer?`<p>${newer} newer chapter draft${newer===1?' is':'s are'} available. This edition keeps the versions you chose.</p>`:''}
    <div class="ms-line"><a data-book-map href="${base}/map?edition=${edition.id}">Follow this edition into film and play →</a>
      <a data-book-adapt href="${base}/screenplays?edition=${edition.id}">Choose scenes for a screenplay</a></div>
    ${against?'':chooseEdition(base,shelf,edition,e)}
    ${against?`<div class="ms-edition-diff" id="changes" data-book-diff>
      <strong>Edition ${number} compared with edition ${against.number}</strong>
      <p>${changed} changed or added · ${against.omitted.length} omitted · ${entries.length-changed} unchanged</p>
      ${against.changed.length?`<p>Book details changed · ${against.changed.join(', ')}</p>`:''}
      ${against.omitted.length?`<details><summary>Omitted chapters · ${against.omitted.length}</summary>
      ${against.omitted.map(c=>`<p>Omitted · <a href="${base}/${c.revision}"><bdi>${e(c.title)}</bdi> · v${c.version}</a></p>`).join('')}
      </details>`:''}
      <div class="ms-edition-actions">
        ${changed?`<a href="#chapter-${entries.findIndex(row=>row.labels.length)+1}">First change ↓</a>`:''}
        <a href="${base}/reading?edition=${against.id}&amp;against=${edition.id}">See the other side</a>
        <a href="${base}/reading?edition=${edition.id}">Stop comparing</a>
      </div>
      ${shelf.length>2?`<details><summary>Choose another edition</summary>${chooseEdition(base,shelf,edition,e)}</details>`:''}
    </div>`:''}
  </section>`;
}

function chapterNotes(base,c,row,index,entries){
  if(!row)return '';
  const {prior,labels,position,latest}=row;
  const next=labels?.length?entries.findIndex((r,i)=>i>index&&r.labels.length):-1;
  const changes=[];
  if(labels?.includes('Added'))changes.push('Added');
  if(labels?.includes('Moved'))changes.push('From chapter '+position);
  if(labels?.includes('Rewritten'))changes.push('Retitled');
  if(prior&&prior.revision!==c.id)changes.push('v'+prior.version+' → v'+c.version);
  const compare=(id,label)=>`<a href="${base}/${c.id}/drafts?with=${id}">${label}</a>`;
  return `<div class="ms-edition-actions">
    ${changes.length?`<strong>${changes.join(' · ')}</strong>`:''}
    <a href="${base}/${c.id}">Open v${c.version}</a>
    ${prior&&prior.revision!==c.id?compare(prior.revision,'Compare with v'+prior.version):''}
    ${latest&&latest.id!==prior?.revision?compare(latest.id,'See newer draft v'+latest.version):''}
    ${labels?.length?next<0?'<a href="#changes">Summary ↑</a>':`<a href="#chapter-${next+1}">Next change ↓</a>`:''}
  </div>`;
}

function arrange({base,catalog,copy,shelf},e){
  if(!catalog.length)return `<h1>Reading copy</h1><p>You can assemble a private book once you have saved a draft.</p>
    <a class="action" href="${base}/new">Write a chapter</a>`;
  const chapters=copy?.chapters??[];
  const ids=chapters.map(c=>c.id);
  const groups=new Map(catalog.flatMap(group=>group.map(row=>[row.id,group])));
  const included=new Set(ids.map(id=>groups.get(id)));
  return `<h1>Choose chapters</h1>
    <p>Arrange any drafts for private reading. Your film and game sources stay as they are.</p>
    ${chooseEdition(base,shelf,null,e)}
    <form method="post" action="${base}/reading/preview" data-book-form autocomplete="off">
      <input type="hidden" name="selection" value="${e(JSON.stringify(ids))}">
      <div class="ms-book-info">
        <label>Book title<input name="title" maxlength="160" required value="${e(copy?.title??'')}" dir="auto"></label>
        <label>Author (optional)<input name="byline" placeholder="Name or pen name" maxlength="120" value="${e(copy?.byline??'')}" dir="auto"></label>
        <label>Language<input name="language" required maxlength="64" value="${copy?.language??'en'}" placeholder="en, es, pt-BR…" title="Use a code such as en, es or pt-BR"></label>
      </div>
      <div class="ms-book-actions ms-line">
        <button class="action" type="submit" disabled>Preview reading copy</button>
        <output role="status" aria-live="polite"></output>
      </div>
      <noscript>Enable JavaScript to choose chapters.</noscript>
      <div class="ms-book-lists">
        <section aria-labelledby="in-copy">
          <h2 id="in-copy">Reading order</h2>
          <ol data-included tabindex="-1">${chapters.map(c=>bookRow(groups.get(c.id),e,c)).join('')}</ol>
        </section>
        <section aria-labelledby="available">
          <div class="ms-line">
            <h2 id="available">Available chapters</h2>
            <button type="button" class="quiet" data-add-all>Add all</button>
          </div>
          <ul data-remaining>${catalog.filter(group=>!included.has(group)).map(group=>bookRow(group,e)).join('')}</ul>
        </section>
      </div>
      <p>Up to ${maxChapters} chapters and 3 million characters. The order applies to this copy. It does not rearrange your manuscript.</p>
    </form>
    <script type="module" src="/manuscript/reading-client.mjs"></script>`;
}

function preview({base,copy,saved,edition,shelf},e){
  const {title,byline,language,chapters,review}=copy;
  const target=base+'/reading/';
  return `<div class="ms-book-check">
    <h1 dir="auto">${e(title)}</h1>
    <p>${byline?`<bdi>${e(byline)}</bdi> · `:''}${language} · ${chapters.length} chapter${chapters.length===1?'':'s'}</p>
    ${edition?editionInfo(base,edition,shelf,e):saved?`<p><a href="${base}/reading?edition=${saved.id}">Open saved edition ${saved.number} →</a></p>`:''}
    ${edition?'':'<p>Open each title to check the exact text. The file includes these drafts in this order. Version numbers, approval history and crew notes stay in Studio.</p>'}
    <ol data-preview-text>
      ${chapters.map((c,i)=>`<li id="chapter-${i+1}" tabindex="-1"><details><summary><bdi>${e(c.title)}</bdi> · v${c.version}</summary>
        <div class="ms-quote" lang="${language}" dir="${copy.direction}" tabindex="0">${e(c.body)}</div>
      </details>${chapterNotes(base,c,edition?.entries[i],i,edition?.entries)}</li>`).join('')}
    </ol>
    <form method="post" action="${target}arrange">
      <input type="hidden" name="title" value="${e(title)}">
      <input type="hidden" name="byline" value="${e(byline)}">
      <input type="hidden" name="language" value="${language}">
      <input type="hidden" name="selection" value="${e(JSON.stringify(chapters.map(c=>c.id)))}">
      <input type="hidden" name="review" value="${review}">
      <div class="ms-line">
        ${!edition&&!saved?`<button type="submit" formaction="${target}save" class="action" data-save-edition>Save private edition</button>`:''}
        <button type="submit" formaction="${target}epub" class="${edition||saved?'action':'quiet'}">Download EPUB</button>
        <button type="submit" formaction="${target}html" class="quiet">Download HTML</button>
        <button type="submit" class="quiet">${edition?'Make another edition':'Change selection'}</button>
      </div>
    </form>
    ${!edition&&!saved?'<p>Saving keeps this title, byline and chapter order in your project. Only you can choose what to share.</p>':''}
    <p>Choose EPUB for an e-reader or HTML to read offline, print or save a PDF in your browser. Anyone with the downloaded file can read it.</p>
  </div>`;
}

export function readingPage(view,e){
  return `<div class="ms ms-book">
    <nav aria-label="Reading copy"><a href="${view.base}">← Manuscript</a>${!view.catalog?`<a href="${view.base}/reading">Choose chapters</a>`:''}<a href="${view.base}/outlines">Outlines</a><a href="${view.root}">${e(view.project.title)}</a></nav>
    <div class="ms-heading"><strong>Reading copy</strong><span>${view.edition?'Private · Saved':'Private · '+(view.catalog?'1':'2')+' of 2'}</span></div>
    ${view.catalog?arrange(view,e):preview(view,e)}
  </div>`;
}
