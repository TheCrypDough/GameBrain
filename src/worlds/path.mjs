import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {escape,front,style} from './sampler.mjs';

const css=style+'\n'+(await readFile(new URL('./path.css',import.meta.url),'utf8')).replaceAll('\r\n','\n');
const hash=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'";

export function pathStory(bytes,words,scene){
  const script=`(${perform.toString()})(${JSON.stringify(scene).replaceAll('<','\\u003c')});`.replaceAll('\r\n','\n');
  const invitation=`<div id="invitation"><div><h2>Two ways forward</h2>
    <p>Watch the film ending or make the choice yourself.</p></div>
    <button id="enter">Play now</button></div>
    <button id="skip" hidden>Skip opening</button>`;
  return {html:`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; form-action 'none'; base-uri 'none'; media-src data:; style-src ${hash(css)}; script-src ${hash(script)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(words.title)}</title><style>${css}</style></head>
<body>${front(bytes,words,invitation)}
<canvas id="still" hidden aria-hidden="true"></canvas>
<main id="part" hidden>
  <p id="notice" hidden>The picture could not play. Continue from the clue.</p>
  <p id="cue" dir="auto"></p><p id="context" dir="auto"></p>
  <section id="choose" hidden tabindex="-1" aria-labelledby="question">
    <h2 id="question">What will you do?</h2>
    <button id="left" dir="auto"></button><button id="right" dir="auto"></button>
  </section>
  <section id="response" tabindex="-1" hidden aria-labelledby="route">
    <h2 id="route" dir="auto"></h2>
    <p id="reply" dir="auto"></p>
    <p id="payoff" tabindex="-1" dir="auto"></p>
    <button id="later">See what happens later</button>
    <button id="again">Choose again</button>
    <button id="play-it">Make your choice</button>
  </section>
  <button id="replay">Replay the scene</button>
</main><script>${script}</script></body></html>`};
}

// Embedded in a downloaded story. Only audience lines are present.
function perform(scene){
  const by=id=>document.getElementById(id);
  const story=by('story'),movie=by('picture'),result=by('part');
  const ways=document.querySelectorAll('[data-way]');
  const decide=by('choose'),outcome=by('response');
  const skip=by('skip'),later=by('later');
  let mode='read',awaiting=false;
  function route(key,film){
    decide.hidden=true;
    outcome.hidden=false;
    by('route').textContent=(film?'Film':'Your choice')+' · '+scene[key];
    by('reply').textContent=scene[key+'Reply'];
    by('payoff').textContent=scene[key+'Later'];
    by('payoff').hidden=!film;
    later.hidden=film;
    by('again').hidden=film;
    by('play-it').hidden=!film;
    outcome.focus({preventScroll:true});
    result.scrollIntoView({block:'nearest'});
  }
  function handoff(reason){
    if(mode==='read'||!awaiting)return;
    awaiting=false;
    movie.pause();
    // Preserve only the picture the visitor reached. Skip must not seek
    // ahead and reveal another frame, or wait for the decoder to catch up.
    const still=by('still');
    if(movie.readyState>=2&&movie.videoWidth&&reason!=='error'){
      try{
        still.width=movie.videoWidth;
        still.height=movie.videoHeight;
        still.getContext('2d').drawImage(movie,0,0);
        still.hidden=false;
      }catch{still.hidden=true}
    }
    story.hidden=true;
    result.hidden=false;
    by('cue').textContent=scene.clue;
    by('context').textContent=reason==='ended'?scene.line:scene.reminder;
    by('notice').hidden=reason!=='error';
    if(mode==='watch')return route(scene.film,true);
    choices();
  }
  function choices(){
    decide.hidden=false;
    outcome.hidden=true;
    decide.focus({preventScroll:true});
    result.scrollIntoView({block:'nearest'});
  }
  function show(next){
    awaiting=false;
    movie.pause();
    mode=next;
    for(const button of ways)button.setAttribute('aria-pressed',String(button.dataset.way===mode));
    result.hidden=true;
    by('still').hidden=true;
    story.hidden=false;
    story.dataset.mode=mode==='read'?'read':'watch';
    skip.hidden=mode!=='play';
    by('invitation').hidden=mode!=='read';
    window.scrollTo(0,0);
    if(mode==='read')return;
    awaiting=true;
    if(movie.error)return handoff('error');
    movie.currentTime=0;
    if(mode==='play')skip.focus({preventScroll:true});
    else movie.focus({preventScroll:true});
    movie.play().catch(error=>{
      if(error.name==='NotSupportedError'&&movie.error)handoff('error');
    });
  }
  for(const button of ways)button.onclick=()=>show(button.dataset.way);
  by('enter').onclick=by('play-it').onclick=()=>show('play');
  by('again').onclick=choices;
  by('replay').onclick=()=>show(mode);
  movie.addEventListener('ended',()=>{if(movie.ended)handoff('ended')});
  movie.addEventListener('error',()=>handoff('error'));
  skip.onclick=()=>handoff('skip');
  for(const key of ['left','right']){
    by(key).textContent=scene[key];
    by(key).onclick=()=>route(key,false);
  }
  later.onclick=()=>{
    by('payoff').hidden=false;
    later.hidden=true;
    by('payoff').focus({preventScroll:true});
    by('payoff').scrollIntoView({block:'nearest'});
  };
}
