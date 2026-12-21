import { captureGuide } from './guide.mjs';

const MiB=1024*1024;
const pad=n=>String(n).padStart(2,'0');
function packets(files){
  if(!files.length||files.length>48)throw new Error('Choose at most 48 images.');
  const groups=[];
  let size=0,total=0;
  for(const file of files){
    if(!file.size||file.size>16*MiB||!/[.](?:png|webp|jpe?g)$/iu.test(file.name))
      throw new Error('Use PNG, JPEG or WebP photos up to 16 MiB each.');
    if((total+=file.size)>320*MiB)throw new Error('Choose at most 320 MiB for this pass.');
    if(!groups.length||size+file.size>32*MiB-8192||groups.at(-1).length>=8){groups.push([]);size=0;}
    groups.at(-1).push(file);
    size+=file.size;
  }
  return groups;
}

async function practice(signal,progress){
  const [{world},{observatory},{layout}]=await Promise.all([
    import('/rooms/world.mjs'),import('/rooms/practice.mjs'),import('/rooms/plan.mjs')
  ]);
  const canvas=document.createElement('canvas');
  const sample=world(canvas,layout(observatory()),{quality:'full',time:'afternoon',coast:true});
  const files=[];
  try{
    for(let i=0;i<24;i++){
      signal.throwIfAborted();
      const angle=(-99+i*8.5)*Math.PI/180;
      const r=2.55+.24*Math.sin(angle*2.5),eye=1.55+.47*Math.cos(angle*2.18);
      sample.draw({east:r*Math.sin(angle),north:8.8-r*Math.cos(angle),height:eye,heading:-angle*180/Math.PI,
        pitch:Math.atan2(1.24-eye,r)*180/Math.PI,fov:75},720,480);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      if(!blob)throw new Error('WebGL could not draw the practice photos.');
      files.push(new File([blob],pad(i+1)+'.png',{type:'image/png'}));
      progress('Making practice photos · '+files.length+' of 24');
    }
    return files;
  }finally{sample.dispose();}
}

export function addPhotos(root,path,post){
  captureGuide(root);
  const by=name=>root.querySelector('[data-'+name+']');
  const form=by('upload'),files=form.elements.photos,stop=by('stop-upload'),sample=by('example');
  const progress=value=>{by('upload-state').textContent=value;};
  const sorted=()=>[...files.files].sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
  files.addEventListener('change',()=>{
    const chosen=sorted();
    by('batch').textContent=chosen.length?chosen.length+' photos · '+chosen[0].name+' to '+chosen.at(-1).name:'Choose a group of stills.';
  });
  let controller;
  stop.addEventListener('click',()=>controller?.abort());
  async function send(example){
    if(controller)return;
    controller=new AbortController();
    const {signal}=controller;
    const all=[],fields=example?{role:'inside',title:'The Tide Room',credit:'GameBrain',
      rights:'Original synthetic practice views for a private camera check.',cleared:'yes'}:
      Object.fromEntries(new FormData(form));
    delete fields.photos;
    const controls=[...root.querySelectorAll('button:enabled,input:enabled,select:enabled')].filter(b=>b!==stop);
    controls.forEach(b=>b.disabled=true);
    stop.hidden=false;
    try{
      const chosen=example?await practice(signal,progress):sorted();
      const groups=packets(chosen);
      for(const group of groups){
        signal.throwIfAborted();
        const data=new FormData();
        for(const [key,value] of Object.entries(fields))data.set(key,value);
        const first=all.length+1,last=all.length+group.length;
        data.set('first',String(first));
        for(const file of group)data.append('photos',file,'photo');
        progress('Saving '+first+'–'+last+' of '+chosen.length+' on the Studio host…');
        const {versions}=await post(path+'/upload',data,signal);
        all.push(...versions);
      }
      const set=[...new Set(all)];
      location.assign(path+'?select='+set.join(',')+(example?'&practice=1':'')+'#choose-pass');
    }catch(error){
      const count=all.length?' Saved '+all.length+' photos. Reload to see them, or retry the same group.':'';
      progress((signal.aborted?'Stopped. A finished group can still appear on reload.':error.message)+count);
    }finally{
      controls.forEach(b=>b.disabled=false);
      stop.hidden=true;
      controller=null;
    }
  }
  sample.addEventListener('click',()=>send(true));
  form.addEventListener('submit',event=>{event.preventDefault();send(false);});
}
