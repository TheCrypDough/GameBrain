import {portrait} from './portrait.mjs';
import {faceKey,replies,response,moods,spoken,replyLimit,singleLine} from './replies.mjs';
import {names} from './track.mjs';

export function directReply(q,d,cast,offers,team,changed){
  const panel=q('direct'),moment=q('cue'),actor=q('try-name'),line=q('try-line'),note=q('qualification');
  const face=q('expression'),words=q('spoken'),reset=q('natural'),again=q('replay-face');
  const perform=portrait(q('try-face'),cast);
  const proposed=q('read-team'),preview=q('preview-reply'),undo=q('undo-reply');
  // Compare a single round. Never pair a new line with an expression
  // from a different mission just because one specialist has yet to reply.
  const current=new Map(offers.filter(item=>item.mission===offers[0].mission).map(item=>[item.control,item]));
  let showing=false;
  function compare(cue){
    const speech=current.get(replies[cue][2]),look=current.get(faceKey(cue));
    proposed.hidden=!speech&&!look;
    if(proposed.hidden)return d;
    const selected=team.selected(),trial={...d};
    undo.disabled=!team.canUndo();
    for(const [slot,item] of [['line',speech],['face',look]]){
      const text=q(slot+'-by'),button=q('use-'+slot);
      text.hidden=button.hidden=!item;
      if(!item)continue;
      const by=(item.held?'You via ':'')+item.name;
      text.textContent=slot==='line'&&showing?by:by+' · '+item.text;
      text.toggleAttribute('data-q-team-name',slot==='line'&&showing);
      const kept=selected.includes(item.token);
      button.textContent=slot==='line'?(kept?'Line in use':'Try line'):(kept?'Expression in use':'Try expression');
      button.disabled=kept;
      button.onclick=()=>team.tryOne(item.token);
      if(showing)trial[item.control]=item.value;
    }
    preview.setAttribute('aria-pressed',String(showing));
    preview.textContent=showing?'Back to my take':'Preview proposal';
    return trial;
  }
  function update(replay=false,proposal=false){
    showing=proposal;
    if(!panel.open)return;
    const cue=moment.value,[,,key,fallback]=replies[cue];
    const trial=compare(cue);
    q('dub').hidden=showing||!q('mix').options.length;
    q('price').hidden=singleLine(d,cue);
    const {words:text,role,face:look}=response(trial,cue);
    const automatic=spoken.includes(key);
    const use=d[key]??'';
    if(words.value!==use)words.value=use;
    words.maxLength=automatic?replyLimit:names[key][1];
    words.placeholder=automatic?'Leave blank for the game line':'Write the line';
    face.options[0].textContent='Automatic · '+moods[fallback];
    face.value=d[faceKey(cue)]??'';
    reset.hidden=!automatic;reset.disabled=!use;
    actor.textContent=d[role]+(showing?' · Proposal':'');
    actor.toggleAttribute('data-q-proposal',showing);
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
    perform(trial,cue,replay);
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
  q('share-price').onclick=()=>{
    if(moment.value!=='invite'||singleLine(d,'invite'))return;
    words.value='Bring me a gift. I’ll show you the way.';
    words.oninput();words.focus();
  };
  preview.onclick=()=>update(true,!showing);
  undo.onclick=()=>team.undo();
  again.onclick=()=>update(true,showing);
  panel.ontoggle=()=>{if(panel.open)update();else perform(d,'');};
  moment.onchange=()=>update(true);
  return update;
}
