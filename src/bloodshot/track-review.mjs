import {pictureFrame} from './follow-window.mjs';
import {availability} from './detail-window.mjs';

const styles={
  follow:['A','Moves across the picture'],
  turn:['B','Turns or changes size'],
  plane:['C','Flat surface at an angle']
};
export const trackLabels={
  follow:'Follow with Bloodshot',turn:'Follow a turn or zoom',plane:'Follow a flat surface',compare:'Compare three paths'
};
export const trackOptions=Object.entries(trackLabels).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('');
export const movementTips={
  follow:'Choose a small area with clear edges. Bloodshot looks for the same patch on either side of this frame.',
  turn:'Use a textured patch that can turn or change size while it moves.',
  plane:'Pick one flat surface, such as a sign. Include several distinct points near different corners.',
  compare:'Compare three methods on the same frames. This takes longer. You choose which path to keep.'
};

export const comparisonPanel=`<section class="dt-trials" data-mv hidden>
  <h3 tabindex="-1" data-mv-title>Compare paths</h3>
  <p>Follow the ring through a turn. Each bar shows when a match was found. A longer track can still drift.</p>
  <div class="mv-work">
    <div>
      <div class="mv-screen">
        <video data-mv-video muted playsinline preload="auto" aria-label="Compare paths on the same clip"></video>
        <canvas role="img" data-mv-plot></canvas>
      </div>
      <div class="mv-nav">
        <button type="button" class="quiet" data-mv-play disabled>Play</button>
        <input type="range" data-mv-scrub min="0" step="1" aria-label="Path comparison frame">
        <span data-mv-clock></span>
      </div>
      <p data-mv-now></p>
    </div>
    <div>
      <div role="group" aria-label="Pick a path" data-mv-cards></div>
      <p data-mv-count></p>
      <button type="button" class="quiet" data-mv-jump>Next difference</button>
    </div>
  </div>
  <div class="mv-nav">
    <button type="button" class="action" data-mv-use>Use this path</button>
    <button type="button" class="quiet" data-mv-again>Choose another area</button>
  </div>
</section>`;

// Mark the start of each run of disagreement. Gaps count if other
// methods see a point. An empty frame across all three is a shared gap.
export function divergence(paths){
  const {width,height,frames}=paths[0];
  const threshold=Math.max(3,Math.min(width,height)*.01);
  let prior=false;
  const jumps=[];
  for(let i=0;i<frames;i++){
    const points=paths.map(s=>s.points[i]).filter(Boolean);
    const different=points.length>0&&(points.length<paths.length||
      points.some((a,j)=>points.slice(j+1).some(b=>Math.hypot(a.x-b.x,a.y-b.y)>=threshold)));
    if(different&&!prior)jumps.push(i);
    prior=different;
  }
  return jumps;
}

