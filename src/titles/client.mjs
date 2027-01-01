import {readDesign,first,width,height,uuid} from './model.mjs';
import {movieControls} from './movie-client.mjs';
import {paint} from './paint.mjs';

const root=document.querySelector('[data-title-studio]'),setup=JSON.parse(root.dataset.titleStudio);
const el=key=>root.querySelector('[data-ot-'+key+']');
const form=el('form'),view=el('view'),ctx=view.getContext('2d',{willReadFrequently:true});
const tabs=[...form.querySelectorAll('[role=tab]')];
const post=el('save'),status=el('status'),reset=el('reset');
const field=key=>form.elements.namedItem(key);
const serial=d=>JSON.stringify(d);
let art=null,still=null,requested,pending=0,loading=false,busy=false,changed=false,leaving=false,retry=null;
const original=setup.design;
const visible=({target,kind,help,credit,...look})=>JSON.stringify(look);

const motion=movieControls(el('motion'),ctx,setup);
function tab(i){
  motion.onTab(i===3);
  for(const [k,b] of tabs.entries()){
    b.setAttribute('aria-selected',String(i===k));b.tabIndex=k===i?0:-1;
    document.getElementById('ot-p'+k).hidden=k!==i;
  }
}
for(const [i,b] of tabs.entries()){
  b.onclick=()=>tab(i);
  b.onkeydown=e=>{
    const to={Home:0,End:3,ArrowLeft:(i+3)%4,ArrowRight:(i+1)%4}[e.key];
    if(to===undefined)return;
    e.preventDefault();tab(to);tabs[to].focus();
  };
}
function settings(){
  const [kind,target]=field('target').value.split('/');
  const d={...first,kind,target:target||null,image:field('image').value||null};
  for(const key of ['theme','align','title','line','series','credit','help'])d[key]=field(key).value;
  for(const key of ['x','y','strength','zoom'])d[key]=Number(field(key).value);
  return d;
}
async function image(id){
  const res=await fetch(setup.home+'/project-art/image/'+id,{redirect:'error'});
  if(!res.ok)throw new Error();
  return createImageBitmap(await res.blob());
}
async function select(id){
  const ticket=++pending;
  art?.close();art=null;requested=id;
  if(!id){loading=false;return;}
  loading=true;
  try{
    const picture=await image(id);
    if(ticket!==pending){picture.close();return;}
    art=picture;
  }catch{}finally{
    if(ticket===pending){loading=false;refresh();}
  }
}
function refresh(){
  if(busy)return;
  motion.reset();
  const raw=settings(),d=readDesign(raw)??raw;
  if(d.image!==requested)select(d.image);
  const equal=serial(d)===serial(original),broken=d.image&&!loading&&!art;
  const showing=still&&visible(d)===visible(original);
  changed=!equal;
  if(showing)ctx.drawImage(still,0,0,width,height);
  else if(!d.image||art)paint(ctx,d,art);
  else{ctx.fillStyle='#101515';ctx.fillRect(0,0,width,height);}
  view.setAttribute('aria-label',[d.series,d.title||'Your title',d.line].filter(Boolean).join(' · '));
  for(const output of root.querySelectorAll('[data-ot-read]'))output.textContent=d[output.dataset.otRead]+'%';
  const play=d.kind!=='card';
  el('photo').hidden=!d.image;el('guide').hidden=d.kind!=='game';
  el('player').hidden=!play;el('keys').hidden=d.kind!=='game'||!d.help.trim();
  el('credit').hidden=!d.credit.trim();
  el('play').textContent=d.kind==='game'?'Play':'Watch film';
  el('kind').textContent={game:'Game menu',film:'Film opening',card:'Title card'}[d.kind];
  el('draft').textContent=changed?'Unsaved changes':setup.parent?'Saved picture':'Private draft';
  if(el('export'))el('export').hidden=changed;
  el('how').hidden=setup.parent&&!changed;
  status.textContent=broken?'This picture could not be opened. Choose another under Look.':
    loading?'Loading the picture…':d.title&&!readDesign(d)?'Enter a title and put each field on a single line.':'';
  motion.sync(!!setup.parent&&!changed,!loading&&!broken);
  reset.disabled=equal;
  post.disabled=!!(busy||loading||broken||setup.parent&&equal||!readDesign(d));
}
el('name').onclick=()=>{
  field('title').value=el('name').dataset.otName;
  field('title').focus();refresh();
};
reset.onclick=()=>{form.reset();refresh();};
if(el('animate'))el('animate').onclick=()=>{
  tab(3);tabs[3].focus();
};
if(el('build')){
  const input=el('label'),progress=el('message'),build=el('build');
  input.addEventListener('input',e=>{e.stopPropagation();progress.textContent='';});
  input.addEventListener('change',e=>e.stopPropagation());
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();build.click();}
  };
  build.onclick=async()=>{
    if(changed||busy||motion.busy()||!setup.parent)return;
    const label=input.value.trim();
    if(!label){progress.textContent='Give the private revision a name.';input.focus();return;}
    busy=true;form.inert=true;
    progress.textContent='Checking the game and saving a private revision…';
    try{
      const response=await fetch(setup.base+'/'+setup.parent+'/canvas',{method:'POST',redirect:'error',
        headers:{Accept:'application/json'},body:new URLSearchParams({label}),signal:AbortSignal.timeout(90000)});
      const result=await response.json().catch(()=>null);
      if(!response.ok||!uuid(result?.id))throw new Error(result?.error||'Check the opening and try again.');
      leaving=true;
      location.assign(setup.home+'/canvas?revision='+result.id);
    }catch(error){
      busy=false;form.inert=false;
      progress.textContent=error.message||'Check your connection and try the same name again.';
      input.focus();
    }
  };
}
form.oninput=form.onchange=refresh;
for(const b of el('player').querySelectorAll('button')){
  b.onclick=()=>{
    tab(2);
    const control=field(b.dataset.edit);
    control.focus({preventScroll:true});
    control.scrollIntoView({block:'center'});
  };
}
form.onsubmit=async e=>{
  e.preventDefault();
  const design=readDesign(settings());
  if(!design||busy||motion.busy()||post.disabled)return;
  motion.reset();
  busy=true;form.inert=true;
  status.textContent='Saving a private opening…';
  try{
    const signature=serial(design);
    if(retry?.signature!==signature)retry={signature,id:retry?crypto.randomUUID():setup.next};
    const body=new FormData();
    body.append('data',JSON.stringify({id:retry.id,parent:setup.parent,design}));
    body.append('frame',new Blob([ctx.getImageData(0,0,width,height).data],{type:'application/octet-stream'}),'picture.rgba');
    const response=await fetch(setup.base,{method:'POST',headers:{Accept:'application/json'},body,
      redirect:'error',signal:AbortSignal.timeout(60000)});
    const result=await response.json().catch(()=>null);
    if(!response.ok||result?.id!==retry.id)throw new Error(result?.error||'Check the picture and the selected work before trying again.');
    leaving=true;
    location.assign(setup.base+'/'+result.id+motion.fragment());
  }catch(error){
    busy=false;form.inert=false;
    status.textContent=error.message||'Check the connection and try again.';
    post.focus();
  }
};
addEventListener('beforeunload',e=>{
  if(!leaving&&(changed||busy||motion.busy())){e.preventDefault();e.returnValue='';}
});
addEventListener('pageshow',e=>{if(e.persisted){leaving=busy=false;form.inert=false;refresh();}});
for(const canvas of form.querySelectorAll('[data-ot-look]')){
  const c=canvas.getContext('2d');
  c.scale(canvas.width/width,canvas.height/height);
  paint(c,{...first,title:'Aa',theme:canvas.dataset.otLook});
}
if(setup.picture){
  try{still=await image(setup.picture);}
  catch{status.textContent='The saved picture could not be opened. Check the Library and reload.';}
}
if(!setup.picture||still){
  form.inert=false;
  if(motion.resume)tab(3);
  refresh();
}
