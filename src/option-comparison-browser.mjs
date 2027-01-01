const root=document.querySelector('[data-oc]');
const info=JSON.parse(root.dataset.oc),base=root.dataset.path;
const one=(selector,parent=root)=>parent.querySelector(selector);
const all=selector=>[...root.querySelectorAll(selector)];
const cases=all('.oc-card').map((card,i)=>{
  const source=info[i],find=s=>one(s,card);
  return {source,find,canvas:all('canvas')[i],caption:all('[data-oc-shot]')[i],
    opening:find('[data-oc-opening]'),genre:find('[data-oc-genre]'),test:find('[data-oc-test]'),
    plan:structuredClone(source.plan)};
});
const diff=one('[data-oc-diff]'),loader=one('[data-oc-loading]'),bar=one('.oc-transport');
const seek=one('[data-oc-frame]'),play=one('[data-oc-play]'),time=one('[data-oc-time]');
const screen=one('[data-oc-screen]'),instructions=one('[data-oc-instructions]');
const length=Math.max(...info.map(x=>x.clock.frames)),fps=info[0].clock.fps;
let frame=0,timer=null,mode='film',playing=null;

function describe(){
  const [a,b]=cases;
  if(mode==='game'){
    if(a.genre.value!==b.genre.value){
      diff.textContent='Different genres. Choose the same genre on both sides to compare individual settings.';
      return;
    }
    const [x,y]=cases.map(c=>c.source.games[c.genre.value].starts[c.test.value].settings);
    const changed=Object.keys(x).filter(k=>x[k][1]!==y[k][1]);
    diff.textContent=changed.length?changed.map(k=>x[k][0]+' · '+x[k][1]+' → '+y[k][1]).join(' / '):
      'Same playable setup. Change one playtest below to feel the difference.';
    return;
  }
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const differences=[];
  if(!same(a.source.figures,b.source.figures))differences.push('cast or action');
  const stage=({shots,dressing,a:{glance,...actor},...rest})=>({shots,dressing,glance,rest:{...rest,a:actor}});
  const {shots:sa,dressing:da,glance:ga,rest:pa}=stage(a.plan);
  const {shots:sb,dressing:db,glance:gb,rest:pb}=stage(b.plan);
  if(!same(ga,gb)){
    const cues=[ga,gb].flatMap((g,i)=>g?['option '+(i+1)+' at frame '+(g.at+1)]:[]);
    differences.push('A glances in '+cues.join(' and '));
  }
  if(!same(da,db))differences.push('set dressing');
  if(!same(pa,pb))differences.push('stage or look');
  if(!same(sa,sb)){
    const number=Array.from({length:Math.max(sa.length,sb.length)},(_,i)=>i).find(i=>!same(sa[i],sb[i]));
    differences.push('shot '+(number+1)+' at frame '+(sa.slice(0,number).reduce((sum,s)=>sum+s.frames,0)+1));
  }
  diff.textContent=differences.length?'First differences · '+differences.join(' / '):
    'Same starting picture and timing. The ideas need staging. Change one opening shot below to compare.';
}

function pause(){
  if(timer!==null)cancelAnimationFrame(timer);
  timer=null;
  play.textContent=frame===length-1?'Replay':'Play both';
}
function release(){
  pause();
  for(const c of cases){
    c.draw?.close();
    c.draw=null;
  }
  bar.inert=true;
}
function failed(){
  release();
  loader.hidden=false;
  loader.textContent='The two previews need WebGL 2. Open one option at a time in Film stage or switch to Game.';
}
function show(n){
  frame=n;
  if(!cases.every(c=>c.draw))return;
  try{
    for(const {source:{clock},draw,plan,caption} of cases){
      const k=Math.min(frame,clock.frames-1);
      draw(k,plan);
      const shot=clock.shots.find(s=>k<s.end);
      const cue=plan.a.glance;
      caption.textContent=frame>=clock.frames?'Held · '+clock.frames:
        cue&&Math.abs(k-cue.at)<cue.span*.5?'A glances':'Shot '+(shot.index+1);
    }
    seek.value=String(n+1);
    time.textContent=(n+1)+' / '+length;
    seek.setAttribute('aria-valuetext','Frame '+(n+1)+' of '+length);
    return true;
  }catch{failed()}
}
async function load(){
  try{
    const {setup}=await import('./figure/stage-frame.mjs');
    const small=matchMedia('(max-width:640px)').matches;
    for(const c of cases){
      c.canvas.addEventListener('webglcontextlost',failed,{once:true});
      c.draw=setup(c.source,c.canvas,small ? .4 : .65);
    }
    if(show(frame)){
      bar.inert=false;
      loader.hidden=true;
    }
  }catch{failed()}
}
const glances=new Set(cases.flatMap(({plan})=>plan.a.glance?[plan.a.glance.at]:[]));
for(const at of [...glances].sort((a,b)=>a-b)){
  const cue=document.createElement('button');
  cue.type='button';
  cue.dataset.ocGlance=String(at+1);
  cue.textContent='Glance · '+(at+1);
  cue.setAttribute('aria-label','Go to glance at frame '+(at+1));
  cue.onclick=()=>{show(at);pause();};
  bar.append(cue);
}
seek.max=String(length);
seek.oninput=()=>{show(Number(seek.value)-1);pause();};
one('[data-oc-prev]').onclick=()=>{show(Math.max(0,frame-1));pause();};
one('[data-oc-next]').onclick=()=>{show(Math.min(length-1,frame+1));pause();};
play.onclick=()=>{
  if(timer!==null)return pause();
  const start=frame===length-1?0:frame,at=performance.now();
  if(!show(start))return;
  play.textContent='Pause';
  const tick=now=>{
    const next=Math.min(length-1,start+Math.floor(Math.max(0,now-at)*fps/1000));
    if(next!==frame&&!show(next))return;
    if(next===length-1)return pause();
    timer=requestAnimationFrame(tick);
  };
  timer=requestAnimationFrame(tick);
};

