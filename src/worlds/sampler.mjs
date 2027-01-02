import {readFile} from 'node:fs/promises';
import {required,StudioError} from '../studio-fields.mjs';

export const style=(await readFile(new URL('./preview.css',import.meta.url),'utf8')).replaceAll('\r\n','\n');
const client=(await readFile(new URL('./preview.js',import.meta.url),'utf8')).replaceAll('\r\n','\n');
export const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function storyWords(input,{privateDraft=false}={}){
  function words(key,label,max,optional=false){
    const raw=input[key];
    if(optional&&typeof raw==='string'&&!raw.trim())return '';
    const value=required(typeof raw==='string'?raw.replaceAll('\r\n','\n'):null,label,max);
    if(!value.isWellFormed()||/[\x00-\x08\x0b-\x1f\x7f]/u.test(value))
      throw new StudioError('Use plain text for '+label+'.');
    return value;
  }
  if(!privateDraft&&input.consent!=='include')throw new StudioError('Check the text and clip before making a portable copy.');
  return {
    title:words('title','Story title',120),
    credit:words('credit','Credit',120,true),
    passage:words('passage','Opening',4000),
    ending:words('ending','Closing lines',600,true)
  };
}

export function front(bytes,words,invitation){
  const {title,credit,passage}=words;
  return `<nav id="ways" aria-label="Explore this story">
    <button data-way="read" aria-pressed="true">Read</button>
    <button data-way="watch" aria-pressed="false">Watch</button>
    <button data-way="play" aria-pressed="false">Play</button>
  </nav>
  <main id="story" data-mode="read">
    <article>
      <h1 dir="auto">${escape(title)}</h1>
      ${credit?`<p class="byline" dir="auto">${escape(credit)}</p>`:''}
      <p class="prose" dir="auto">${escape(passage)}</p>
    </article>
    <section aria-label="Screening">
      <video id="picture" playsinline preload="auto" controls aria-label="Watch the scene" src="data:video/mp4;base64,${bytes.toString('base64')}"></video>
      ${invitation}
    </section>
  </main>`;
}

// One movie backs both the screening and the playable opening. Put only
// escaped text into markup. The game's two inline scripts remain fixed.
export function samplerShell(keeper,bytes,words){
  const {title,ending}=words;
  const invitation=`<div id="invitation"><div><h2>Signal Keeper</h2>
        <p>Bring the last three trains home.${ending?' Finish the shift to read the ending.':''}</p></div>
        <button id="enter">Play now</button></div>`;
  const opening=front(bytes,words,invitation)+'<main id="game" hidden>';
  const finish=ending?`<aside id="epilogue" aria-live="polite" hidden>
    <h2>At dawn</h2><p class="prose" dir="auto">${escape(ending)}</p></aside>`:'';
  return keeper.replace('<title>Signal Keeper</title>',()=>`<title>${escape(title)}</title>`)
    .replace('</head>',()=>`<style>${style}</style></head>`)
    .replace('<main>',()=>opening)
    .replace('</main>\n<script>',()=>finish+'</main>\n<script>')
    .replace('</body>',()=>`<script>${client}</script></body>`);
}
