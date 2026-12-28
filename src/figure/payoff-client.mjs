import {sameChoice,proposedFields,payoffBrief} from './payoff-roles.mjs';
const element=(tag,text)=>{
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  return n;
};
function button(text,handle,marker){
  const b=element('button',text);
  b.type='button';b.onclick=handle;b.dataset.bfAction=marker;
  return b;
}
function section(title){
  const node=element('details');
  node.append(element('summary',title));return node;
}

export function writers({base,file,memories,team,credits,save,source,lock,leave,edited,directions,mark}){
  const directionsByTarget=new Map(directions.map(row=>[row.target,row]));
  function notes(){
    return [...directionsByTarget.values()].filter(item=>item.note&&memories.some(m=>sameChoice(item,m)));
  }
  function moveNote(draft,fresh){
    const row=directionsByTarget.get(draft.target);
    if(!row)return;
    directionsByTarget.delete(draft.target);
    if(fresh)directionsByTarget.set(fresh.target,{target:fresh.target,from:fresh.from,side:fresh.side,note:row.note});
  }
  let last,writing=false,token,stamp,replyIndex=0;
  function prune(){
    credits=credits.filter(row=>memories.some(item=>sameChoice(item,row)&&item[row.key]===row.word));
    const host=save.querySelector('[data-bf-credits]');
    host.replaceChildren();
    if(!credits.length)return;
    const info=section('Writing credits · '+credits.length);
    for(const item of credits){
      const line=element('p',file.get(item.target).settings.name+' · '+item.title+' · ');
      const link=element('a',item.held?'Your decision':item.name);
      link.href=base+'/workspace/'+item.id;link.target='_blank';link.rel='noopener';
      line.append(link);info.append(line);
    }
    host.append(info);
  }
  function reset(){
    last=null;prune();
    document.querySelectorAll('[data-bf-action=undo]').forEach(b=>b.disabled=true);
  }
  function receipt(){return credits.map(({id,mission,task,key})=>({id,mission,task,key}));}
  function invite(draft){
    const {target,from,side}=draft;
    const host=section('Bring in the writing team');
    const label=element('label','Optional direction');
    const note=element('input');
    note.value=directionsByTarget.get(target)?.note??'';
    note.maxLength=85;note.placeholder='Make the cost feel personal.';
    label.append(note);
    const preview=element('p');
    preview.className='bf-brief';
    const update=()=>{
      directionsByTarget.set(target,{target,from,side,note:note.value});
      preview.textContent=payoffBrief(file.get(from).settings,side,file.get(target).settings,note.value);
    };
    note.oninput=()=>{mark();update();};update();
    const why=element('p','The story team checks motive, consequences and continuity. Review this brief and your recipients before sending it. The film draft and alternate lines stay private.');
    const message=element('p');message.setAttribute('role','status');
    const ask=button('Prepare discussion →',async()=>{
      if(writing)return;
      const body={...source(),credits:receipt(),target};
      const changed=JSON.stringify(body);
      if(stamp!==changed){stamp=changed;token=crypto.randomUUID();}
      if(!lock(true))return;
      writing=true;
      message.textContent='Preparing the discussion…';
      try{
        const response=await fetch(location.pathname+'?crew=prepare',{method:'POST',redirect:'error',
          headers:{accept:'application/json'},body:new URLSearchParams({data:JSON.stringify({...body,request:token})})});
        if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Sign in and reopen this project.');
        const answer=await response.json();
        if(!response.ok||!answer.id)throw Error(answer.error??'Check the scene links first.');
        leave(base+'/workspace/'+encodeURIComponent(answer.id));
      }catch(e){
        message.textContent=e.message;writing=false;lock(false);ask.focus();
      }
    },'invite');
    host.append(label,preview,why,ask,message);
    return host;
  }
  function review(draft,fields){
    const host=element('article');
    host.className='bf-writers';host.id='story-replies';
    const link=element('a','Open discussion '+team.version+' →');
    link.href=base+'/workspace/'+team.id;
    host.append(link);
    const group=team.groups[replyIndex];
    if(!group){
      host.append(element('p','This is your saved draft. Start the assignments from the discussion, then return here to compare lines.'));
      return host;
    }
    if(team.groups.length>1){
      const select=element('select');
      select.setAttribute('aria-label','Writing discussion');
      team.groups.forEach((_,i)=>select.append(new Option(i?'Earlier discussion · '+i:'Latest discussion',String(i))));
      select.value=String(replyIndex);
      select.onchange=()=>{
        replyIndex=Number(select.value);reset();
        host.replaceWith(review(draft,fields));
      };
      host.append(select);
    }
    const lines=group.items.filter(item=>proposedFields.includes(item.key));
    const reasoning=section('How the team got here');
    for(const item of group.items.filter(item=>!lines.includes(item))){
      reasoning.append(element('strong',item.held?'Your decision':item.name),element('p',item.title+' · '+item.word));
    }
    const note=element('p');note.setAttribute('role','status');
    const inputs=()=>fields.querySelectorAll('[data-bf-line]');
    const refresh=()=>{
      for(const input of inputs())input.value=draft[input.dataset.bfLine];
      prune();edited();
    };
    const undo=button('Undo last try',()=>{
      if(!last)return;
      Object.assign(draft,last.draft);
      credits=last.credits;
      last=null;undo.disabled=true;
      refresh();note.textContent='Earlier wording restored.';
    },'undo');
    undo.disabled=true;
    function apply(items){
      last={draft:{...draft},credits:[...credits]};
      for(const item of items){
        credits=credits.filter(row=>row.target!==draft.target||row.key!==item.key);
        credits.push({...item,...team.decision});
        draft[item.key]=item.word;
      }
      refresh();undo.disabled=false;
      note.textContent='Try both routes. Edit any field to make it your own.';
    }
    const caution=group.items.find(item=>item.key==='watch');
    if(caution)host.append(element('p','Continuity check · '+caution.word));
    if(lines.length){
      const controls=element('div');controls.className='ip-files';
      const all=button('Try proposed lines',()=>apply(lines),'apply');
      all.className='ip-main';controls.append(all,undo);host.append(controls,note);
      for(const item of lines){
        const source=item.held?'Your decision':item.name;
        host.append(element('strong',source+' · '+item.title),element('p',item.word),
          button('Try '+item.title.toLowerCase(),()=>apply([item]),item.key));
      }
    }else host.append(element('p','No alternate lines yet. Check the saved notes below.'));
    if(reasoning.childElementCount>1)host.append(reasoning);
    return host;
  }
  function paint(fields,draft){
    if(sameChoice(team?.decision,draft))fields.prepend(review(draft,fields));
    fields.append(invite(draft));
  }
  return {paint,receipt,reset,notes,moveNote};
}
