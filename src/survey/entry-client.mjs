const identical=(a,b)=>a&&b&&['east','north','height','heading','pitch','fov'].every(k=>Math.abs(a[k]-b[k])<1e-7);

export function photoStart($,data,{active,pose,visit,refresh,stops,changeMark,handoff,imageUrl,clearOverlay}){
  if(!data)return null;
  const {choices,issue,selected}=data;
  const panel=$('origin'),select=$('origin-photo'),wipe=$('origin-pct');
  const original=$('origin-eye'),feet=$('origin-feet'),compare=$('origin-compare');
  const warn=$('origin-warning'),info=$('origin-info');
  for(const c of choices)select.add(new Option(c.label,c.key));
  if(selected)select.value=selected;
  const current=()=>choices[select.selectedIndex];
  const lens=$('origin-lens');
  const landing=(c,keep=lens.checked)=>c?.feet&&c.eye&&keep?
    {...c.feet,fov:c.eye.fov,pitch:c.eye.pitch}:c?.feet;
  let pending,reference,problem='',changed=false;
  function reset(){
    if(pending){
      pending.onload=pending.onerror=null;
      pending.removeAttribute('src');
    }
    if(reference){
      const layer=$('photo');
      layer.hidden=true;
      layer.getContext('2d').clearRect(0,0,layer.width,layer.height);
    }
    pending=reference=null;problem='';
  }
  let rendered;
  function sync(){
    const allowed=active();
    panel.hidden=!allowed;
    if(!allowed){reset();rendered=null;return;}
    const c=current();
    $('origin-choices').hidden=!c;
    const ok=c?.eye&&identical(c.eye,pose());
    if(!ok)reset();
    const count=stops().length;
    const target=landing(c);
    const signature=[c?.key,ok,count,!!pending,!!reference,changed,problem,lens.checked,!!identical(target,pose())].join(':');
    if(rendered===signature)return;
    rendered=signature;
    warn.textContent=!changed&&issue?issue:c?.issue||problem;
    if(!c){info.textContent='';return;}
    original.disabled=!c.eye;
    feet.disabled=!c.feet;
    $('origin-framing').hidden=!c.eye;
    compare.disabled=!ok;
    compare.setAttribute('aria-pressed',String(!!reference));
    $('origin-wipe').hidden=!reference;
    const film=$('origin-film'),canMove=ok&&!identical(c.eye,target);
    film.hidden=!ok||!count&&!canMove;
    $('origin-replace').hidden=!count;
    $('origin-move').hidden=!canMove;
    if(film.hidden)film.open=false;
    if(marks.length!==count){
      marks.replaceChildren();
      for(let i=0;i<count;i++)marks.add(new Option('Mark '+(i+1),String(i)));
      marks.onchange();
    }
    const eye=c.eye&&c.eye.height.toFixed(2);
    info.textContent=!c.feet?'':(c.metric?'':'Preview scale · ')+(pending?'Loading photo…':
      reference?'Original levelled to the camera. Edges outside the photo show the scene. Move to hide it.':
      ok?'Camera at '+eye+' m · Level horizon. '+(count===8?'All 8 marks are in use. Replace one below.':'Use + Camera mark to keep the height and lens.'):
      identical(target,pose())?('Player at 1.63 m · '+(lens.checked&&c.eye?
        'Photo tilt and '+Math.round(target.fov)+'° lens. Reset walk uses 72°.':'Looking straight ahead. Set start here to keep this view.')):
      'Try this position without changing the saved plan. The player stands at 1.63 m.');
  }
  function move(standing){
    if(!active())return;
    const mark=standing?landing(current()):current()?.eye;
    if(!mark)return;
    reset();changed=true;visit({...mark});sync();refresh();
  }

  lens.onchange=()=>{
    const c=current();
    if(c?.eye&&!identical(c.eye,pose())&&identical(landing(c,!lens.checked),pose()))move(true);
    else sync();
  };
  const marks=$('origin-mark'),swap=$('origin-swap');
  marks.onchange=()=>{swap.textContent='Replace mark '+(marks.selectedIndex+1);};
  $('origin-landing').onclick=()=>{
    const c=current();
    const target=landing(c);
    if(!active()||!identical(c?.eye,pose())||identical(c.eye,target))return;
    handoff(c.eye,target);
  };
  swap.onclick=()=>{
    const i=marks.selectedIndex;
    if(!active()||!identical(current()?.eye,pose())||!stops()[i])return;
    changeMark(i);
  };
  select.onchange=()=>{changed=true;reset();sync();refresh();};
  original.onclick=()=>move(false);
  feet.onclick=()=>move(true);
  compare.onclick=()=>{
    if(reference||pending){reset();sync();refresh();return;}
    const choice=current();
    if(!active()||!identical(choice?.eye,pose()))return;
    clearOverlay();
    const picture=new Image();
    pending=picture;problem='';
    picture.onload=()=>{
      if(pending!==picture)return;
      pending=null;
      reference=picture;
      sync();refresh();
    };
    picture.onerror=()=>{
      if(pending!==picture)return;
      pending=null;problem='This image could not be opened. Check the original photo in the Library.';
      sync();refresh();
    };
    picture.src=imageUrl(choice.key);sync();
  };
  wipe.oninput=refresh;
  panel.ontoggle=()=>{if(!panel.open){reset();sync();refresh();}};
  function draw(width,height){
    if(!panel.open||!active())return false;
    if((pending||reference)&&!identical(current()?.eye,pose()))reset();
    sync();
    if(!reference)return false;
    const entry=current(),canvas=$('photo'),cut=width*Number(wipe.value)/100;
    canvas.hidden=false;
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
    const c=canvas.getContext('2d');
    c.clearRect(0,0,width,height);
    c.save();
    c.globalAlpha=1;
    c.beginPath();c.rect(0,0,cut,height);c.clip();
    c.translate(width/2,height/2);c.rotate(entry.turn);
    const h=width/entry.aspect;
    c.drawImage(reference,-width/2,-h/2,width,h);
    c.restore();
    if(cut&&cut<width){c.save();c.globalAlpha=1;c.fillStyle='#ffcf7b';c.fillRect(cut-1,0,2,height);c.restore();}
    return true;
  }
  function start(){
    if(selected||issue)panel.open=true;
    if(selected&&current()?.eye&&active())move(false);
    else sync();
  }
  return {start,sync,reset,draw};
}
