import { shotFinder } from './gate.mjs';
import { routeMap } from './set-map.mjs';

const $=id=>document.getElementById(id);
const study=JSON.parse($('study').textContent);
const {parts,images,frames,views}=study;
const render=routeMap($('route'),study);
const sum=(items,get)=>items.reduce((n,v)=>n+get(v),0);
const rgba=items=>sum(items,v=>v.width*v.height*4);
const mb=n=>Number((n/1048576).toFixed(2))+' MiB';
const metres=v=>v.map(n=>Number(n.toFixed(3))).join(' · ')+' m';
const part=$('part'),frame=$('frame');
const teamsByFile=new Map();
const locator=shotFinder($,study,p=>teamsByFile.get(p.file)(p.name),i=>{frame.value=i+1;draw();});
if(!locator)setMethod();
function setMethod(){
  $('method').textContent='This set exceeds the 320,000 triangle camera sampling limit. Use the plan and distance to the pivot or try Lightweight for a shot preview.';
}
const current=()=>parts.find(v=>v.name===part.value);
const set=(k,v)=>{$(k).textContent=v;};
const lighting={afternoon:'Afternoon',blue:'Blue hour',sunset:'Sunset',measured:'Measured sky'};
const teams={
  Ground:'Ground · Check the approach, floor contact and a known distance. Hand a reference point to Architecture.',
  Architecture:'Architecture · Check a threshold at standing height. Keep the trim and opening aligned with their wall and leave a clear path for Props.',
  Props:'Props · Change one visible detail. Hand the camera team a frame to compare and a second part that must stay unchanged.'
};

set('edition','Blender '+study.version+' · '+lighting[study.light]+' · '+study.quality);
set('scope',parts.length+' parts · '+sum(parts,p=>p.triangles).toLocaleString('en-US')+' triangles · '+
  (frames===1?'Start camera':frames+' frames at '+study.fps+' fps'));
set('visual',study.visual);
set('collision',study.collision);
set('budget',mb(study.baseMaps)+' for the GLB textures. Counting copies in each department gives '+mb(rgba(images))+
  ' before mipmaps at four bytes per pixel. Packed images use '+sum(images,v=>v.packedBytes).toLocaleString('en-US')+
  ' bytes. The estimates exclude the practice plane, collision, photo models and render buffers.');
frame.max=frames;
frame.disabled=$('nearest').disabled=frames===1;

function line(list,key,value){
  const title=document.createElement('dt'),description=document.createElement('dd');
  title.textContent=key;
  description.textContent=value;
  $(list).append(title,description);
}

function distance(p,i){
  const [x,h,s]=views[i].eye;
  return Math.hypot(x-p.pivot[0],s+p.pivot[1],h-p.pivot[2]);
}
function draw(){
  const p=current(),i=Number(frame.value)-1,v=views[i];
  render(i,p);locator?.(i,p);
  set('index',i+1+' / '+frames);
  set('distance',distance(p,i).toFixed(2)+' m to pivot');
  set('lens','Eye · '+metres([v.eye[0],-v.eye[2],v.eye[1]])+' · '+Number(v.horizontalFov.toFixed(2))+'° horizontal');
}
$('nearest').onclick=()=>{
  const p=current();
  let best=0;
  for(let i=1;i<frames;i++)if(distance(p,i)<distance(p,best))best=i;
  frame.value=best+1;
  draw();
};
function inspect(){
  const p=current();
  set('part-title',p.name+' · '+p.triangles.toLocaleString('en-US')+' triangles');
  set('file',p.file);
  $('dimensions').replaceChildren();
  line('dimensions','Pivot',metres(p.pivot));
  line('dimensions','Outer size',metres(p.max.map((n,i)=>n-p.min[i])));
  if(p.parent)line('dimensions','Moves with',p.parent);
  const children=parts.filter(v=>v.parent===p.name);
  if(children.length)line('dimensions','Moves these parts',children.map(v=>v.name).join(', '));
  line('dimensions','Direct collision',p.proxies.join(', ')||'None');
  $('slots').replaceChildren();
  const maps=images.filter(v=>v.file===p.file&&p.slots.some(s=>s.maps.includes(v.name)));
  p.slots.forEach((slot,i)=>{
    const others=parts.filter(v=>v.file===p.file&&v!==p&&v.slots.some(s=>s.name===slot.name));
    const tiles=maps.filter(v=>slot.maps.includes(v.name)).map(v=>v.name+' '+v.width+' × '+v.height);
    const shared=others.length?'Also used by '+others[0].name+(others.length>1?' and '+(others.length-1)+' more.':'.'):'Only on this part in this file.';
    line('slots',(i+1)+' · '+slot.name,(tiles.join(', ')||'No texture maps')+'. '+shared);
  });
  set('cost',maps.length?mb(rgba(maps))+' of map pixels used by this part. Each shared image counts once.':'This part uses no image maps.');
  draw();
}
part.onchange=inspect;
frame.oninput=draw;
function show(team,items,button,name){
  for(const option of $('departments').children)option.setAttribute('aria-pressed',String(option===button));
  set('owner',teams[team]);
  part.replaceChildren(...items.map(p=>new Option(p.name,p.name)));
  if(name)part.value=name;
  inspect();
}
for(const team of Object.keys(teams)){
  const items=parts.filter(p=>p.file===team+'.blend');
  if(!items.length)continue;
  const button=document.createElement('button');
  button.textContent=team+' · '+items.length;
  teamsByFile.set(team+'.blend',name=>show(team,items,button,name));
  button.onclick=()=>show(team,items,button);
  $('departments').append(button);
}
$('departments').lastElementChild.click();
if(locator)$('find').click();
