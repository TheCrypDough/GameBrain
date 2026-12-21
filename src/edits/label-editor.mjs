import {activeLabel,labelWindows,position,screens,cleanLabels,corners} from './labels.mjs';
import {lettering} from './lettering.mjs';
import {clockAt} from './timeline.mjs';

const title=item=>[item.name,item.detail].filter(Boolean).join(' · ');
const key=(item,format)=>JSON.stringify([format,item.name,item.detail,item.look]);

// Use one cached plate per visible look. Ignore a font load that completes
// after a scrub, a different draft or a switch to the original picture.
function picture(canvas,note){
  const c=canvas.getContext('2d');
  let edit,runs=[],current;
  const images=new Map();
  function update(next){
    edit=next;runs=edit?labelWindows(edit):[];
    const keys=new Set(runs.map(run=>key(run.item,edit.plan.format)));
    for(const k of images.keys())if(!keys.has(k))images.delete(k);
    current=null;canvas.hidden=true;
  }
  function paint(source,original){
    const at=edit&&!original?clockAt(edit,source):null;
    const run=at==null?null:activeLabel(runs,at);
    if(!run){canvas.hidden=true;current=null;return;}
    const {format}=edit.plan,{item}=run;
    const id=key(item,format);
    if(!images.has(id)){
      const loading=lettering(item,format).then(image=>{
        if(images.get(id)!==loading)return;
        images.set(id,image);
        if(current?.id===id)paint(current.source,false);
      }).catch(()=>{
        if(images.get(id)!==loading)return;
        images.delete(id);
        if(current?.id===id)note('Could not show this label. Check the text and local fonts.',true);
        current=null;
      });
      images.set(id,loading);
    }
    const image=images.get(id);
    if(current?.id!==id||canvas.hidden){
      canvas.hidden=true;
      if(image instanceof HTMLCanvasElement){
        canvas.width=image.width;canvas.height=image.height;
        c.drawImage(image,0,0);
        canvas.setAttribute('aria-label',title(item));
        const [w,h]=screens[format];
        canvas.style.width=100*image.width/w+'%';
        canvas.style.height=100*image.height/h+'%';
        canvas.hidden=false;
      }
    }
    current={source,id};
    if(!(image instanceof HTMLCanvasElement))return;
    const [w,h]=screens[format],{x,y}=position(run,at,format,image);
    canvas.style.left=100*x/w+'%';canvas.style.top=100*y/h+'%';
  }
  return {update,paint};
}

function button(action,name,click){
  const b=document.createElement('button');
  b.type='button';b.className='quiet';b.setAttribute('data-label-'+action,'');
  b.textContent=name;b.onclick=click;
  return b;
}

