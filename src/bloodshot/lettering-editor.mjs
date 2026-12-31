import {captionRange,atFrame,checkCards,letterBox,paintWords} from './lettering.mjs';
import {titleOutput} from './lettering-output.mjs';
import {pictureFrame} from './follow-window.mjs';

export function lettering(dialog,form){
  const get=k=>dialog.querySelector('[data-bt-'+k+']');
  const video=get('video'),canvas=get('picture'),frame=get('frame'),play=get('play');
  const track=get('track'),pick=get('pick'),words=get('words'),bring=get('bring');
  const status=get('status'),note=get('fit'),ctx=canvas.getContext('2d',{alpha:false});
  const output=titleOutput(get,snapshot);
  const drafts=new Map();
  let take,cards,selected,head,previous,playing,job;
  const name=card=>'f'+(card.first+take.start)+'–'+(card.until-1+take.start);

  function paint(){
    if(!take||video.readyState<2||video.seeking)return;
    ctx.drawImage(video,0,0);
    const active=atFrame(cards,head);
    canvas.setAttribute('aria-label',active?.text.trim()||'Preview without text');
    if(active?.text.trim()){
      try{
        checkCards([active],take.frames);
        paintWords(ctx,letterBox(ctx,active,canvas.width,canvas.height));
      }catch{/* The editor describes any text that cannot fit. */}
    }
  }
  function position(i){
    head=Math.min(take.frames-1,Math.max(0,i));
    frame.value=String(head);
    const clock='f'+(take.start+head)+' · '+(head/take.fps).toFixed(2)+' s';
    get('clock').textContent=clock;
    frame.setAttribute('aria-valuetext',clock);
    paint();
  }
  function pause(){
    playing=null;
    video.pause();
    play.textContent='Play';
  }
  function seek(i){
    pause();
    video.currentTime=(i+.2)/take.fps;
    position(i);
  }
  function redraw(){
    const pen=track.getContext('2d'),scale=track.width/take.frames;
    pen.clearRect(0,0,track.width,track.height);
    pick.replaceChildren();
    for(const [i,c] of cards.entries()){
      const label=c.text.trim().replace(/\s+/gu,' ')||'New line';
      pick.add(new Option((i+1)+' · '+name(c)+' · '+label.slice(0,42),String(i)));
      pen.fillStyle=i===selected?'#ffcc78':'#99dfce';
      pen.fillRect(c.first*scale,0,Math.max(1,(c.until-c.first)*scale-1),12);
    }
    const row=cards[selected];
    get('fields').hidden=!row;
    pick.disabled=!row;
    if(row){
      pick.value=String(selected);
      get('length').textContent=name(row)+' · '+((row.until-row.first)/take.fps).toFixed(2)+' s';
      note.textContent='';
      if(row.text.trim()){
        try{
          checkCards([row],take.frames);
          const box=letterBox(ctx,row,canvas.width,canvas.height);
          const speed=[...row.text.trim()].length*take.fps/(row.until-row.first);
          note.textContent=box.size+' px · '+(box.lines.length===1?'1 line':'2 lines')+
            (speed>20?' · Quick read. Try less text or more time.':'');
        }catch(error){note.textContent=error.message;}
      }
    }else pick.add(new Option('Add a line at the playhead',''));
    get('undo').hidden=!previous;
    paint();
  }
  function select(i,jump=true){
    selected=i;
    const row=cards[i];
    words.value=row?.text??'';
    get('style').value=row?.style??'clear';
    get('place').value=row?.place??'low';
    if(row&&jump)seek(row.first);
    redraw();
  }
  function remember(){
    previous={items:structuredClone(cards),selected};
  }
  function change(){
    output.clear();
    status.textContent='';
    drafts.set(take.key,cards);
  }
  function add(initial=false){
    pause();
    if(cards.length===1&&!cards[0].text.trim())cards=[];
    if(atFrame(cards,head)){status.textContent='Move to a gap before adding another line.';return;}
    if(cards.length>=90){status.textContent='Use up to 90 lines per preview.';return;}
    if(!initial&&cards.length)remember();
    const until=Math.min(head+2*take.fps,cards.find(c=>c.first>head)?.first??take.frames);
    const row={first:head,until,text:'',place:'low',style:'clear'};
    cards.push(row);cards.sort((a,b)=>a.first-b.first);
    change();
    select(cards.indexOf(row),false);
    if(!initial)words.focus();
  }
  function touch(edge){
    pause();
    const row=cards[selected];
    const next={...row,...(edge==='in'?{first:head}:{until:head+1})};
    const a=cards[selected-1]?.until??0,b=cards[selected+1]?.first??take.frames;
    if(next.first<a||next.until>b||next.first>=next.until){
      status.textContent='Keep the start before the end and clear of other lines.';
      return;
    }
    remember();change();
    cards[selected]=next;
    redraw();
  }
  function snapshot(){
    pause();
    try{
      if(!cards.length)throw Error('Add your first title or caption.');
      checkCards(cards,take.frames);
      const {width,height}=canvas;
      if(video.readyState<1||!video.videoWidth||canvas.width!==video.videoWidth)
        throw Error('Wait for the picture to load.');
      const boxes=cards.map((card,i)=>{
        try{return {first:card.first,until:card.until,...letterBox(ctx,card,width,height)};}
        catch(error){select(i);throw Error('Line '+(i+1)+' · '+error.message);}
      });
      return {...take,width,height,cards,boxes};
    }catch(error){get('report').textContent=error.message;}
  }
  function tick(key){
    if(playing!==key)return;
    if(video.requestVideoFrameCallback)video.requestVideoFrameCallback((_,meta)=>{
      if(playing!==key)return;
      position(pictureFrame(meta.mediaTime,take.fps));tick(key);
    });
    else requestAnimationFrame(()=>{
      if(playing!==key)return;
      position(pictureFrame(video.currentTime,take.fps));tick(key);
    });
  }
  play.onclick=async()=>{
    if(playing){pause();return;}
    if(video.ended||head===take.frames-1)seek(0);
    const key=playing={};
    play.textContent='Pause';
    try{await video.play();tick(key);}
    catch{if(key===playing){pause();status.textContent='Try Play again.';}}
  };
  get('sound').onclick=()=>{
    video.muted=!video.muted;
    get('sound').textContent=video.muted?'Unmute':'Mute';
  };
  frame.oninput=()=>seek(Number(frame.value));
  pick.onchange=()=>select(Number(pick.value));
  get('new').onclick=()=>add();
  get('in').onclick=()=>touch('in');
  get('out').onclick=()=>touch('out');
  get('drop').onclick=()=>{
    pause();remember();change();
    cards.splice(selected,1);
    select(Math.min(selected,cards.length-1),false);
    get('undo').focus();
  };
  get('undo').onclick=()=>{
    pause();
    cards=previous.items;
    const index=previous.selected;
    previous=null;
    change();
    select(index);
    (cards.length?words:get('new')).focus();
  };
  for(const [control,key] of [[words,'text'],[get('place'),'place'],[get('style'),'style']]){
    control.oninput=()=>{
      const card=cards[selected];
      if(!card)return;
      if(key!=='text')remember();
      pause();change();
      card[key]=control.value;
      if(!(head>=card.first&&head<card.until))seek(card.first);
      redraw();
    };
  }
  if(bring)bring.onclick=async()=>{
    if(job)return;
    pause();
    const task=job=new AbortController();
    const key=JSON.stringify(cards);
    bring.disabled=true;
    status.textContent='Reading the saved caption track…';
    try{
      const res=await fetch(form.action+'?lettering=1',{method:'POST',redirect:'error',signal:task.signal,
        headers:{Accept:'application/json'},body:new URLSearchParams({stamp:form.elements.stamp.value})});
      const data=await res.json();
      if(task!==job)return;
      if(!res.ok)throw Error('Reopen this cut to load its latest captions.');
      if(JSON.stringify(cards)!==key)throw Error('Your text changed. Check it before bringing in captions.');
      const list=checkCards(captionRange(data.cues,take,data.frames),take.frames);
      if(!list.length)throw Error('No saved caption covers a frame in this preview.');
      remember();cards=list;change();select(0);
      status.textContent=list.length+' loaded · Undo restores your previous lines.';
    }catch(error){
      if(task===job)status.textContent=error.message;
    }finally{
      if(job===task){job=null;bring.disabled=false;}
    }
  };
  function close(){
    pause();
    job?.abort();job=null;
    output.clear();
    take=previous=null;
    canvas.width=300;
    canvas.height=150;
    video.removeAttribute('src');video.load();
    if(dialog.open)dialog.close();
  }
  document.querySelector('main')?.addEventListener('gamebrain:guide',()=>{if(dialog.open)pause();});
  get('close').onclick=close;
  dialog.oncancel=event=>{event.preventDefault();close();};
  video.onseeked=paint;
  video.onloadeddata=()=>{
    if(!take)return;
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
    frame.disabled=play.disabled=false;
    seek(head);redraw();
    get('pack').disabled=get('render').disabled=false;
  };
  video.onended=()=>{pause();if(take)position(take.frames-1);};
  video.onerror=()=>{if(take)status.textContent='Reopen the preview to check this movie.';};
  return {
    close,
    open({clip,url,start,end,fps,mark,mix},initial){
      const key=[form?.elements.stamp?.value,fps,start,end].join('.');
      const name='titles-f'+start+'-f'+(end-1)+(mix?'-mix-b':'');
      take={start,end,frames:end-start,fps,clip,name,key};
      if(initial){drafts.clear();drafts.set(key,initial);}
      cards=drafts.get(key)??[];
      frame.disabled=play.disabled=get('pack').disabled=get('render').disabled=true;
      frame.max=String(take.frames-1);
      track.width=take.frames*4;
      get('scope').textContent='f'+start+'–'+(end-1)+' · '+fps+' fps'+(mix?' · Mix B':'')+' · Both end frames included';
      video.muted=false;
      get('sound').textContent='Mute';
      status.textContent='';
      if(bring)bring.disabled=false;
      ctx.clearRect(0,0,canvas.width,canvas.height);
      dialog.showModal();
      dialog.scrollTop=0;
      position(Math.min(take.frames-1,mark));
      if(cards.length)select(Math.max(0,cards.indexOf(atFrame(cards,head))),false);
      else add(true);
      video.src=url;
    }
  };
}
