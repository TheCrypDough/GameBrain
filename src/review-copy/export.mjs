import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {webVtt} from '../captions.mjs';
import {streamLibraryZip} from '../library-zip.mjs';

const style=readFileSync(new URL('./offline.css',import.meta.url),'utf8').replaceAll('\r\n','\n');
const client=readFileSync(new URL('./watch.js',import.meta.url),'utf8').replaceAll('\r\n','\n');
const digest=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";

export function viewerShell({edition,title,prompt,player,action,setup,script}){
  const config=JSON.stringify(setup).replaceAll('<','\\u003c');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src 'self' file:; base-uri 'none'; form-action 'none'; style-src ${digest(style)}; script-src ${digest(script)}">
<title>${title} · GameBrain</title><style>${style}</style></head>
<body><header><strong>GameBrain</strong><span>${title}</span></header>
<main><figure>${player}<figcaption><span id="edition">Copy ${edition}</span></figcaption></figure>
<aside><h1>${prompt}</h1>
${action}
<noscript>Use a browser with JavaScript to prepare a response.</noscript>
<div id="reply" hidden><label for="observation">What did you think happened?</label>
<textarea id="observation" dir="auto" maxlength="320" rows="4" placeholder="Describe what you noticed in your own words."></textarea>
<button type="button" id="prepare" disabled>Prepare feedback</button></div>
<div id="return" hidden><h2>Ready to return</h2>
<p>Send this small JSON file back to the creator yourself. It includes your note, the mark, playback settings and a code for this copy.</p>
<a download="feedback-${edition}.json" id="download">Save feedback file</a>
<details><summary>Or copy the reply as text</summary>
<textarea aria-label="Feedback text" readonly id="copy" rows="5"></textarea>
<button id="select" type="button">Select text</button></details><p role="status" id="saved"></p></div>
<small>Offline copy · Nothing is sent or saved automatically. Save your response before closing this page.</small></aside></main>
<script type="application/json" id="setup">${config}</script><script>${script}</script></body></html>`;
}

export async function downloadFilm(response,reviewMedia,film,source,recheck){
  const {media,durationMs:end,captions}=film;
  const edition=source.slice(0,12),name='picture-'+edition+(media.type==='video/mp4'?'.mp4':'.webm');
  const page=viewerShell({
    edition,title:'Private screening',prompt:'Which moment stood out?',
    player:`<video id="picture" src="${name}" aria-label="Private screening" preload="metadata" controls playsinline></video>`,
    action:`<div class="row"><button id="mark" type="button" class="key" disabled>Mark this moment</button>
      <button id="back" type="button" hidden>Go to mark</button>
      <button id="cc" type="button" hidden aria-pressed="true">Captions on</button></div>
      <p role="status" id="status">Opening the movie…</p>`,
    setup:{source,end,burned:!!captions?.burned,language:captions?.language,cues:captions?.burned?[]:captions?.cues??[]},script:client
  });
  return streamLibraryZip(response,reviewMedia,{filename:'screening-'+edition+'.zip',
    documents:{'Watch.html':page,...(captions&&{['captions-'+edition+'.vtt']:webVtt(captions)})},
    files:[{path:name,version:media}],timestamp:new Date(),recheck});
}
