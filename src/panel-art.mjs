import { e } from './studio-pages.mjs';
import { panelPlaces, panelSizes } from './panel-pair.mjs';
import { stageOptions } from './animatic.mjs';
import { StudioError } from './studio-fields.mjs';

export async function frameArt({store,libraryFiles,projectId,entry,path,query}) {
  if (!libraryFiles) throw new StudioError('Open a Studio host with the Library configured.',409);
  if (query.size>1 || (query.size && !query.has('image') && !query.has('page'))) {
    throw new StudioError('Select one pinned image or one Library page.');
  }
  const version=query.get('image');
  const camera=path.slice(0,-'/stills'.length);
  const project='/studio/projects/'+projectId;
  const render=(body,active=false)=>`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark"><title>Frame study · GameBrain</title>
<link rel="stylesheet" href="/cast/board.css"></head><body><main>
<header><div><p class="kicker">Storyboard Artist <span>/</span> Frame study</p><h1>${e(entry.title)}</h1></div>
<nav><a href="${camera}">3D rehearsal</a>${active?`<a href="${path}">Change image</a>`:''}</nav></header>
${body}</main>${active?'<script type="module" src="/cast/board.mjs"></script>':''}</body></html>`;
  if (version===null) {
    const number=Number(query.get('page') ?? 1);
    const {rows,hasNext}=store.artDirection.framingImages(projectId,number);
    const link=(n,label)=>`<a href="${path}?page=${n}">${label}</a>`;
    return render(`<section class="picker"><h2>Which image should we frame?</h2>
      <p>Use one pinned PNG, JPEG or WebP up to 4 MiB. Both cameras use the same still. The artist’s plans came from your words. No model receives this picture.</p>
      ${rows.length?`<ul>${rows.map(row=>`<li>
        <a href="${path}?image=${row.id}"><span><strong>${e(row.title)}</strong>
          <small>${e(row.label)} · ${row.preview.slice(6).toUpperCase()} · ${Math.ceil(row.size/1024)} KiB</small></span>
          <span aria-hidden="true">→</span></a></li>`).join('')}</ul>`:
        '<p>There are no eligible stills on this page. Pin an image in the Library to try both cameras.</p>'}
      <nav>${number>1?link(number-1,'Previous'):''}${hasNext?link(number+1,'Next'):''}
        <a href="/studio/library">Library</a><a href="${project}/art-direction">Art direction</a></nav>
    </section>`);
  }
  const current=()=>store.artDirection.pinnedImage(projectId,version);
  const original=current();
  const bytes=await libraryFiles.readImage(original);
  if (current().sha256!==original.sha256) throw new StudioError('Reopen the pinned image before comparing.',409);
  function panel(mode,title) {
    const {size,focus,move}=entry.shots[mode];
    const caption=[panelSizes[size],panelPlaces[focus],stageOptions.move[move]].join(' · ');
    return `<figure data-mode="${mode}" data-size="${size}" data-focus="${focus}" data-move="${move}">
      <div class="row"><h2>${title}</h2><small>${caption}</small></div>
      <canvas role="img" aria-label="${title} framing"></canvas>
      <figcaption><p>${e(entry.cues[mode])}</p><small></small></figcaption>
    </figure>`;
  }
  return render(`<template id="plate" data-type="${original.preview}">${bytes.toString('base64')}</template>
    <noscript>Enable JavaScript to compare your frames.</noscript>
    <p id="loading" role="status">Reading the pinned image…</p>
    <div id="study" hidden>
      <div class="toolbar"><label>Format <select id="format">
        <option value="wide">Wide · 16:9</option><option value="portrait">Phone · 9:16</option>
        <option value="square">Square · 1:1</option><option value="scope">Cinema · 2.39:1</option>
      </select></label>
      <div class="switch" role="group" aria-label="Moment in the move">
        <button type="button" data-mark="start" aria-pressed="true">On cue</button>
        <button type="button" data-mark="end" aria-pressed="false">Two seconds later</button>
      </div>
      <label class="check"><input id="guides" type="checkbox" checked> Guides</label></div>
      <div class="desk">
        <div class="pair">${panel('film','Film')}${panel('play','Play')}</div>
        <section class="point">
          <h2>Where should we look?</h2>
          <p>Tap the subject or use the arrow keys. Both cameras follow the same point.</p>
          <canvas id="source" role="group" tabindex="0" aria-label="Subject position. Move with arrow keys. Hold Shift for larger steps."></canvas>
          <div class="row"><output id="position" aria-live="polite"></output><button type="button" id="reset">Center</button></div>
          <small>${e(original.title)} · ${e(original.label)}</small>
          <a href="${project}/art-direction/${version}">Source and rights</a>
        </section>
      </div>
      <footer><div><p id="test" aria-live="polite"></p>
        <small>These are crops of one still. Compare the edges here. Use the 3D rehearsal to check perspective and movement.</small></div>
        <div class="export">
          <label class="check"><input type="checkbox" id="include"> Include my two cue lines</label>
          <button type="button" id="download">Download both frames · PNG</button>
          <small>Includes both crops and camera settings. Check the source rights before sharing.</small>
          <output id="receipt" role="status"></output>
        </div>
      </footer>
    </div>`,true);
}
