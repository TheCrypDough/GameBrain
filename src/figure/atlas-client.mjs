import {planAtlas,directions} from './atlas.mjs';
import {moves} from './recipe.mjs';

const root=document.querySelector('[data-atlas]');
const {figure,options,base,back}=JSON.parse(root.dataset.atlas);
const el=id=>root.querySelector('[data-atlas-'+id+']');
const field=id=>root.querySelector('[data-atlas-field="'+id+'"]');
const sheet=el('sheet'),grid=sheet.getContext('2d');
const windowCell=el('cell'),detail=windowCell.getContext('2d');
const time=el('time'),pick=el('row'),status=el('state'),error=el('error');
const outputs=[el('png'),el('json')];
let plan,row=0,frame=0,complete,stage,tools,playing,cycle,job=0,busy=false;

function availability(){
  for(const button of [time,pick,el('play'),el('tiles')])button.disabled=!complete;
  for(const anchor of outputs)anchor.hidden=!complete;
  if(el('keep'))el('keep').disabled=busy;
}
function clear(){
  for(const link of outputs){
    if(link.href)URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
  }
}
function stop(){
  playing=false;
  cancelAnimationFrame(cycle);
  el('play').textContent='Play';
}
function draw(){
  const size=plan.cell,tiles=el('tiles').getAttribute('aria-pressed')==='true';
  const ink=root.hasAttribute('data-light')?'#0b5565':'#82dfd2';
  const x=frame*size,y=row*size;
  grid.clearRect(0,0,sheet.width,sheet.height);grid.drawImage(complete,0,0);
  detail.clearRect(0,0,256,256);
  detail.imageSmoothingEnabled=plan.options.look!=='pixel';
  detail.drawImage(complete,x,y,size,size,0,0,256,256);
  if(tiles){
    grid.lineWidth=Math.max(1,size/96);grid.strokeStyle=ink+'66';
    for(let j=0;j<plan.rows;j++)for(let i=0;i<8;i++)grid.strokeRect(i*size,j*size,size,size);
    grid.lineWidth=Math.max(2,size/40);grid.strokeStyle=ink;
    grid.strokeRect(x+2,y+2,size-4,size-4);
    const pivot=256*plan.pivotY/100;
    detail.fillStyle=ink;detail.fillRect(118,pivot,20,2);detail.fillRect(127,pivot-9,2,20);
  }
  time.value=frame+1;el('count').textContent=(frame+1)+' / 8';
}
function choose(i){
  stop();row=i;pick.value=String(i);frame=0;
  // Preserve the inspected action and facing across shading or layout changes.
  for(const [key,value] of [['move',plan.states[i].motion],['direction',plan.states[i].direction]]){
    options[key]=value;field(key).value=value;
  }
  draw();
}
function controls(){
  field('move').parentElement.hidden=options.view==='moves';
  field('direction').parentElement.hidden=options.view==='turns';
  root.toggleAttribute('data-pixels',options.look==='pixel');
  plan=planAtlas(figure,options);
  sheet.width=plan.width;sheet.height=plan.height;
  pick.replaceChildren(...plan.states.map(({motion,direction,speed,loop},i)=>{
    const label=options.view==='moves'?moves[motion][0]:directions[direction][0];
    return new Option(label+' · '+speed+' fps · '+(loop?'Loop':'Once'),String(i));
  }));
  row=plan.states.findIndex(item=>item.motion===options.move&&item.direction===options.direction);
  pick.value=String(row);
  detail.clearRect(0,0,256,256);
  el('info').textContent=plan.width+' × '+plan.height+' · '+plan.rows*8+' poses';
}
async function prepare(){
  const token=++job;
  stop();clear();controls();
  error.textContent='';complete=null;availability();
  if(!stage)return;
  const current=plan,output=tools.sheetCanvas(current);
  try{
    for(let j=0;j<current.rows;j++){
      for(let i=0;i<8;i++){
        if(token!==job)return;
        if(i%2===0){
          if(!busy)status.textContent='Drawing pose '+(j*8+i+1)+' of '+current.rows*8+'…';
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if(token!==job)return;
        }
        output.place(stage.draw(current,j,i),j,i);
      }
      grid.drawImage(output.canvas,0,0);
    }
    const png=await new Promise(resolve=>output.canvas.toBlob(resolve,'image/png'));
    if(token!==job)return;
    if(!png)throw new Error();
    el('png').href=URL.createObjectURL(png);
    el('json').href=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)+'\n'],{type:'application/json'}));
    complete=output.canvas;draw();availability();
    if(!busy)status.textContent='Transparent PNG · '+current.title;
  }catch{
    if(token!==job)return;
    clear();complete=null;availability();
    status.textContent='The preview could not finish. Use smaller cells or a browser with WebGL 2.';
  }
}
el('time').oninput=()=>{if(complete){stop();frame=Number(time.value)-1;draw();}};
el('tiles').onclick=()=>{
  el('tiles').setAttribute('aria-pressed',el('tiles').getAttribute('aria-pressed')!=='true');
  if(complete)draw();
};
el('matte').onclick=()=>{
  const light=root.toggleAttribute('data-light');
  el('matte').textContent=light?'Dark backdrop':'Light backdrop';
  if(complete)draw();
};
el('play').onclick=()=>{
  if(!complete)return;
  if(playing)return stop();
  const {speed,loop}=plan.states[row];
  if(!loop&&frame===7)frame=0;
  playing=true;el('play').textContent='Pause';
  const start=performance.now()-frame*1000/speed;
  function step(now){
    if(!playing)return;
    const i=Math.max(0,Math.floor((now-start)*speed/1000));
    if(!loop&&i>=8){frame=7;draw();stop();return;}
    if(frame!==i%8){frame=i%8;draw();}
    cycle=requestAnimationFrame(step);
  }
  cycle=requestAnimationFrame(step);
};
pick.onchange=()=>choose(Number(pick.value));
sheet.onclick=event=>{
  if(!complete)return;
  const rect=sheet.getBoundingClientRect();
  const clamp=(v,n)=>Math.max(0,Math.min(n-1,Math.floor(v*n)));
  choose(clamp((event.clientY-rect.top)/rect.height,plan.rows));
  frame=clamp((event.clientX-rect.left)/rect.width,8);draw();
};
for(const node of root.querySelectorAll('[data-atlas-field]')){
  node.oninput=()=>{
    const key=node.dataset.atlasField;
    options[key]=key==='size'?Number(node.value):node.value;
    void prepare();
  };
}
if(el('keep'))el('keep').onclick=async()=>{
  if(busy)return;
  busy=true;root.inert=true;stop();error.textContent='';
  status.textContent='Keeping this sheet on the Studio host…';
  try{
    const response=await fetch(back+'/sprites',{method:'POST',headers:{accept:'application/json'},
      body:new URLSearchParams({data:JSON.stringify(plan.options)})});
    if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in and retry.');
    const result=await response.json();
    if(!response.ok)throw new Error(result.error??'Could not keep this sheet.');
    location.assign(base+'/content/frames/'+result.id);
  }catch(e){
    error.textContent=e.message;status.textContent='Check the host and retry.';
    busy=false;root.inert=false;availability();
  }
};
window.addEventListener('pagehide',event=>{
  stop();
  if(!event.persisted){job++;clear();stage?.close();}
});
window.addEventListener('pageshow',event=>{if(event.persisted&&busy)location.reload();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
controls();availability();root.inert=false;
try{
  tools=await import('./atlas-frame.mjs');
  stage=tools.painter(figure);
  await prepare();
}catch{
  status.textContent='This preview requires WebGL 2. A compatible Studio host can still make the sheet.';
}
