import { area,range } from './geometry.mjs';
import { materials,furniture } from './plan.mjs';

export function node(tag,text){
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  return n;
}
export function button(title,action){
  const b=node('button',title);b.type='button';b.onclick=action;
  return b;
}
const decimal=v=>Number(v.toFixed(6));
export function numeric(container,fields){
  const controls=[];
  for(const [key,title,value] of fields){
    const label=node('label',title),input=node('input');
    input.name=key;input.type='number';input.step='any';input.required=true;
    input.defaultValue=String(decimal(value));label.append(input);
    controls.push([key,input,value]);container.append(label);
  }
  return ()=>Object.fromEntries(controls.map(([k,input,v])=>[k,input.value===input.defaultValue?v:input.valueAsNumber]));
}
function menu(title,opts,val){
  const label=node('label',title),select=node('select');
  for(const [key,text] of Object.entries(opts))select.add(new Option(text,key));
  select.value=val;label.append(select);
  return {label,select};
}
function edit(panel,values,apply,remove,other){
  const form=node('form'),grid=node('div'),row=node('div');
  grid.className='rm-fields';row.className='rm-row';
  const read=numeric(grid,values);
  form.append(grid);
  other?.(form);
  const save=node('button','Apply');save.className='rm-main';save.type='submit';row.append(save);
  form.onsubmit=e=>{e.preventDefault();apply(read());};
  if(remove){
    const b=button('Remove',remove);b.className='rm-remove';row.append(b);
  }
  form.append(row);panel.append(form);
}
const coordinates=(key,point,prefix='')=>[
  [key+'X',prefix+'East (m)',point[0]],[key+'Y',prefix+'North (m)',point[1]]];
const at=(v,k)=>[v[k+'X'],v[k+'Y']];
export function inspector(panel,match,{onApply,onRemove,onSelect,onMove}){
  const {item:v,group,wall}=match;
  const w=group==='walls',o=!!wall,f=group==='floors',p=group==='props';
  const name=w?'Wall':f?'Floor':p?furniture[v.kind][0]:v.kind==='door'?'Door':'Window';
  panel.append(node('h2',name+' · '+v.id));
  const fields=[];
  const finish=menu('Finish',materials,v.finish);
  const roof=node('input');roof.type='checkbox';roof.checked=v.roof;
  if(w){
    panel.append(node('p',decimal(range(v.a,v.b))+' m long. The larger dot marks end A. Removing this wall also removes its openings.'));
    fields.push(...coordinates('a',v.a,'A · '),...coordinates('b',v.b,'B · '),['thickness','Thickness (m)',v.thickness]);
  }
  if(o){
    panel.append(button('On wall '+wall.id,()=>onSelect(wall.id)));
    fields.push(['center','Centre from A (m)',v.center]);
    if(v.kind==='window')fields.push(['sill','Sill (m)',v.sill]);
  }
  if(p){
    fields.push(...coordinates('p',v.at),['angle','Turn (°)',v.angle],['depth','Depth (m)',v.depth]);
    panel.append(button('Move on plan',onMove));
  }
  if(f)panel.append(node('p',decimal(area(v.points))+' m² · '+v.points.length+' corners. Walls are separate pieces.'));
  if(p||o)fields.push(['width','Width (m)',v.width]);
  fields.push(['height',f?'Ceiling (m)':'Height (m)',v.height]);
  edit(panel,fields,values=>{
    const patch={};
    if(!o)patch.finish=finish.select.value;
    if(w){patch.a=at(values,'a');patch.b=at(values,'b');}
    if(p)patch.at=at(values,'p');
    if(f)patch.roof=roof.checked;
    for(const k of ['height','depth','width','thickness','sill','center','angle'])
      if(Object.hasOwn(values,k))patch[k]=values[k];
    onApply(patch);
  },onRemove,form=>{
    if(!o)form.append(finish.label);
    if(f){
      const label=node('label','Cover with a roof');
      label.className='rm-inline';label.prepend(roof);form.append(label);
    }
  });
  if(w&&v.openings.length){
    const row=node('div');row.className='rm-row';
    for(const o of v.openings)row.append(button(o.kind+' '+o.id,()=>onSelect(o.id)));
    panel.append(row);
  }
}

export function cameraControls(panel,pose,mode,{index=0,count=0,apply,remove,up,down}){
  const film=mode==='film',walk=mode==='walk';
  panel.append(node('h2',film?'Camera '+(index+1):walk?'Eye & lens':'Starting point'));
  const values=[];
  if(!walk)values.push(['east','East (m)',pose.east],['north','North (m)',pose.north],
    ['heading','Heading (°)',pose.heading],['pitch','Tilt (°)',pose.pitch]);
  if(film||walk)values.push(['height','Eye height (m)',pose.height],['fov','Lens angle (°)',pose.fov]);
  if(film&&index<count-1)values.push(['seconds','To next (s)',pose.seconds]);
  edit(panel,values,apply,film?remove:null);
  if(film&&count>1){
    const row=node('div');row.className='rm-row';
    if(index>0)row.append(button('Earlier',up));
    if(index<count-1)row.append(button('Later',down));
    panel.append(row);
  }
  panel.append(node('p',film?'Lens angle is horizontal. Each move eases between camera marks at 24 fps.':
    walk?'Check the door at eye level. Changing the lens affects your next camera mark.':
      'Heading 0° looks north. 90° looks east. Select a wall or a piece of furniture to change it.'));
}

export function proposal(panel,match,{saved,walk,propose,parse}){
  const {item:v}=match;
  if(!['openings','props'].includes(match.group))return;
  const form=node('form');form.className='rm-propose';form.dataset.propose='';
  const label=node('label','Try one width change');
  const input=node('input');input.name='request';input.maxLength=80;input.required=true;
  input.placeholder='20% wider or 1.8 m';input.value='10% wider';label.append(input);
  const status=node('output');status.setAttribute('aria-live','polite');
  const angle=menu('Compare both from',{
    auto:'Facing this object',start:'Walk start',...(walk&&{walk:'My current view'}),
  },walk?'walk':'auto');
  const submit=node('button',saved?'Compare widths':'Save plan & compare');
  submit.className='rm-main';submit.type='submit';submit.dataset.stageWidth='';
  function read(){
    try{
      const width=parse(input.value,v.width);
      status.textContent=decimal(v.width)+' m → '+width+' m';
      return width;
    }catch(e){status.textContent=e.message;return null;}
  }
  input.oninput=read;read();
  form.onsubmit=async e=>{
    e.preventDefault();
    const width=read();if(width===null)return;
    submit.disabled=true;
    try{
      await propose({target:v.id,width,focus:angle.select.value});
    }catch(err){status.textContent=err.message;}
    finally{submit.disabled=false;}
  };
  form.append(label,status,angle.label,submit,node('p','Local preview. Your current applied dimensions are the starting point. You decide whether to involve the crew.'));
  panel.append(form);
}
