import {opticsAt,lenses,holdDistance} from './stage-optics.mjs';

function setLens(select,mm){
  const extra=select.querySelector('[data-exact]');
  if(extra?.value!==String(mm)){
    extra?.remove();
    if(mm&&!Object.hasOwn(lenses,mm)){
      const item=new Option(mm+' mm',String(mm));
      item.dataset.exact='';
      select.add(item);
    }
  }
  select.value=mm??'';
}

export function opticsDesk(el,change,shotOffset){
  const start=el('shot="lens"'),end=el('end-lens'),distance=el('distance');
  const mm=el('mm'),to=el('end-mm'),value=el('lens-now');
  distance.onchange=()=>change((n,s)=>{
    if(distance.value==='distance')holdDistance(s,shotOffset());
    else delete s.distanceLens;
  });
  end.onchange=()=>change((n,s)=>{
    if(end.value)s.endLens=Number(end.value);
    else delete s.endLens;
  });
  el('whole-move').onclick=()=>change((n,s)=>{delete s.motionWindow;});
  mm.onchange=()=>change((n,s)=>{s.lens=mm.valueAsNumber;});
  to.onchange=()=>change((n,s)=>{
    if(to.value===''&&!to.validity.badInput)delete s.endLens;
    else s.endLens=to.valueAsNumber;
  });
  return {
    refresh(s){
      el('optics').hidden=!!s.track;
      setLens(start,s.lens);setLens(end,s.endLens);
      mm.value=s.lens;to.value=s.endLens??'';
      const hold=!!s.distanceLens;
      distance.value=hold?'distance':'frame';
      el('lens-part').hidden=!s.motionWindow;
      const zoom=s.endLens&&s.lens!==s.endLens;
      el('lens-tip').textContent=(zoom?hold?
        'Zoom · the actor changes size as the lens changes.':
        'Dolly zoom · watch the background shift behind the actor.':
        hold?'Distance set at '+(+s.distanceLens.toFixed(1))+' mm. A longer lens brings the subject closer in frame.':
        'As you change lenses, the camera moves to keep the subject framed.')+
        (s.move==='in'||s.move==='out'?' Your '+(s.move==='in'?'push in':'pull back')+' still runs.':'');
    },
    paint(s,local){
      if(s.track)return;
      const text=+opticsAt(s,local).mm.toFixed(1)+' mm';
      if(value.textContent!==text)value.textContent=text;
    }
  };
}
