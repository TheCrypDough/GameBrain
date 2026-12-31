// Shared by the private rehearsal and its offline export. Keep the player
// self-contained. Only the short rendered movie, coordinates and copy enter it.
export function playDetail(root,clip,source,jump){
  const get=key=>root.querySelector('[data-dot-'+key+']');
  const movie=get('movie'),target=get('target'),play=get('start'),pass=get('pass');
  const notice=get('notice'),scrub=get('time');
  const {points,fps,width,height,copy}=clip;
  let decided=false,playing=false,step,run=0;
  const last=points.length-1;
  // Match pictureFrame's one microsecond allowance in this standalone player.
  const timing=()=>Math.max(0,Math.min(last,Math.floor((movie.currentTime+.000001)*fps)));
  function show(i){
    const point=points[i];
    target.hidden=decided||!point||movie.seeking||movie.readyState<2;
    if(!target.hidden){
      target.style.left=point.x/width*100+'%';
      target.style.top=point.y/height*100+'%';
    }
    scrub.value=String(i);
    scrub.setAttribute('aria-valuetext','Frame '+(i+1)+' of '+points.length+(point?' · Detail available':''));
    get('count').textContent=(i+1)+' / '+points.length;
  }
  function tick(){
    show(timing());
    if(playing&&!decided)step=requestAnimationFrame(tick);
  }
  function halt(){
    run++;
    cancelAnimationFrame(step);
    playing=false;
    movie.pause();
    play.textContent=decided?'Play again':'Play';
  }
  function choose(key){
    if(decided)return;
    decided=true;
    halt();
    target.hidden=true;
    pass.hidden=true;
    scrub.disabled=true;
    notice.textContent=copy[key];
    get('result').textContent=key==='found'?'Found':'Passed by';
    if(jump)return jump(key);
    play.focus({preventScroll:true});
  }
  movie.onloadeddata=()=>{play.disabled=false;show(timing())};
  movie.onseeking=()=>{target.hidden=true;};
  movie.onseeked=()=>show(timing());
  movie.onended=()=>choose('missed');
  movie.onpause=()=>{if(!movie.ended&&playing)halt()};
  movie.onerror=()=>{halt();target.hidden=true;play.disabled=true;if(jump)return jump(null);notice.textContent='Open this clip in a browser that can play H.264 video.'};
  target.onclick=()=>{if(!target.hidden&&!movie.seeking&&points[timing()])choose('found')};
  pass.onclick=()=>choose('missed');
  scrub.max=String(last);
  scrub.oninput=()=>{
    if(decided)return;
    halt();
    const frame=Number(scrub.value);
    movie.currentTime=frame/fps;
    show(frame);
  };
  play.onclick=async()=>{
    if(playing){halt();return;}
    if(decided){
      decided=false;
      pass.hidden=false;
      scrub.disabled=false;
      notice.textContent=copy.prompt;
      get('result').textContent='Look closely';
      movie.currentTime=0;
      show(0);
    }
    const id=++run;
    playing=true;
    play.textContent='Pause';
    try{
      await movie.play();
      if(id===run)tick();
    }catch{
      if(id===run){
        halt();
        notice.textContent='Press Play to try this clip again.';
      }
    }
  };
  get('result').textContent='Look closely';
  notice.textContent=copy.prompt;
  play.disabled=true;
  pass.hidden=false;
  target.hidden=true;
  scrub.disabled=false;
  scrub.value='0';
  movie.src=source;
  // Opening the interactive film is a user action. Keep Play available
  // when the host browser requires another gesture after a private check.
  if(jump)play.onclick();
  return ()=>{
    halt();
    for(const k of ['loadeddata','seeking','seeked','pause','ended','error'])movie['on'+k]=null;
    target.onclick=pass.onclick=play.onclick=scrub.oninput=null;
    movie.removeAttribute('src');
    movie.load();
    notice.textContent='';
  };
}

