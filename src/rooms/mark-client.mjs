import {drawInk,pen} from './ink.mjs';
import {subjects,describeView,region} from './mark.mjs';

export function annotations({root,$,canvas,ctx,marks,revision,paint,view,restore}){
  const holder=$('marks'),selector=$('previous'),button=$('pen'),status=$('ink-status');
  const palette=$('palette'),review=$('annotation'),note=$('direction'),topic=$('topic');
  const save=$('save-mark'),undo=$('undo-line'),plate=$('plate');
  const controls=root.querySelectorAll('[data-show],[data-split],[data-comparison-angle],[data-frame-number],[data-tint],form button');
  let draft=null,current=null,busy=false,ready=false;

  function sync(){
    button.hidden=!!draft;
    button.disabled=!ready||marks.length>=48;
    selector.parentElement.hidden=!marks.length||!!draft;
    palette.hidden=!draft;review.hidden=!current;
    plate.disabled=!ready;
    for(const el of controls)el.disabled=!!draft;
    save.disabled=busy||!ink.lines.length||ink.busy;
    undo.disabled=save.disabled;
    note.disabled=topic.disabled=$('discard').disabled=busy;
  }
  const ink=pen(canvas,(_lines,_moving,text)=>{
    if(draft){status.textContent=text;sync();paint();}
  });
  function options(){
    selector.length=1;
    marks.forEach(({id,record:r},i)=>{
      selector.add(new Option('#'+(marks.length-i)+' · '+subjects[r.topic]+' · '+describeView(r),id));
    });
    selector.value=current?.id||'';
  }
  function updateLink(){
    const hash=current?'#mark-'+current.id:'';
    if(hash||location.hash.startsWith('#mark-'))history.replaceState(history.state,'',location.pathname+location.search+hash);
  }
  function follow(mark){
    current=mark;
    selector.value=mark?.id||'';
    status.textContent='';
    if(mark){
      const r=mark.record;
      $('description').textContent='v'+revision+' · '+subjects[r.topic]+' · '+region(r)+' · '+describeView(r);
      $('comment').textContent=r.note;
      $('mark-crew').href=holder.dataset.canvas+'?studioWork=markup.'+mark.id;
      ready=false;
      restore(r);
    }else{
      $('comment').textContent='';
      $('mark-crew').removeAttribute('href');
      if(ready)paint();
    }
    sync();
    updateLink();
  }
  function pending(reason=''){
    ready=false;
    if(current)follow(null);
    if(!draft)status.textContent=reason;
    sync();
  }
  function painted(){
    ready=true;
    sync();
  }
  function overlay(){
    if(draft)drawInk(ctx,ink.lines,ink.cursor);
    else if(current)drawInk(ctx,current.record.strokes);
  }
  function leaving(e){
    if(!draft||!ink.lines.length&&!note.value)return;
    e.preventDefault();e.returnValue=true;
  }
  function finish(){
    busy=false;draft=null;ink.edit(false,true);
    note.value='';
    window.removeEventListener('beforeunload',leaving);
  }
  button.onclick=()=>{
    if(!ready||draft)return;
    draft=view();follow(null);
    status.textContent='';
    note.value='';topic.value=draft.mode==='plan'?'clearance':'framing';
    ink.edit(true,true);sync();paint();
    window.addEventListener('beforeunload',leaving);
    canvas.focus({preventScroll:true});
  };
  undo.onclick=()=>ink.undo();
  $('discard').onclick=()=>{
    if(busy)return;
    finish();follow(null);button.focus({preventScroll:true});
  };
  selector.onchange=()=>follow(marks.find(m=>m.id===selector.value));
  $('unmark').onclick=()=>{follow(null);button.focus({preventScroll:true});};
  save.onclick=async()=>{
    if(!draft||busy||ink.busy||!ink.lines.length)return;
    const record={...draft,note:note.value,topic:topic.value,strokes:ink.lines};
    busy=true;ink.edit(false);sync();
    status.textContent='Saving to this comparison…';
    try{
      const res=await fetch(holder.dataset.action,{method:'POST',body:new URLSearchParams({record:JSON.stringify(record)})});
      if(!res.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in again before saving.');
      const item=await res.json();
      if(!res.ok)throw new Error(item.error||'Check the marked view.');
      finish();
      if(!marks.some(m=>m.id===item.id))marks.unshift(item);
      options();follow(item);
      status.textContent='Saved to v'+revision+'. The width decision is unchanged.';
      $('mark-crew').focus({preventScroll:true});
    }catch(error){
      busy=false;ink.edit(true);sync();
      status.textContent=error instanceof TypeError?'The connection stopped. Your drawing is still here.':error.message;
    }
  };
  plate.onclick=()=>{
    if(!ready||!current)return;
    const label='v'+revision+' · '+describeView(current.record)+' · '+subjects[current.record.topic];
    const file=document.createElement('canvas');
    file.width=canvas.width;file.height=canvas.height+54;
    const pen=file.getContext('2d');
    pen.fillStyle='#10232b';pen.fillRect(0,0,file.width,file.height);pen.drawImage(canvas,0,0);
    pen.fillStyle='#ffedc0';pen.font='600 23px system-ui';pen.fillText(label,18,file.height-18,file.width-36);
    file.toBlob(blob=>{
      if(!blob){status.textContent='This browser could not make the PNG.';return;}
      const link=document.createElement('a');
      link.href=URL.createObjectURL(blob);link.download='marked-view-v'+revision+'.png';link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
  };
  options();sync();
  const pinned=marks.find(m=>location.hash==='#mark-'+m.id);
  if(pinned)follow(pinned);
  else if(location.hash.startsWith('#mark-'))status.textContent='This drawing is not part of this comparison.';
  return {pending,painted,overlay};
}
