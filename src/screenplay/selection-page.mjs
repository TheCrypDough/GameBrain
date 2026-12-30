import {screenplayLimits as limits} from './format.mjs';

export function selectionPage(base,{selection,next,url},e){
  const {title,number,chapters,id}=selection;
  const available=chapters.filter(c=>c.decision).length;
  const first=chapters.findIndex(c=>c.decision);
  const label=v=>e(v.title)+' · v'+v.version;
  return `<div class="ms ms-pick-script" data-edition-script data-save="${url}" data-next="${next}" data-edition="${id}">
    <nav class="ms-heading" aria-label="Screenwriting tools">
      <a href="${base}/reading?edition=${id}">← Edition ${number}</a>
      <a href="${base}/map?edition=${id}&amp;show=check" target="_blank" rel="noopener">Check sources ↗</a>
      <a href="${base}/screenplays">Screenplays</a>
    </nav>
    <p class="ms-kicker">From the book · <bdi>${e(title)}</bdi></p>
    <h1>Choose scenes</h1>
    <p>${available} of ${chapters.length} chapter${chapters.length===1?'':'s'} approved in this edition. Only those exact drafts can become scenes. Nothing is sent to a model.</p>
    ${!available?`<a class="action" href="${base}/map?edition=${id}">Review chapter sources</a>`:`
    <div class="sp-columns">
      <section class="sp-words" aria-label="Book passages">
        <label>Chapter
          <select data-es-chapter>
            ${chapters.map((c,i)=>`<option value="${i}" ${i===first?'selected':''} ${c.decision?'':'disabled'}>${i+1} · ${label(c)}${c.decision?'':' · Needs approval'}</option>`).join('')}
          </select>
        </label>
        ${chapters.map((c,i)=>c.decision?`<template data-es-text="${i}" data-decision="${c.decision}">${e(c.body)}</template>`:'').join('')}
        <div class="ms-line">
          <button type="button" class="quiet" data-es-back>Previous</button>
          <input type="number" min="1" inputmode="numeric" aria-label="Passage number" data-es-number> <span data-es-count></span>
          <button type="button" class="quiet" data-es-next>Next</button>
        </div>
        <details class="sp-search">
          <summary>Find exact words in this chapter</summary>
          <form data-es-find class="ms-line">
            <input type="search" aria-label="Exact words" required maxlength="420" data-es-phrase>
            <button class="quiet">Find next</button>
          </form>
          <small role="status" data-es-match></small>
        </details>
        <label>Use this passage or highlight part of it
          <textarea readonly rows="7" data-es-source dir="auto" spellcheck="false"></textarea>
        </label>
        <div class="ms-line">
          <button type="button" class="action" data-es-add>Add scene</button>
          <span role="status" data-es-size></span>
        </div>
      </section>
      <section class="sp-order" aria-label="Selected scenes">
        <h2 data-es-total>Scenes in book order</h2>
        <div data-es-empty>
          <p>Choose a moment that changes what someone does next. Add up to ${limits.scenes} passages. Reorder them later in the script.</p>
          ${available>1&&available<=limits.scenes?`<button type="button" class="quiet" data-es-openings>Start with ${available} chapter openings</button>
          <p>Preview one scene per approved chapter. Keep or remove each one before saving.</p>`:''}
        </div>
        <ol data-es-list></ol>
        <form data-es-draft autocomplete="off">
          <label>Screenplay title<input data-es-title required type="text" maxlength="${limits.title}" dir="auto" placeholder="Name the screenplay" value="${title.length<=limits.title?e(title):''}"></label>
          <label class="sp-check"><input data-es-headings type="checkbox"> Use chapter titles as working scene headings</label>
          <label class="sp-check"><input data-es-words type="checkbox"> Copy passages as editable action lines</label>
          <p>Each source stays beside a blank scene unless you choose to copy it. Only the script text goes into a screenplay export.</p>
          <button class="action" type="submit" data-es-save disabled>Save screenplay draft</button>
          <p data-es-status role="status"></p>
        </form>
      </section>
    </div>
    <script type="module" src="/screenplay/selection-client.mjs"></script>`}
  </div>`;
}