export const playerBody=`<section class="dot-player" aria-label="Playable detail">
  <div class="dot-stage">
    <video data-dot-movie playsinline preload="auto" aria-label="Playable clip"></video>
    <button data-dot-target type="button" hidden aria-label="Inspect moving detail"></button>
  </div>
  <div class="dot-words" aria-live="polite">
    <span data-dot-result></span><p data-dot-notice></p>
  </div>
  <div class="dot-time"><input type="range" min="0" value="0" step="1" data-dot-time aria-label="Choose a moment"><small data-dot-count></small></div>
  <div class="dot-actions">
    <button type="button" data-dot-start>Play</button>
    <button type="button" data-dot-pass>Let it pass</button>
  </div>
  <small>Tap the ring or focus it and press Enter. Pause or scrub to take your time.</small>
</section>`;

export const playerStyle=`
.dot-player{--sea:#90e5ce;--lamp:#ffca83;background:#101818;color:#f2f5ef;max-width:60rem;min-width:0;margin-inline:auto;overflow-wrap:anywhere;text-align:left}
.dot-player [hidden]{display:none!important}
.dot-player button{box-sizing:border-box;font:600 1rem/1.35 system-ui,sans-serif;cursor:pointer;border-radius:.35rem;border:1px solid #75928d;background:#1a2c2b;color:#f8fbf5;min-height:44px;min-width:44px;padding:.55rem 1rem}
.dot-player button:disabled{opacity:.6;cursor:wait}
.dot-player :focus-visible{outline:3px solid #fff;outline-offset:3px}
.dot-player .dot-stage{position:relative;background:#080e0e;width:fit-content;max-width:100%;margin:auto;overflow:hidden}
.dot-player .dot-stage video{display:block;max-width:100%;max-height:56svh;width:auto;height:auto;aspect-ratio:auto;pointer-events:none}
.dot-player .dot-stage [data-dot-target]{display:block;position:absolute;transform:translate(-50%,-50%);padding:0;margin:0;border-radius:50%;border:0;background:transparent;color:var(--lamp);box-shadow:none;touch-action:manipulation;width:46px;height:46px}
.dot-player [data-dot-target]::after{content:"";position:absolute;inset:8px;border-radius:50%;border:3px solid var(--lamp);box-shadow:0 0 0 2px #291404bc,inset 0 0 0 2px #291404bc,0 0 14px #ffbe5977}
.dot-player [data-dot-target]:hover::after,.dot-player [data-dot-target]:focus-visible::after{inset:5px;border-color:white}
.dot-player .dot-words{padding:1.1rem clamp(.65rem,2vw,1.4rem) .5rem}
.dot-player [data-dot-result]{color:var(--sea);font:700 .8rem/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.09em}
.dot-player .dot-words p{color:#f2f5ef;margin:.3rem 0;font:500 clamp(1.05rem,3vw,1.4rem)/1.4 system-ui,sans-serif}
.dot-player .dot-time,.dot-player .dot-actions{display:flex;align-items:center;flex-wrap:wrap;gap:.7rem;padding:0 clamp(.65rem,2vw,1.4rem)}
.dot-player .dot-time input{flex:1 0 5rem;min-width:0;appearance:auto;accent-color:var(--sea);padding:0;height:44px;margin:0}
.dot-player small{color:#bfccca;font:.88rem/1.5 system-ui,sans-serif}
.dot-player>small{display:block;padding:1rem clamp(.65rem,2vw,1.4rem)}
.dot-player [data-dot-start]{background:var(--sea);color:#0c1c18;border-color:transparent;min-width:7rem}
`;

// Never interpolate author text or a media name into executable code.
export function playerProgram(){
  return '('+playDetail.toString().replaceAll('\r\n','\n')+
    ')(document.querySelector(".dot-player"),JSON.parse(document.querySelector("#positions").textContent),document.querySelector("#movie").textContent);';
}
export const offlineStyle=`:root{color-scheme:dark;background:#0a1111;font-family:system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0 auto;max-width:64rem;padding:clamp(.6rem,2.4vw,2rem)}
header{display:flex;align-items:center;justify-content:space-between;gap:.75rem;color:#d8eae1;font-weight:600;padding:.25rem 0 1rem}
header small{color:#a2bdb4;font-size:.85rem}
`+playerStyle;