function setShot({opening,plan,source,find}){
  const {shot,description,tip}=source.film[opening.value];
  plan.shots[0]=shot;
  find('[data-oc-optics]').textContent=description+' / '+source.labels.join(' / ');
  find('[data-oc-watch]').textContent=tip;
  const query=new URLSearchParams({lines:source.lines,opening:opening.value});
  find('[data-oc-edit-film]').href=base+'/film-stage?'+query;
}
function setGenre({test,genre,source}){
  test.replaceChildren(...Object.entries(source.games[genre.value].choices).map(([value,label])=>new Option(label,value)));
}
function setLevel({test,genre,source,find}){
  const game=source.games[genre.value];
  const {labels}=game.starts[test.value];
  find('[data-oc-settings]').textContent=labels.length?labels.join(' / '):'Starter layout';
  find('[data-oc-question]').textContent=game.question;
  const query=new URLSearchParams({lines:source.lines,genre:genre.value,playTest:test.value});
  find('[data-oc-edit-game]').href=base+'/levels?'+query;
}
function stopGame(){
  playing=null;
  screen.replaceChildren();
  instructions.textContent='Pick a level to play. Switching starts a fresh run.';
  for(const b of all('[data-oc-try]'))b.setAttribute('aria-pressed','false');
}
for(const [index,b] of all('[data-oc-try]').entries())b.onclick=()=>{
  if(playing===index)return stopGame();
  stopGame();
  playing=index;
  const {genre,source,test}=cases[index];
  const query=new URLSearchParams({type:'player',lines:source.lines,genre:genre.value,playTest:test.value});
  const player=document.createElement('iframe');
  player.title='Play option '+(index+1)+' · '+genre.selectedOptions[0].textContent;
  player.setAttribute('sandbox','allow-scripts allow-pointer-lock');
  player.setAttribute('allow',"fullscreen *; microphone 'none'; camera 'none'");
  player.referrerPolicy='no-referrer';
  player.allowFullscreen=true;
  player.src=base+'/canvas/rehearse?'+query;
  b.setAttribute('aria-pressed','true');
  instructions.textContent=source.games[genre.value].tip+' Press Play '+(index+1)+' again to close.';
  screen.append(player);
};
for(const [i,c] of cases.entries()){
  setShot(c);setGenre(c);setLevel(c);
  c.opening.onchange=()=>{setShot(c);show(0);pause();describe();};
  c.test.onchange=()=>{if(i===playing)stopGame();setLevel(c);describe();};
  c.genre.onchange=()=>{setGenre(c);c.test.onchange();};
}
for(const b of all('[data-oc-mode]'))b.onclick=()=>{
  if(b.dataset.ocMode===mode)return;
  pause();stopGame();
  mode=b.dataset.ocMode;
  for(const el of all('[data-oc-mode]'))el.setAttribute('aria-pressed',String(el===b));
  for(const el of all('[data-oc-film]'))el.hidden=mode!=='film';
  for(const el of all('[data-oc-game]'))el.hidden=mode!=='game';
  describe();
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
window.addEventListener('pagehide',event=>{pause();stopGame();if(!event.persisted)release();});
describe();
load();
