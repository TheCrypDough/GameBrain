import {e,layout} from '../studio-pages.mjs';
import {passageLimit} from './reading.mjs';

function choose(view,path){
  const {shelf,edition,copy}=view;
  if(shelf)return shelf.length?`<h2>Choose a saved edition</h2>
    <p>Only books with this creator credit appear here. The book and its chapters stay private.</p>
    <ol>${shelf.map(item=>`<li><a href="${path}?edition=${item.id}"><bdi>${e(item.title)}</bdi> · Edition ${item.number}</a></li>`).join('')}</ol>`:
    `<h2>Save an edition first</h2><p>In a project with this creator credit, open Manuscript, prepare a reading copy and choose <strong>Save private edition</strong>. Then return here.</p><a class="quiet" href="/studio">Go to Studio</a>`;
  return `<a href="${path}">← Editions</a><h2><bdi>${e(edition.title)}</bdi> · Edition ${edition.number}</h2>
    <p>Choose a chapter to read in private. Only the passage you select can travel with this world.</p>
    <ol>${copy.chapters.map(c=>`<li><a href="${path}?edition=${edition.id}&amp;chapter=${c.id}"><bdi>${e(c.title)}</bdi> · v${c.version}</a></li>`).join('')}</ol>`;
}

function select({chapter,edition,copy,row},path){
  return `<a href="${path}?edition=${edition.id}">← <bdi>${e(edition.title)}</bdi> · Edition ${edition.number}</a>
    <h2 dir="auto">${e(chapter.title)}</h2>
    <p>Select text, then choose <strong>Use selection</strong>. You can also copy a single passage into the box below. Keep the words and spacing exactly as written.</p>
    <label>Private chapter · v${chapter.version}
      <textarea readonly data-source rows="9" lang="${e(copy.language)}" dir="${copy.direction}">${e(chapter.body)}</textarea>
    </label>
    <div class="row" data-tools hidden>
      <button type="button" class="quiet" data-selection>Use selection</button>
      <button type="button" class="quiet" data-opening>Try opening paragraph</button>
    </div>
    <form action="${path}" method="post" class="review" data-excerpt>
      <input type="hidden" name="intent" value="attach">
      <input type="hidden" name="guard" value="${row.guard}">
      <input type="hidden" name="edition" value="${edition.id}">
      <input type="hidden" name="revision" value="${chapter.id}">
      <label>Selected passage<textarea name="passage" rows="6" dir="${copy.direction}" lang="${e(copy.language)}" required maxlength="${passageLimit}"></textarea></label>
      <p class="muted" role="status" data-count>Up to 4,000 characters.</p>
      <label>Reading title<input name="heading" required maxlength="120" placeholder="A light on the pier" dir="auto"></label>
      <label>Credit · optional<input name="credit" maxlength="120" dir="auto"></label>
      <p>Check the exact words in the next preview. Saving keeps this version private. Publishing requires a separate decision.</p>
      <button class="action">Save reading in preview</button>
    </form>
    <script type="module" src="/worlds/select.mjs"></script>`;
}

export function readingPicker(view){
  const base='/studio/creators/'+view.row.creator+'/worlds/'+view.row.id;
  const path=base+'/reading';
  return layout('Choose a reading',`<section class="world-picker">
    <a class="back" href="${base}">← ${e(view.title)}</a>
    <h1 class="world-heading">Add a reading</h1>
    ${view.chapter?select(view,path):choose(view,path)}
  </section>`,'studio');
}

export function readingPreview(reading,owner){
  if(!reading)return '';
  const {heading,credit,language,direction,passage}=reading;
  return `<details class="world-reading"${owner?' open':''}>
    <summary>Read <bdi>${e(heading)}</bdi></summary>
    <article lang="${e(language)}" dir="${direction}" aria-label="${e(heading)}">
      ${credit?`<p class="world-credit" dir="auto">${e(credit)}</p>`:''}
      <p>${e(passage)}</p>
    </article>
  </details>`;
}
