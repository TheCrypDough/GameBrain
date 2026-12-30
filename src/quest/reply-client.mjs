import {portrait} from './portrait.mjs';
import {faceKey,replies,response,moods,spoken,replyLimit} from './replies.mjs';
import {names} from './track.mjs';

export function directReply(q,d,cast,changed){
  const panel=q('direct'),moment=q('cue'),actor=q('try-name'),line=q('try-line'),note=q('qualification');
  const face=q('expression'),words=q('spoken'),reset=q('natural'),again=q('replay-face');
  const perform=portrait(q('try-face'),cast);
  function update(replay=false){
    if(!panel.open)return;
    const cue=moment.value,[,,key,fallback]=replies[cue];
    const {words:text,role,face:look}=response(d,cue);
    const automatic=spoken.includes(key);
    const use=d[key]??'';
    if(words.value!==use)words.value=use;
    words.maxLength=automatic?replyLimit:names[key][1];
    words.placeholder=automatic?'Leave blank for the game line':'Write the line';
    face.options[0].textContent='Automatic · '+moods[fallback];
    face.value=d[faceKey(cue)]??'';
    reset.hidden=!automatic;reset.disabled=!use;
    actor.textContent=d[role];
    line.textContent=text||'Write the line below.';
    again.disabled=look==='still';
    const hint={
      welcome:d.favor===1?'An envoy recruits without a gift.':'To play this moment, set Gift to recruit to 1 and choose the envoy.',
      invite:'The preview uses the maker. Cost for '+d.maker+' · '+d.favor+' '+d.supply+'. For '+d.envoy+' · '+(d.favor-1)+'. A custom line puts the cost on the Recruit button.',
      first:'After “'+d.first+'” · '+d.town,
      second:'After “'+d.second+'” · '+d.town,
      relic:'Visit '+d.town+' with '+d.item+' before deciding.',
      joined:'Speak to '+d.ally+' after recruiting them.'
    };
    note.textContent=hint[cue]??(automatic?'Leave the line empty to follow world edits.':'This also edits the line under People & choices.');
    perform(d,cue,replay);
  }
  face.onchange=()=>{
    const key=faceKey(moment.value);
    if(face.value)d[key]=face.value;else delete d[key];
    changed();
  };
  words.oninput=()=>{
    const key=replies[moment.value][2];
    if(spoken.includes(key)&&!words.value)delete d[key];
    else d[key]=words.value;
    changed(key);
  };
  reset.onclick=()=>{
    const key=replies[moment.value][2];
    if(!spoken.includes(key))return;
    delete d[key];changed();words.focus();
  };
  again.onclick=()=>update(true);
  panel.ontoggle=()=>{if(panel.open)update();else perform(d,'');};
  moment.onchange=()=>update(true);
  return update;
}
