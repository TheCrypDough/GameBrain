import {suits} from './recipe.mjs';

// Draw one tile per frame from a single temporary rig. A sheet belongs to
// one moment in the draft and is discarded when the fitting room closes.
export function fittingRoom({$,data,offers,make,stop,now,style,effect,choose}){
  const room=$('room'),list=$('rack'),status=$('room-note');
  const wear=$('all-clothes'),looks=$('all-styles'),select=$('direction');
  const suggested=new Set(offers.filter(o=>o.control==='suit').map(o=>o.value));
  let renderer,scheduled,surface,angle=20,outfit,frame,selected,rows;
  function release(){
    cancelAnimationFrame(scheduled);
    renderer?.close(true);
    renderer=surface=null;
    list.replaceChildren();
    rows=null;
  }
  function update(){
    for(const row of rows)row.button.setAttribute('aria-pressed',row.key===selected);
    $('pick').disabled=!selected||outfit&&selected===data.suit;
    $('pick').textContent=outfit?'Use outfit':'Compare with draft';
    const target=rows.find(row=>row.key===selected);
    $('room-choice').textContent=target?target.name:'Choose a fitting';
  }
  function paint(){
    cancelAnimationFrame(scheduled);
    for(const el of room.querySelectorAll('[data-ac-turn]'))el.setAttribute('aria-pressed',Number(el.dataset.acTurn)===angle);
    for(const {canvas} of rows)canvas.hidden=true;
    let i=0;
    const silhouette=angle===0;
    status.textContent='Preparing preview…';
    function draw(){
      if(!room.open||!renderer)return;
      const {actor,canvas,key}=rows[i++];
      try{
        renderer.build(actor);
        renderer.draw(actor,{time:frame/24,style:outfit?null:effect(key),yaw:angle||24,pitch:5,zoom:1.06,guides:false,ink:silhouette},
          {w:canvas.width,h:canvas.height},true);
        const paper=canvas.getContext('2d');
        paper.clearRect(0,0,canvas.width,canvas.height);
        paper.drawImage(surface,0,0);
        canvas.hidden=false;
        if(i<rows.length)scheduled=requestAnimationFrame(draw);
        else status.textContent='Frame '+(frame+1)+' · '+rows.length+' fittings';
      }catch{
        status.textContent='Some images are unavailable. You can still choose by name.';
      }
    }
    scheduled=requestAnimationFrame(draw);
  }
  function tile([key,name]){
    const actor=outfit?{...data,suit:key}:style(key);
    const button=document.createElement('button');
    button.type='button';button.dataset.acOption=key;
    const scene=document.createElement('span'),canvas=document.createElement('canvas');
    scene.className='ac-sample';scene.dataset.rackLight=actor.light;
    canvas.width=280;canvas.height=342;canvas.hidden=true;canvas.setAttribute('aria-hidden','true');
    scene.append(canvas);
    const tag=outfit&&key===data.suit?'Current':outfit&&suggested.has(key)?'Team idea':'';
    if(tag){
      const badge=document.createElement('small');
      badge.textContent=tag;
      scene.append(badge);
    }
    const caption=document.createElement('span');
    caption.textContent=name;
    button.append(scene,caption);
    button.onclick=()=>{selected=key;update();};
    return {key,name,actor,button,canvas};
  }
  function open(clothes){
    stop();release();
    outfit=clothes;frame=now();angle=20;
    selected=clothes?data.suit:select.value;
    $('room-title').textContent=clothes?'Wardrobe':'Art direction';
    $('room-brief').textContent=clothes?'The same pose, colors and lighting. Only the outfit changes.':
      effect()?'Checked settings and film finish on the same pose. The rig stays stylized.':
        'Checked settings on the same pose. Film finish is off.';
    room.dataset.view='color';
    room.showModal();
    rows=(clothes?Object.entries(suits):[...select.options].map(o=>[o.value,o.textContent])).map(tile);
    list.replaceChildren(...rows.map(row=>row.button));
    room.scrollTop=0;
    list.scrollTop=0;
    update();
    try{
      surface=document.createElement('canvas');
      renderer=make(surface);
      paint();
    }catch{status.textContent='A second preview is unavailable. Choose a fitting by name.';}
  }
  for(const button of room.querySelectorAll('[data-ac-turn]'))button.onclick=()=>{
    const next=Number(button.dataset.acTurn);
    if(angle===next||!renderer)return;
    angle=next;
    room.dataset.view=angle===0?'ink':'color';paint();
  };
  $('pick').onclick=()=>{
    if(!selected||$('pick').disabled)return;
    room.close();
    if(outfit)choose(selected);
    else{
      select.value=selected;
      select.dispatchEvent(new Event('change'));
    }
  };
  $('leave-room').onclick=()=>room.close();
  room.addEventListener('close',()=>{if(!room.open)release();});
  wear.onclick=()=>open(true);
  looks.onclick=()=>open(false);
  return {disable(){wear.disabled=looks.disabled=true;},close(){if(room.open)room.close();release();}};
}
