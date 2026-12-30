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

function arrange({base,catalog,copy},e){
  if(!catalog.length)return `<h1>Reading copy</h1><p>You can assemble a private book once you have saved a draft.</p>
    <a class="action" href="${base}/new">Write a chapter</a>`;
  const chapters=copy?.chapters??[];
  const ids=chapters.map(c=>c.id);
  const groups=new Map(catalog.flatMap(group=>group.map(row=>[row.id,group])));
  const included=new Set(ids.map(id=>groups.get(id)));
  return `<h1>Choose chapters</h1>
    <p>Arrange any drafts for private reading. Your film and game sources stay as they are.</p>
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
      <p>Up to ${maxChapters} chapters and 3 million characters. The order is for this download. It does not rearrange your manuscript.</p>
    </form>
    <script type="module" src="/manuscript/reading-client.mjs"></script>`;
}

function preview({base,copy},e){
  const {title,byline,language,chapters,review}=copy;
  const target=base+'/reading/';
  return `<div class="ms-book-check">
    <h1 dir="auto">${e(title)}</h1>
    <p>${byline?`<bdi>${e(byline)}</bdi> · `:''}${language} · ${chapters.length} chapter${chapters.length===1?'':'s'}</p>
    <p>Open each title to check the exact text. The file includes these drafts in this order. Version numbers, approval history and crew notes stay in Studio.</p>
    <ol data-preview-text>
      ${chapters.map(c=>`<li><details><summary><bdi>${e(c.title)}</bdi> · v${c.version}</summary>
        <div class="ms-quote" lang="${language}" dir="${copy.direction}" tabindex="0">${e(c.body)}</div>
      </details></li>`).join('')}
    </ol>
    <form method="post" action="${target}arrange">
      <input type="hidden" name="title" value="${e(title)}">
      <input type="hidden" name="byline" value="${e(byline)}">
      <input type="hidden" name="language" value="${language}">
      <input type="hidden" name="selection" value="${e(JSON.stringify(chapters.map(c=>c.id)))}">
      <input type="hidden" name="review" value="${review}">
      <div class="ms-line">
        <button type="submit" formaction="${target}epub" class="action">Download EPUB</button>
        <button type="submit" formaction="${target}html" class="quiet">Download HTML</button>
        <button type="submit" class="quiet">Change selection</button>
      </div>
    </form>
    <p>Choose EPUB for an e-reader or HTML to read offline, print or save a PDF in your browser. Anyone with the downloaded file can read it.</p>
  </div>`;
}

export function readingPage(view,e){
  return `<div class="ms ms-book">
    <nav aria-label="Reading copy"><a href="${view.base}">← Manuscript</a><a href="${view.base}/outlines">Outlines</a><a href="${view.root}">${e(view.project.title)}</a></nav>
    <div class="ms-heading"><strong>Reading copy</strong><span>Private · ${view.catalog?'1':'2'} of 2</span></div>
    ${view.catalog?arrange(view,e):preview(view,e)}
  </div>`;
}
