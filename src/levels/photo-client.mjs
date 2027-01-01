import {freezeFrame,pinPicture} from '../floor/capture-client.mjs';
import {photoWindow,applyPhotoColor} from './photo.mjs';

function pictureFor(root,genre){
  const source=genre==='shooter'?'[data-rg-view]':genre==='quest'?'[data-q-journey]:not([hidden]),[data-q-map-view]:not([hidden])':
    genre==='voxel'?'[data-vx-picture]:not([hidden]),[data-vx-map]':'[data-ac-canvas]';
  return [...root.querySelectorAll(source)].find(el=>!el.hidden&&el.clientWidth>0&&el.clientHeight>0);
}

function colors(root,canvas,picture){
  const filter=root.querySelector('#lv-tones');
  if(!filter||!root.querySelector('[data-lv-tones]:checked')||canvas.matches('[data-vx-map]'))return;
  const mix=filter.querySelector('feComposite');
  const rows=['R','G','B'].map(key=>filter.querySelector('feFunc'+key).getAttribute('tableValues').split(' ').map(Number));
  const ctx=picture.getContext('2d'),data=ctx.getImageData(0,0,picture.width,picture.height);
  applyPhotoColor(data.data,rows,...['k2','k3','k4'].map(k=>Number(mix.getAttribute(k))));
  ctx.putImageData(data,0,0);
}

// Render the current 3D camera once at photo resolution. Use the same
// actor transforms without ticking the simulation or changing its viewport.
function highResolution(renderer,present){
  const canvas=renderer.domElement,{width,height}=canvas;
  const k=Math.min(2048/width,2048/height,1024/Math.sqrt(width*height));
  try{
    renderer.setSize(Math.floor(width*k),Math.floor(height*k),false);
    present();
    return freezeFrame(canvas);
  }finally{
    renderer.setSize(width,height,false);
    present();
  }
}

export function photoDesk(root,genre,pause,fail,photograph){
  const dialog=root.nextElementSibling;
  if(!dialog?.hasAttribute('data-game-photo'))return;
  const el=key=>dialog.querySelector('[data-photo-'+key+']');
  const face=el('picture'),shape=el('shape'),zoom=el('zoom'),pin=el('save'),status=el('status');
  const brush=face.getContext('2d',{willReadFrequently:true}),base=root.dataset.project;
  const button=document.createElement('button');
  button.type='button';button.textContent='Take photo';
  button.dataset.photoOpen='';
  button.setAttribute('aria-haspopup','dialog');
  const position=genre==='life'?'.lf-view':genre==='quest'?'.qr-views':genre==='voxel'?'.vx-readout':'[data-lv-pause]';
  const anchor=root.querySelector(position);
  if(anchor?.matches('button'))anchor.after(button);
  else anchor?.append(button);

  let still,crop,drag,busy=false;
  function draw(cx=crop.cx,cy=crop.cy){
    if(busy)return;
    crop=photoWindow(still.width,still.height,shape.value,zoom.valueAsNumber/100,cx,cy);
    const {width,height,x,y,sw,sh}=crop;
    if(width!==face.width||height!==face.height){face.width=width;face.height=height;}
    brush.clearRect(0,0,width,height);
    brush.imageSmoothingQuality='high';
    brush.drawImage(still,x,y,sw,sh,0,0,width,height);
    el('size').textContent=width+' × '+height+' px';
    el('scale').textContent=zoom.value+'%';
    el('links').hidden=true;
    status.textContent='';
    pin.disabled=false;
  }
  function reset(){
    if(busy)return;
    zoom.value='100';shape.value='full';
    draw(still.width/2,still.height/2);
  }
  button.onclick=()=>{
    if(busy||dialog.open)return;
    // A paused first-person scene draws the 3D world synchronously.
    // Capture that canvas in this task, leaving the separate HUD alone.
    pause();
    const canvas=pictureFor(root,genre);
    if(!canvas||canvas.width<16||canvas.height<16)return fail('Open a visible game view before taking a picture.');
    try{
      still=photograph?.(highResolution)??freezeFrame(canvas);
      colors(root,canvas,still);
      reset();
      dialog.showModal();
      dialog.scrollTop=0;
    }catch{
      still=null;
      fail('This view could not be captured. Try the map or reopen the preview.');
    }
  };
  el('center').onclick=reset;
  shape.onchange=()=>draw();
  zoom.oninput=()=>draw();
  face.onpointerdown=e=>{
    if(busy||drag||e.button!==0)return;
    face.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,id:e.pointerId};
  };
  face.onpointermove=e=>{
    if(!drag||e.pointerId!==drag.id||busy)return;
    const r=face.getBoundingClientRect();
    draw(crop.cx-(e.clientX-drag.x)*crop.sw/r.width,crop.cy-(e.clientY-drag.y)*crop.sh/r.height);
    drag.x=e.clientX;drag.y=e.clientY;
  };
  face.onlostpointercapture=face.onpointerup=face.onpointercancel=e=>{if(e.pointerId===drag?.id)drag=null;};
  face.onkeydown=e=>{
    const delta={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key];
    if(!delta||busy)return;
    e.preventDefault();
    const amount=e.shiftKey?10:40;
    draw(crop.cx+delta[0]*crop.sw/amount,crop.cy+delta[1]*crop.sh/amount);
  };
  el('download').onclick=()=>face.toBlob(blob=>{
    if(!blob){status.textContent='Could not prepare this PNG.';return;}
    const link=document.createElement('a');
    link.download='level-photo.png';link.href=URL.createObjectURL(blob);link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  },'image/png');
  function loading(on){
    busy=on;
    for(const field of [el('close'),el('center'),shape,zoom])field.disabled=on;
  }
  pin.onclick=async()=>{
    if(busy)return;
    loading(true);pin.disabled=true;drag=null;
    status.textContent='Pinning the picture…';
    try{
      const saved=await pinPicture(base,face,{source:'level',genre});
      el('library').href=saved.asset;
      el('art').href=saved.art;
      el('title').href=base+'/titles?image='+saved.version;
      el('film').href=base+'/film-stage?background='+saved.version;
      status.textContent='Pinned privately. Open a copy in a new tab.';
      el('links').hidden=false;
      el('film').focus();
    }catch(err){status.textContent=err.message||'Could not pin the picture.';pin.disabled=false;}
    finally{loading(false);}
  };
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  el('close').onclick=()=>dialog.close();
  dialog.onclose=()=>{drag=crop=still=null;face.width=face.height=1;};
}