export function comparePaths(root,{paths,movie},accept,cancel){
  const panel=root.querySelector('[data-mv]');
  const get=k=>panel.querySelector('[data-mv-'+k+']');
  const video=get('video'),canvas=get('plot'),play=get('play'),clock=get('clock');
  const scrub=get('scrub'),use=get('use'),jump=get('jump'),status=get('now');
  const {width,height,frames,first,mark,fps}=paths[0];
  const differences=divergence(paths);
  const methods=paths.map(p=>p.method??'follow');
  const bytes=Uint8Array.from(atob(movie),ch=>ch.charCodeAt(0));
  const url=URL.createObjectURL(new Blob([bytes],{type:'video/mp4'}));
  const controller=new AbortController();
  const on=(el,key,fn)=>el.addEventListener(key,fn,{signal:controller.signal});
  let selected=0,index=mark-first,tick;
  const label=i=>styles[methods[i]][0];
  const title=i=>styles[methods[i]][1];
  const cards=paths.map(({points},i)=>{
    const {count,longest}=availability(points);
    const button=document.createElement('button');
    button.type='button';
    const head=document.createElement('strong'),detail=document.createElement('span');
    head.textContent=label(i)+' · '+title(i);
    detail.textContent=count?count+' of '+frames+' frames · '+(longest/fps).toFixed(2)+' s longest stretch':'No matches · place pins by hand';
    const bar=document.createElement('canvas');
    bar.setAttribute('aria-hidden','true');
    bar.width=frames*6;
    bar.height=10;
    button.append(head,bar,detail);
    on(button,'click',()=>pick(i));
    return button;
  });
  get('cards').replaceChildren(...cards);
  const brush=canvas.getContext('2d');
  canvas.width=width;
  canvas.height=height;
  scrub.max=String(frames-1);
  function timeline(button,i){
    const bar=button.querySelector('canvas');
    const pen=bar.getContext('2d');
    pen.fillStyle='#3a494d';
    pen.fillRect(0,0,bar.width,bar.height);
    pen.fillStyle=selected===i?'#ffcc7c':'#85d4bc';
    for(const [j,p] of paths[i].points.entries())if(p)pen.fillRect(j*6,0,6,bar.height);
    pen.fillStyle='#15191b';
    pen.fillRect(index*6-5,0,16,bar.height);
    pen.fillStyle='#fff';
    pen.fillRect(index*6-1,0,8,bar.height);
  }
  function draw(){
    const f='f'+(first+index);
    cards.forEach(timeline);
    scrub.value=String(index);
    scrub.setAttribute('aria-valuetext','Frame '+(first+index));
    clock.textContent=f;
    brush.clearRect(0,0,width,height);
    const p=paths[selected].points[index];
    const match=p?'Match '+Math.round(p.confidence*100)+'%':'Gap';
    status.textContent=label(selected)+' · '+match;
    canvas.setAttribute('aria-label',title(selected)+' at '+f+'. '+match+(p?
      '. Point at '+Math.round(p.x)+' across, '+Math.round(p.y)+' down.':''));
    if(!p||video.seeking||video.readyState<2)return;
    const radius=Math.max(Math.min(width,height)*.026,width/Math.max(1,canvas.clientWidth)*12);
    for(const ink of ['#182126','#ffd083']){
      brush.strokeStyle=ink;
      brush.lineWidth=radius*(ink==='#182126' ? .36 : .18);
      brush.beginPath();
      brush.arc(p.x,p.y,radius,0,Math.PI*2);
      brush.stroke();
    }
  }
  function pick(i){
    selected=i;
    for(const [key,button] of cards.entries())button.setAttribute('aria-pressed',String(i===key));
    use.textContent='Use path '+label(i);
    draw();
  }
  function pause(){
    video.pause();
    cancelAnimationFrame(tick);
    play.textContent='Play';
  }
  function seek(i){
    pause();
    index=i;
    if(video.readyState>=1)video.currentTime=i/fps;
    draw();
  }
  function advance(){
    if(video.paused)return;
    index=Math.min(frames-1,pictureFrame(video.currentTime,fps));
    draw();
    tick=requestAnimationFrame(advance);
  }
  on(video,'loadedmetadata',()=>seek(index));
  on(video,'loadeddata',()=>{play.disabled=false;draw();});
  on(video,'seeked',draw);
  on(video,'ended',()=>seek(frames-1));
  on(video,'pause',()=>{if(video.paused)pause()});
  on(video,'error',()=>{pause();status.textContent='This device could not play the preview.';});
  on(play,'click',()=>{
    if(!video.paused){pause();return;}
    if(index===frames-1)seek(0);
    video.play().catch(()=>{if(!controller.signal.aborted)pause()});
  });
  on(video,'playing',()=>{play.textContent='Pause';cancelAnimationFrame(tick);advance();});
  on(scrub,'input',()=>seek(+scrub.value));
  const n=differences.length;
  get('count').textContent=n?n+(n===1?' stretch differs.':' stretches differ.')+' Look for gaps and drift.':
    'No large differences. Look for drift even where paths agree.';
  jump.hidden=!n;
  on(jump,'click',()=>{if(n)seek(differences.find(i=>i>index)??differences[0]);});
  function close(){
    if(controller.signal.aborted)return;
    controller.abort();
    pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
    get('cards').replaceChildren();
    panel.hidden=true;
  }
  on(use,'click',()=>{close();accept({...paths[selected],movie},methods[selected])});
  on(get('again'),'click',()=>{close();cancel()});
  panel.hidden=false;
  play.disabled=true;
  video.src=url;
  pick(0);
  get('title').focus();
  panel.scrollIntoView({block:'nearest'});
  return {close,pause};
}
