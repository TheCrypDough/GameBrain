import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {webVtt,subRip,timestamp} from '../workspace/caption-text.mjs';

const asset=file=>readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n');
const css=asset('read-along.css'),script=asset('read-along.js');
const hash=text=>createHash('sha256').update(text).digest('base64');
const policy=`default-src 'none'; style-src 'sha256-${hash(css)}'; script-src 'sha256-${hash(script)}'; media-src data:; base-uri 'none'; form-action 'none'`;
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const file=(type,text)=>`data:${type};charset=utf-8;base64,${Buffer.from(text).toString('base64')}`;
const icon=path=>`<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;

// Accept only selected words, time boundaries and the joined track.
// Never embed a project record, the cast or an authoring link.
export function readAlong(title,lines,{cues,mp3}){
  const track={cues:cues.map((cue,i)=>({...cue,text:lines[i].replace(/[\r\n]+(?:[ \t]*[\r\n]+)*/gu,' ')}))};
  const time=ms=>timestamp(ms).slice(3,8);
  const name=escape(title||'Private reading');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name}</title>
<style>${css}</style>
</head>
<body>
<main>
  <header><span class="edition">${icon('M1 10h2v4H1zM5 6h2v12H5zM9 1h2v22H9zM13 5h2v14h-2zM17 8h2v8h-2zM21 10h2v4h-2z')}Read along</span>
    <button type="button" id="night" hidden>Dark page</button></header>
  <h1 dir="auto">${name}</h1>
  <section id="deck" aria-label="Playback">
    <audio preload="metadata" aria-label="Reading" controls src="data:audio/mpeg;base64,${mp3.toString('base64')}"></audio>
    <div id="transport" hidden>
      <button id="prev" aria-label="Previous line" title="Previous line">${icon('M5 5h2v14H5zM19 5v14L8 12z')}</button>
      <button id="play" aria-label="Play"><span>${icon('M6 3v18l15-9z')}</span><span hidden>${icon('M5 3h5v18H5zM14 3h5v18h-5z')}</span></button>
      <button id="next" aria-label="Next line" title="Next line">${icon('M17 5h2v14h-2zM5 5l11 7-11 7z')}</button>
      <div class="position">
        <input type="range" min="0" max="${cues.at(-1).end}" step="1" value="0" aria-label="Position" id="scrub">
        <div><span id="elapsed">00:00</span><span id="where"></span><span>${time(cues.at(-1).end)}</span></div>
      </div>
      <select id="speed" aria-label="Playback speed"><option value=".75">0.75×</option><option value="1" selected>1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>
    </div>
    <p id="message" role="status"></p>
  </section>
  <p class="tip" hidden>Choose a line to hear it.</p>
  <ol aria-label="Spoken lines">
    ${cues.map(({start},i)=>`<li><button data-time="${start}" disabled><span>${time(start)}</span><bdi dir="auto">${escape(lines[i])}</bdi></button></li>`).join('\n    ')}
  </ol>
  <footer><span>Save a copy</span>
    <a id="mp3" download="Reading.mp3" hidden>MP3</a>
    <a href="${file('text/vtt',webVtt(track))}" download="Reading.vtt">WebVTT</a>
    <a href="${file('text/plain',subRip(track))}" download="Reading.srt">SRT</a>
    <a href="${file('text/plain',lines.join('\n\n')+'\n')}" download="Reading.txt">Text</a>
  </footer>
</main>
<script>${script}</script>
</body></html>`;
}
