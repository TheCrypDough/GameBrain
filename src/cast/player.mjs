import { unpack } from './portable-data.mjs';
import { installCinematics } from './cinematic-player.mjs';
import { performanceView } from './set.mjs';
import { sceneVoice } from './line-player.mjs';
import { acting } from './model.mjs';
import { looks } from './look.mjs';

const $ = id => document.getElementById(id);
const { story, captions, speech } = JSON.parse(new TextDecoder().decode(unpack('performance.json')));
const voice = sceneVoice(speech, $('voice'), $('repeat'));
const opening = $('opening'), talk = $('talk'), words = $('words'), again = $('again');
const watch = $('watch'), begin = $('begin'), greeting = $('greeting'), choice = $('choices');
const last = $('your-line'), canvas = $('portrait'), motion = $('motion'), transcript = $('transcript');
const reading = $('reading'), proceed = $('continue');
const film = Boolean($('file:opening.bin'));
let view;
function fallback() {
  view?.hide();
  view = null;
  canvas.hidden = motion.hidden = true;
  $('fallback').hidden = false;
}
function render(route) {
  const turn = acting[route?.pose ?? story.pose][0];
  const face = looks.expression[route?.expression ?? story.look.expression][0];
  canvas.setAttribute('aria-label',story.actor + ' · ' + face + ' · ' + turn);
  try { view?.show(route); } catch { fallback(); }
}

document.body.dataset.set = story.setting;
document.title = $('title').textContent = story.title;
$('intro').textContent = story.intro;
$('speaker').textContent = story.actor;
greeting.textContent = story.greeting;
try { view=performanceView(canvas,motion,story,voice.level); } catch { fallback(); }
canvas.addEventListener('webglcontextlost',fallback);
if (film) {
  const file = URL.createObjectURL(new Blob([unpack('opening.bin')], { type:'video/mp4' }));
  installCinematics([['opening',{ file,captions }]]);
  watch.hidden=false;
  begin.textContent=captions ? 'Read opening' : 'Skip opening';
  const lines = captions?.timings.map(timing=>timing[2]) ?? [];
  reading.textContent=lines.join('\n');
  transcript.querySelector('p').textContent=[story.intro,...lines].join('\n');
  if(!captions) transcript.querySelector('summary').textContent='Opening description';
  transcript.hidden=false;
}

let playing = false;
function answer(key) {
  const active = Boolean(key);
  const route = active && story.routes[key==='A'?0:1];
  choice.hidden = greeting.hidden = active;
  last.hidden = again.hidden = !active;
  last.textContent = active ? route.line : '';
  for(const id of ['A','B']) $('response-'+id).hidden=id!==key;
  voice.select(key ?? 'greeting');
  render(route);
  (active ? again : $('say-A')).focus({preventScroll:true});
  if (words.getBoundingClientRect().top > innerHeight*.74 || words.getBoundingClientRect().top < 0) {
    words.scrollIntoView({block:'center'});
  }
}
function enter() {
  document.body.dataset.live='';
  opening.hidden=true;
  talk.hidden=false;
  transcript.open=false;
  answer(null);
}
function readFirst() {
  if(!film || !captions) return enter();
  voice.read();
  render();
  reading.hidden=proceed.hidden=false;
  begin.hidden=true;
  reading.focus();
}
function start(focus) {
  voice.select(null);
  delete document.body.dataset.live;
  opening.hidden=false;
  talk.hidden=true;
  transcript.open=false;
  reading.hidden=proceed.hidden=true;
  begin.hidden=false;
  render();
  if(focus) {
    (film?watch:begin).focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
for(const [i,key] of ['A','B'].entries()) {
  const option = $('say-'+key);
  option.querySelector('b').textContent=story.routes[i].line;
  $('response-'+key).textContent=story.routes[i].reply;
  option.addEventListener('click',()=>answer(key));
}
again.addEventListener('click',()=>answer(null));
begin.addEventListener('click',readFirst);
proceed.addEventListener('click',enter);
$('reset').addEventListener('click',()=>start(true));
watch.addEventListener('click',async ()=>{
  if(playing || !film)return;
  playing=true;
  view?.hide();
  let result;
  try {result=await window.GameBrainCinematics.play('opening');}
  finally {
    playing=false;
    if(result==='ended'||result==='skipped') enter();
    else readFirst();
  }
});
start(false);
