import { createHash } from 'node:crypto';
import { fps, secondBell } from './gust-motion.mjs';
import { comparisonView } from './input-view.mjs';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stageThreeFiles } from '../environment-three.mjs';
import { portableWorld } from '../portable-world.mjs';

const files=['model.mjs','look.mjs','set.mjs','gust-stage.mjs','gust-clock.mjs','gust-motion.mjs','gust-sound.mjs','oilskin.mjs','blocking.mjs'];
const html=await readFile(new URL('./gust.html',import.meta.url),'utf8');

// Identify this exercise independently of any project or Director board.
// Normalize line endings so the same checkout travels between hosts.
const digest=createHash('sha256');
for (const name of ['gust.html','gust.css','gust-player.mjs',...files]) {
  digest.update(name+'\0').update((await readFile(new URL(name,import.meta.url),'utf8')).replaceAll('\r\n','\n'));
}
export const bellScene=Object.freeze({id:'second-bell',placement:'deck',fps,filmCue:secondBell,revision:digest.digest('hex')});

// The offline scene has no route, titles from the project, job data or
// listening notes. A and B contain only verified private WAVs.
function hearing({a,b,placement}) {
  if(placement==='score') return `<div id="comparison" data-placement="score">
    <div role="group" aria-label="Score" class="fit">
      <strong>Score</strong>
      <button type="button" id="side-a" aria-pressed="true">A</button>
      <button type="button" id="side-b" aria-pressed="false">B</button>
      <button type="button" id="no-score" aria-pressed="false">Off</button>
      <button type="button" id="replay-score" aria-label="Replay last turn" hidden>Replay</button>
    </div>
    <p class="coach" id="compare-tip" aria-live="polite"></p>
    <template id="wave-a">${a}</template>
    <template id="wave-b">${b}</template>
  </div>`;
  return `<div id="comparison" data-placement="${placement}">
    <div role="group" aria-label="Choose a sound" class="fit">
      <strong>Sound</strong>
      <button type="button" id="side-a" aria-pressed="true">A</button>
      <button type="button" id="side-b" aria-pressed="false">B</button>
    </div>
    <div role="group" aria-label="Place the sound" class="fit">
      <strong>Play on</strong>
      <button type="button" id="signals" aria-pressed="${placement==='signals'}">Both signals</button>
      <button type="button" id="on-turn" aria-pressed="${placement==='turn'}">Turn</button>
    </div>
    <p class="coach" id="compare-tip" aria-live="polite"></p>
    <!-- mark-sound -->
    <template id="wave-a">${a}</template>
    <template id="wave-b">${b}</template>
  </div>`;
}

function sceneTemplate(pair) {
  if (!pair) return html;
  const page=html.replace('<!-- cue-selector -->',()=>hearing(pair));
  if(pair.placement!=='score') return page;
  return page.replace('Studio exercise</p>', 'Score rehearsal</p>')
    .replace('<title>The Second Bell','<title>Score rehearsal · The Second Bell')
    .replace('Animator’s test','Try a late turn')
    .replace('Play twice. Turn right away, then wait past the second bell. Does Mina wait for you?',
      'Let the bells finish. Turn to start the music. Does the score change what her turn means?');
}

export function listeningScene({back,action,stamp},pair,{marker,checks,note}) {
  return sceneTemplate(pair).replace('./player.css','/cast/gust.css').replace('./scene.mjs','/cast/gust-player.mjs')
    .replace('<!-- studio-navigation -->','<a href="'+back+'">Compare</a>')
    .replace('</head>', '<link rel="stylesheet" href="/cast/gust-return.css"></head>')
    .replace('<!-- mark-sound -->',()=>marker)
    .replace('<!-- team-check -->',()=>checks)
    .replace('<!-- studio-note -->',()=>note+`<div class="studio">
      <form method="post" action="${action}">
        <input type="hidden" name="stamp" value="${stamp}">
        <button>Download scene with A and B</button>
        <small>Anyone with this HTML file can hear both sounds. No brief or recorded turns are included.</small>
      </form>
      <a href="${back}">Back to both takes</a>
    </div>`);
}

// Only the private Studio wrapper knows where to return. The shot contains
// no creator text, project identifiers, imported content or remote assets.
export function bellPage(back, note='',comparison) {
  const stage = comparison ? comparisonView(html,comparison,true) : html;
  const download = comparison ? '' : `<form method="post" action="/studio/second-bell"><button>Download offline exercise</button>
      <small>Fresh copy · One HTML file · No project data or takes</small></form>`;
  return stage.replace('./player.css','/cast/gust.css').replace('./scene.mjs','/cast/gust-player.mjs')
    .replace('<!-- studio-navigation -->','<a href="'+back+'">'+(back==='/studio'?'Studio':'Crew handoff')+'</a>')
    .replace('</head>',note ? '<link rel="stylesheet" href="/cast/gust-return.css"></head>' : '</head>')
    .replace('<!-- studio-note -->',()=>note+`<div class="studio">
      ${download}
      <a href="${back}">Back to ${back==='/studio'?'Studio':'this crew'}</a></div>`);
}

function withCameras(controls,pair) {
  const both=pair?.placement==='score';
  return html.replace('<!-- panel-cameras -->',()=>controls)
    .replace('<!-- cue-selector -->',()=>both?hearing(pair):'<!-- cue-selector -->')
    .replace('<title>The Second Bell', both?'<title>Camera and score · The Second Bell':'<title>Camera rehearsal · The Second Bell')
    .replace('Studio exercise</p>', both?'Camera and score</p>':'Camera rehearsal</p>')
    .replace('Animator’s test','Read the movement')
    .replace('Play twice. Turn right away, then wait past the second bell. Does Mina wait for you?',
      'Freeze the turn. Which framing lets you see her eyes first? Switch cameras and check what disappears from the edges.');
}

export function framingScene(back,controls,context,pair) {
  return withCameras(controls,pair).replace('./player.css','/cast/gust.css').replace('./scene.mjs','/cast/gust-player.mjs')
    .replace('<!-- studio-navigation -->',()=>'<a href="'+back+'">Artist</a>')
    .replace('<!-- team-check -->',()=>context);
}

export async function bellFile(pair,controls,comparison) {
  const scratch=await mkdtemp(join(tmpdir(),'gamebrain-second-bell-'));
  try {
    const modules=[];
    const stage=[['gust.html','index.html'],['gust.css','player.css'],['gust-player.mjs','scene.mjs'],
      ...files.map(name=>[name,name])];
    if (comparison) stage.push(['input-look.mjs','input-look.mjs']);
    await stageThreeFiles(scratch,stage.map(([name,target])=>[new URL(name,import.meta.url),target]),modules);
    if (comparison) {
      if (pair || controls) throw new Error('Open the cue comparison in its own exercise.');
      await writeFile(join(scratch,'index.html'),comparisonView(html,comparison));
      await appendFile(join(scratch,'scene.mjs'),"\nimport './input-look.mjs';\n");
      await appendFile(join(scratch,'player.css'),await readFile(new URL('./input-look.css',import.meta.url),'utf8'));
    }
    if (pair || controls) await writeFile(join(scratch,'index.html'),controls ? withCameras(controls,pair) : sceneTemplate(pair));
    const output=await portableWorld({directory:scratch,scratch,modules,files:[]});
    return await readFile(join(output,'index.html'));
  } finally {
    await rm(scratch,{recursive:true,force:true});
  }
}
