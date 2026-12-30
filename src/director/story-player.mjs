import {player} from '../story-lab/player.mjs';
import {signalRoom} from '../story-lab/room.mjs';
import {begin,skip,tick} from '../story-lab/rehearsal.mjs';

const root=document.querySelector('[data-joined]');
function openCut(){
  const cut=document.getElementById('movie');
  if(cut&&location.hash==='#movie')cut.open=true;
}
openCut();
window.addEventListener('hashchange',openCut);
const {scene,shots,marker}=JSON.parse(root.dataset.joined);
const el=key=>root.querySelector('[data-link-'+key+']');
const film=root.querySelector('[data-film]'),stage=root.querySelector('[data-linked-stage]');
const play=el('play'),scrub=el('scrub'),status=el('state');
const makeSet=scene.set?(await import('../rooms/story-stage.mjs')).stageWalk:null;
const studio=player(stage,makeSet,{signalRoom});
let frame=marker,running=false,start=0,animation=0,skipped=false;
function show(n){
  frame=Math.max(0,Math.min(marker,n));
  const index=shots.findLastIndex(s=>s.start<=frame),shot=shots[index];
  scrub.value=String(frame);
  scrub.setAttribute('aria-valuetext','Frame '+frame+', shot '+(index+1)+', offset '+(frame-shot.start));
  el('frame').textContent='Frame '+frame;
  el('shot').textContent='Shot '+(index+1)+' · +'+(frame-shot.start);
  el('title').textContent=shot.title;
  el('picture').textContent=shot.picture;
  el('sound').textContent=shot.sound?'Sound · '+shot.sound:'';
}
function pause(){
  cancelAnimationFrame(animation);running=false;
  play.textContent=frame===marker?'Play to choice':'Continue to choice';
}
function control(skipOpening){
  pause();
  skipped=skipOpening;
  film.hidden=true;stage.hidden=false;
  // The position in the source film is independent of Story lab's clock.
  // Both paths arrive at exactly the same unspent decision.
  const original=begin(scene,'play');
  studio.setup(scene,skipped?skip(scene,original):tick(scene,original,scene.handoff));
  status.textContent=(skipped?'Opening skipped.':'Cut after frame '+marker+'.')+' The player has control.';
  const first=stage.querySelector('[data-choice]');
  first.focus({preventScroll:true});first.scrollIntoView({block:'nearest'});
}
function advance(now){
  if(!running)return;
  const next=Math.floor(Math.max(0,now-start)*24/1000);
  if(next>marker){show(marker);control(false);return;}
  if(next!==frame)show(next);
  animation=requestAnimationFrame(advance);
}
function back(){
  pause();studio.leave();
  film.hidden=false;stage.hidden=true;
  show(marker);play.textContent='Play to choice';status.textContent='Back at the marked frame.';
  play.focus({preventScroll:true});film.scrollIntoView({block:'nearest'});
}
play.onclick=()=>{
  if(running){pause();return;}
  if(frame===marker)show(0);
  status.textContent='';
  start=performance.now()-frame*1000/24;
  play.textContent='Pause';running=true;
  animation=requestAnimationFrame(advance);
};
scrub.oninput=()=>{show(Number(scrub.value));pause();status.textContent='';};
el('skip').onclick=()=>control(true);
el('mark').onclick=back;
el('return').onclick=back;
el('retry').onclick=()=>control(skipped);
for(const button of stage.querySelectorAll('[data-choice]'))button.addEventListener('click',()=>{
  status.textContent='Chose '+button.textContent+'. Follow the reaction and the later consequence.';
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('pagehide',()=>{pause();if(!stage.hidden)studio.stop();});
show(marker);
play.disabled=el('mark').disabled=el('skip').disabled=false;
