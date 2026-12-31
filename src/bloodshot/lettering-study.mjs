import {checkCards,faces,layoutLine} from './lettering.mjs';
import {motions,paces,timing} from './lettering-motion.mjs';

export const positions={high:'Top',center:'Middle',low:'Bottom'};
export const purposes=['Opening title','Spoken caption','Speaker name','Player clue','End card'];

export function treatment(card){
  const {style,place,motion,pace}=card;
  return [faces[style].name,positions[place],motion?motions[motion]+' · '+paces[pace]:'Still'].join(' · ');
}

// Keep words, footage, file names and the original timeline out of the
// request. Count only the selected line and let the author inspect this text.
export function measureTitle(ctx,row,scene,purpose,reserve){
  const {width,height,fps,frames}=scene;
  checkCards([row],frames);
  const {lines,size}=layoutLine(ctx,row,width,height,fps);
  const {hold}=timing(row,fps);
  const area=reserve?positions[reserve]+' third':'No preferred area';
  const choice=Object.entries(paces).map(([pace,name])=>name+' '+timing({...row,motion:'fade',pace},fps).hold).join(', ');
  const length=[...row.text.trim()].length;
  return [
    purpose+' · '+width+' × '+height+' at '+fps+' fps. Keep clear · '+area+'.',
    length+' characters on '+lines.length+' line'+(lines.length===1?'':'s')+' at '+size+' px. '+treatment(row)+'.',
    (row.until-row.first)+' frames with '+hold+' fully still. '+(fps*length/hold).toFixed(1)+' characters per still second.',
    'Still frames by pace · '+choice+'.',
    'Suggest a second look at the same timing. Check it muted on a phone. No wording or footage supplied.'
  ].join(' ');
}

function code(menu,value){
  const key=Object.keys(menu).find(k=>menu[k]===value);
  if(!key)throw Error('Unknown title setting');
  return key;
}

// Read only the four named proposals. Keep the timing and text immutable.
// A protected band takes priority even during the rise into place.
export function tryTitle(ctx,row,scene,reserve,look){
  const {width,height,fps,frames}=scene;
  const next={text:row.text,first:row.first,until:row.until,
    style:code(Object.fromEntries(Object.entries(faces).map(([k,v])=>[k,v.name])),look.style),
    place:code(positions,look.place)};
  if(look.motion!=='Still'){
    next.motion=code(motions,look.motion);
    next.pace=code(paces,look.pace);
  }
  const notes=[];
  if(next.motion&&!timing(next,fps).enter){
    delete next.motion;delete next.pace;
    notes.push('The cue is too short for movement, so it stays still.');
  }
  const boxes=()=>{
    checkCards([next],frames);
    return layoutLine(ctx,next,width,height,fps);
  };
  let box;
  try{box=boxes();}
  catch{
    next.style=row.style;
    box=boxes();
    notes.push('Kept your style so the line fits.');
  }
  if(reserve){
    const y=Object.keys(positions).indexOf(reserve)*height/3;
    const clear=b=>b.y>=y+height/3||b.y+b.h+(b.transform?.ty?.[0].value??0)<=y;
    if(!clear(box)){
      const original=next.place;
      const choices=[row.place,'high','low','center'].filter(p=>p!==original);
      let ok=false;
      for(const place of choices){
        next.place=place;
        if(clear(boxes())){ok=true;break;}
      }
      if(!ok)return {message:'The team’s look crosses the area you reserved. Shorten the line or change the area.'};
      notes.push('Moved the words to protect the '+positions[reserve].toLowerCase()+' third.');
    }
  }
  const {hold}=timing(next,fps);
  const seconds=(hold/fps).toFixed(2);
  const same=treatment(next)===treatment(row);
  const rate=[...row.text.trim()].length*fps/hold;
  return {proposal:same?null:next,message:[
    same?'This matches your line.':treatment(next)+'.',
    seconds+' s still.',...notes,rate>20?'A quick read. Compare with Still.':''
  ].filter(Boolean).join(' ')};
}
