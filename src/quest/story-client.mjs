import {initial,readLevel} from './track.mjs';
import {rehearse} from './rehearse.mjs';

const fields=['first','second','aLine','bLine','echoA','echoB'];
const label=item=>item.title+' · v'+item.version;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function add(box,tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  node.dir='auto';box.append(node);
  return node;
}

function compare(box,data,{lines},origin,choices,describe){
  box.replaceChildren();
  const c=lines.interlude;
  function column(title,items){
    const col=document.createElement('section');
    add(col,'h4',title);
    for(const [name,after,before,key] of items){
      add(col,'b',name);
      const proposed=add(col,'p',after);
      let oldLine;
      if(before!==undefined&&before!==after){
        oldLine=add(col,'p','Currently · '+before);
        oldLine.className='qr-old';
      }
      if(key&&before!==after){
        const label=document.createElement('label'),check=document.createElement('input');
        label.className='qr-check';
        check.type='checkbox';check.dataset.qKeep=key;
        const last=choices.get(key);
        // Keep local rewrites by default. An explicit choice remains valid
        // while the creator is still comparing the same pair of lines.
        check.checked=last?.before===before?last.keep:before!==(origin?origin.lines[key]:initial[key]);
        check.setAttribute('aria-label','Keep my line · '+title+' · '+name);
        function showChoice(){
          proposed.classList.toggle('qr-replaced',check.checked);
          proposed.classList.toggle('qr-selected',!check.checked);
          oldLine.classList.toggle('qr-retained',check.checked);
          oldLine.classList.toggle('qr-selected',check.checked);
          oldLine.textContent=(check.checked?'Keeping · ':'Currently · ')+before;
        }
        showChoice();
        check.onchange=()=>{
          choices.set(key,{before,keep:check.checked});
          showChoice();describe();
        };
        label.append(check,'Keep my line');col.append(label);
      }
    }
    box.append(col);
  }
  const old=data.interlude;
  column('Before the choice',[
    ['Opening',c.opening,old?.opening],['Clue',c.clue,old?.clue],
    ['Spoken line',c.line,old?.line],['After Skip',c.reminder,old?.reminder],['Returning clue',c.echo,old?.echo]
  ]);
  for(const [which,action,reply,keeper,exit] of [
    ['First path','first','replyA','aLine','echoA'],['Second path','second','replyB','bLine','echoB']
  ])column(which,[
    ['Player chooses',lines[action],data[action],action],['Reaction',c[reply],old?.[reply]],
    ['Back at '+data.town,lines[keeper],data[keeper],keeper],['Across '+data.gate,lines[exit],data[exit],exit]
  ]);
}