export function labelEditor(panel,canvas,hooks){
  const q=k=>panel.querySelector('[data-label-'+k+']');
  const message=(text,error=false)=>{
    q('status').textContent=text;q('status').toggleAttribute('data-error',error);
    if(error)hooks.note(text,true);
  };
  const graphic=picture(canvas,hooks.note);
  let draft=false,editing=-1,preview=0,edit,labels=[];
  const fields=['name','detail','look','corner','entry','from','to'];
  const values=()=>Object.fromEntries(fields.map(k=>[k,['from','to'].includes(k)?q(k).valueAsNumber:q(k).value]));
  function setRange(){
    const from=hooks.position(),fps=edit?.plan.fps??24;
    q('from').value=from;
    q('to').value=Math.min(from+fps*3,edit?.plan.to??from+fps*3);
  }
  function changed(active){
    draft=active;
    q('cancel').hidden=!active;
    q('apply').textContent=editing<0?'Place label':'Update label';
    hooks.pending(active);
  }
  function reset(){
    preview++;art=null;
    q('name').value=q('detail').value='';
    q('sample').hidden=true;q('sample').replaceChildren();
    editing=-1;setRange();
    changed(false);message('');
  }
  const shot=document.createElement('canvas'),caption=document.createElement('small');
  shot.setAttribute('aria-hidden','true');
  let art;
  function sketch(){
    if(!art||!draft||!edit||!panel.open)return;
    const {format}=edit.plan,item=values(),c=shot.getContext('2d');
    const [w,h]=screens[format];
    if(shot.width!==w/2||shot.height!==h/2){
      shot.width=w/2;shot.height=h/2;shot.toggleAttribute('data-narrow',w<h);
    }
    if(hooks.sketch(shot)){
      const source=hooks.position(),kept=clockAt(edit,source)!=null;
      const outside=!kept||source<item.from||source>=item.to;
      caption.textContent=`Position on frame ${source}${outside?' · Outside label range':''}`;
    }else{
      c.fillStyle='#495766';c.fillRect(0,0,w/2,h/2);
      caption.textContent='Position only · Waiting for a picture';
    }
    const {x,y}=position({item,start:0,end:1,travel:0},0,format,art);
    c.drawImage(art,x/2,y/2,art.width/2,art.height/2);
  }
  async function sample(){
    const ticket=++preview,box=q('sample'),item=values();
    if(!item.name.trim()||!edit){box.hidden=true;art=null;return;}
    try{
      const image=await lettering(item,edit.plan.format);
      if(ticket!==preview)return;
      art=image;sketch();
      if(!box.contains(shot))box.replaceChildren(shot,caption);
      box.hidden=false;
    }catch{
      if(ticket!==preview)return;
      art=null;box.hidden=true;
      message('Check the length of your label and the local fonts.',true);
    }
  }
  for(const field of fields)q(field).oninput=()=>{
    if(!draft){
      hooks.stop();
      // Capture the current position even if the toggle event is still queued.
      if(field!=='from'&&field!=='to')setRange();
    }
    changed(true);message('');
    if(['name','detail','look'].includes(field))sample();else sketch();
  };
  q('here').onclick=()=>{setRange();changed(true);message('Starts at the playhead. Check the end frame.');};
  q('cancel').onclick=()=>{reset();q('name').focus();};
  function show(item){
    const run=labelWindows(edit).find(row=>row.item.from===item.from);
    if(run?.first==null)return message('The current cut removes this label. Restore those frames or move it.',true);
    hooks.show(run.first);
  }
  q('apply').onclick=()=>{
    if(!edit)return message('Choose a recording and check the frame range.',true);
    try{
      const next=cleanLabels([...labels.filter((_,i)=>i!==editing),values()],3600*edit.plan.fps);
      const item=next.find(x=>x.from===q('from').valueAsNumber);
      if(!labelWindows({...edit,plan:{...edit.plan,labels:[item]}})[0].end)
        return message('Choose frames kept by this edit.',true);
      if(!hooks.apply(next))return;
      reset();show(item);
      message('Label placed. Play the edit to check the timing. You can undo before saving.');
    }catch(error){message(error.message,true);}
  };
  function revise(i,reuse){
    if(draft)return message('Place or discard the open label first.',true);
    hooks.stop();
    const item=labels[i];
    if(reuse){
      for(const k of ['look','corner','entry'])q(k).value=item[k];
      setRange();
    }else{
      editing=i;
      for(const k of fields)q(k).value=item[k];
    }
    changed(true);sample();q('name').focus();
    message(reuse?'Same look at the playhead. Give it a new name.':'Adjust this label or discard the changes.');
  }
  async function download(item,i){
    try{
      const plate=await lettering(item,edit.plan.format);
      const blob=await new Promise(resolve=>plate.toBlob(resolve,'image/png'));
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);link.download='label-'+(i+1)+'.png';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),15000);
      message('Transparent artwork only. Timing stays in the edit.');
    }catch{message('Could not draw this label. Check the fonts and try again.',true);}
  }
  function list(){
    const box=q('list'),runs=edit?labelWindows(edit):[];
    box.replaceChildren();
    q('count').textContent=labels.length?'('+labels.length+')':'';
    for(const [i,item] of labels.entries()){
      const row=document.createElement('div'),name=document.createElement('strong');
      row.setAttribute('data-label-row','');name.textContent=title(item);name.dir='auto';
      const info=document.createElement('small'),run=runs[i];
      const duration=run?.first==null?'Outside cut':((run.end-run.start)/edit.plan.fps).toFixed(2)+' s on screen';
      info.textContent=item.from+'–'+item.to+' · '+corners[item.corner]+' · '+duration;
      const tools=document.createElement('div');tools.className='ed-flex';
      const see=button('see','Show',()=>show(item));
      see.disabled=run?.first==null;
      const png=button('png','Save PNG',()=>download(item,i));
      png.disabled=!edit;
      tools.append(see,button('edit','Edit',()=>revise(i,false)),button('reuse','Reuse look',()=>revise(i,true)),png,
        button('remove','Remove',()=>{
          if(draft)return message('Place or discard the open label first.',true);
          if(hooks.apply(labels.filter((_,j)=>j!==i))){
            q('name').focus({preventScroll:true});message('Label removed. Undo brings it back.');
          }
        }));
      row.append(name,info,tools);box.append(row);
    }
  }
  panel.ontoggle=()=>{if(panel.open&&!draft)setRange();else sketch();};
  return {
    paint(source,original){
      graphic.paint(source,original);
      if(draft)sketch();
      if(panel.open&&!draft)setRange();
    },
    update(next,items){
      edit=next;labels=items;
      graphic.update(edit);list();
      if(draft)sample();else setRange();
    }
  };
}
