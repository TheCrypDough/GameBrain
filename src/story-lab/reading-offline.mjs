import {unpack} from './portable-data.mjs';
import {playPaths} from './path-player.mjs';
import {stageCamera,stageWalk} from './story-stage.mjs';

const data=JSON.parse(new TextDecoder().decode(unpack('scene.json')));
const {scenes:[opening],passage}=data;
const follow=data.scenes[data.next[opening.film]];
const duration=scene=>scene.handoff+scene.reaction+scene.payoff;
const seconds=Math.ceil((duration(opening)+(follow?duration(follow):0))/24);
const find=s=>document.querySelector(s);
const reader=find('[data-reader]'),screen=find('[data-reading-screen]');
const larger=find('[data-larger]'),resume=find('[data-resume]');
const theme=find('[data-dark]'),words=find('[data-words]');
const title=find('#reading-title');
document.title=title.textContent=opening.title;
words.textContent=passage;
find('[data-duration]').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+' · Original ending';
function night(active){
  document.body.classList.toggle('reading-dark',active);
  theme.setAttribute('aria-pressed',String(active));
}
night(matchMedia('(prefers-color-scheme: dark)').matches);
theme.onclick=()=>night(!document.body.classList.contains('reading-dark'));
larger.onclick=()=>{
  reader.classList.toggle('larger');
  larger.setAttribute('aria-pressed',String(reader.classList.contains('larger')));
};

// Make a still from the opening set without shipping a separate image or
// starting playback. Reading remains available without a 3D context.
function cover(){
  if(!opening.set)return;
  const still=find('[data-still]'),source=document.createElement('canvas');
  let camera;
  try{
    camera=stageCamera(source,opening.set,still.width);
    camera.draw({scene:opening,frame:opening.handoff-1,branch:null});
    still.getContext('2d').drawImage(source,0,0,still.width,still.height);
    still.hidden=false;
  }catch{
    still.hidden=true;
  }finally{camera?.dispose()}
}

const actions=find('.reading-actions');
function readingTop(){
  const top=words.getBoundingClientRect().top;
  return getComputedStyle(actions).position==='sticky'?top-actions.getBoundingClientRect().height:top;
}
let player,position=0,screenPosition=0,anchor;
function show(mode){
  position=scrollY;
  // Remember the visible line, including the extra room taken up by
  // the Return button on a phone. Keep the text selectable.
  const line=readingTop();
  anchor=position&&line<0?line:null;
  reader.hidden=true;
  screen.hidden=false;
  player??=playPaths(find('[data-story-run]'),data,stageWalk);
  if(mode)player.start(mode);
  find('[data-path-title]').focus({preventScroll:true});
  scrollTo(0,mode?0:screenPosition);
}
for(const button of reader.querySelectorAll('[data-open]'))button.onclick=()=>show(button.dataset.open);
find('[data-read-again]').onclick=()=>{
  screenPosition=scrollY;
  player.pause();
  screen.hidden=true;
  reader.hidden=false;
  resume.hidden=false;
  title.focus({preventScroll:true});
  if(anchor===null)scrollTo(0,position);
  else scrollBy(0,readingTop()-anchor);
};
resume.onclick=()=>show();
cover();