export function storyDesk({root,q,data,game,team,sync}){
  const start=JSON.parse(q('source').dataset.qSource),items=[];
  const choices=new Map();
  let origin=start.origin,preview=start.proposed,cursor='start',undo;
  const select=q('picker'),find=q('find'),notice=q('notice');
  const pin=()=>origin?.pin??null;
  const sourceChanged=()=>!same(pin(),start.origin?.pin??null);
  const matches=()=>origin&&fields.every(k=>data[k]===origin.lines[k]);
  function describe(){
    const kept=q('content').querySelectorAll('[data-q-keep]:checked').length;
    const changed=q('content').querySelectorAll('[data-q-keep]:not(:checked)').length;
    const count=n=>n===1?'1 line':n+' lines';
    const parts=[kept?'Keep '+count(kept)+' from the quest':'',changed?'Use '+count(changed)+' from the take':''];
    q('result').textContent=parts.filter(Boolean).join(' · ')||'Both paths already match this take.';
  }
  function update(){
    q('tower').textContent=data.tower;
    q('active').hidden=!data.interlude;
    q('origin-label').textContent=origin?(matches()?'From ':'Adapted from ')+label(origin):data.interlude?'From a quest file':'Bring in a scene';
    if(data.interlude){
      q('adapted').textContent=origin?(matches()?'Both paths match the take':'Choices or consequences adapted here'):'Opening from an imported quest';
      const ref=q('origin');
      ref.replaceChildren();
      if(origin){
        const link=add(ref,'a',label(origin)+' ↗');
        link.href=root.dataset.project+'/story-lab/'+origin.pin.take+'#review';
        link.target='_blank';link.rel='noopener';
        ref.append(origin.latest?' · Kept with this quest.':' · Earlier approval. Check the source before sharing. This quest keeps its own copy.');
      }else ref.textContent='No private Story Lab link travels with a quest file.';
    }
    q('newer').hidden=!origin?.newer;
    if(origin?.newer)q('newer').textContent=origin.pin.take===origin.newer.pin.take?
      'Compare the new approval':'Compare with take '+origin.newer.version;
    if(data.interlude&&origin?.passage){
      const {revision,decision,start,end}=origin.passage;
      q('origin').append(' ');
      const chapter=add(q('origin'),'a','Follow this passage ↗');
      chapter.href=root.dataset.project+'/manuscript/'+revision+'/progress?'+new URLSearchParams({decision,start,end});
      chapter.target='_blank';chapter.rel='noopener';
    }
    if(undo&&(!same(undo.after,data)||!same(undo.creditsAfter,team.selected())))undo=null;
    q('undo-story').hidden=!undo;
    q('diff').hidden=!preview;
    if(!preview)return;
    const c=preview.lines.interlude;
    q('candidate').textContent=label(preview);
    q('timing').textContent='The camera moves in on '+data.tower+'. Clue at frame '+c.reveal+' · control at '+c.handoff+
      ' ('+(c.handoff/24).toFixed(1)+' s at 24 fps).';
    compare(q('content'),data,preview,origin,choices,describe);
    describe();
    q('offer-line').textContent=q('offer').checked?'Replaces “'+data.offer+'”':'Keep “'+data.offer+'”';
  }
  function present(value){
    choices.clear();preview=value;
    q('offer').checked=data.offer===initial.offer;
    notice.textContent='';
    update();
  }
  function remember(){
    undo={before:structuredClone(data),origin,credits:team.selected()};
  }
  function finish(message){
    preview=null;
    select.value='';
    team.changed();
    undo.after=structuredClone(data);
    undo.creditsAfter=team.selected();
    sync();
    notice.textContent=message;
    (data.interlude?q('play-cut'):q('undo-story')).focus();
  }
  find.onclick=async()=>{
    if(find.disabled||!cursor)return;
    find.disabled=true;
    try{
      const response=await fetch(root.dataset.project+'/levels?questStories='+cursor,
        {headers:{accept:'application/json'},redirect:'error'});
      if(!response.ok)throw new Error();
      const result=await response.json();
      cursor=result.before;
      for(const item of result.items){
        if(items.some(v=>same(v.pin,item.pin)))continue;
        select.add(new Option(label(item),String(items.push(item)-1)));
      }
      q('picks').hidden=!items.length;
      find.hidden=!cursor;
      find.textContent='Load older scenes';
      if(items.length)select.focus();
      else notice.textContent='No current approvals here. Check older scenes or approve a take in Story Lab.';
    }catch{notice.textContent='Could not load the scenes. Check the Studio connection and try again.';}
    finally{find.disabled=false;}
  };
  select.onchange=()=>present(select.value===''?null:items[Number(select.value)]);
  q('newer').onclick=()=>{
    if(!origin?.newer)return;
    select.value='';present(origin.newer);
    q('candidate').tabIndex=-1;q('candidate').focus();
  };
  q('offer').onchange=update;
  q('cancel').onclick=()=>{
    select.value='';present(null);(find.hidden?select:find).focus();
  };
  q('use').onclick=()=>{
    if(!preview)return;
    remember();
    const kept=Array.from(q('content').querySelectorAll('[data-q-keep]:checked'),el=>el.dataset.qKeep);
    const before=Object.fromEntries(kept.map(k=>[k,data[k]]));
    const citation=origin?.passage;
    const linked=origin?.newer===preview||same(origin?.pin,preview.pin);
    origin=linked&&citation?{...preview,passage:citation}:preview;
    Object.assign(data,structuredClone(preview.lines),before);
    if(q('offer').checked)data.offer=data.interlude.opening;
    team.protect?.([...fields,...(q('offer').checked?['offer']:[])]);
    finish('Both paths are in your draft. Try the opening, then save this quest to keep them.');
  };
  q('drop').onclick=()=>{
    remember();
    origin=null;
    delete data.interlude;
    finish('Opening and reactions removed. The quest still has your actions, keeper lines and endings.');
  };
  q('undo-story').onclick=()=>{
    if(!undo)return;
    origin=undo.origin;preview=null;select.value='';
    delete data.interlude;
    Object.assign(data,undo.before);
    team.changed(undo.credits,false);
    undo=null;
    notice.textContent='Previous quest restored.';
    sync();
  };
  q('play-cut').onclick=()=>{
    try{
      const turns=rehearse(readLevel(data),'maker','first','decline').map(r=>r.key);
      game.resume(turns.slice(0,turns.indexOf('first')));
      game.watch();
    }catch(e){notice.textContent=e.message;}
  };
  select.add(new Option('Choose a take',''));
  if(location.hash==='#quest-opening')q('source').open=true;
  present(preview);
  return {pin,sourceChanged,update,imported(){
    origin=preview=undo=null;
    select.value='';notice.textContent='';
  }};
}
