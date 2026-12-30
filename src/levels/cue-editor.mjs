import {priceHint,response,singleLine} from '../quest/replies.mjs';
import {replyBooth} from '../quest/reply-booth.mjs';
import {castRoom} from '../quest/cast-room.mjs';
import {actionMonitor} from './cue-player.mjs';
import {lineMotion} from '../figure/stage-voice.mjs';

const key=rows=>JSON.stringify(rows.map(r=>[r.event,r.version,r.caption]));

export function editSounds(root,changed,game,pause){
  const data=root.querySelector('[data-lv-sounds]');
  if(!data)return null;
  const initial=JSON.parse(data.dataset.lvSounds);
  data.remove();
  const get=id=>root.querySelector('[data-cue-'+id+']');
  const events=get('event'),choice=get('choice'),text=get('text'),preview=get('preview'),reload=get('reload');
  const titles=new Map([...events.options].map(o=>[o.value,o.textContent]));
  const assigned=new Map(initial.cues.map(c=>[c.event,c]));
  const dub=root.querySelector('[data-q-dub]');
  const q=id=>root.querySelector('[data-q-'+id+']');
  const reply=()=>'say-'+q('cue').value;
  const isLine=event=>event.startsWith('say-');
  // Compare the words, including both possible class prices. The original
  // recording stays available during an undo but cannot slip into a new save.
  const script=event=>JSON.stringify(['maker','envoy'].map(hero=>
    response(game,event.slice(4),hero).words.trim()));
  const originals=new Map(initial.cues.filter(r=>isLine(r.event)).map(r=>[r.event,script(r.event)]));
  const stale=new Set();
  const rows=()=>[...assigned.values()].filter(row=>!stale.has(row.event)).sort((a,b)=>a.event<b.event?-1:1);
  const original=key(rows());
  const requested=location.hash.startsWith('#action-sounds/')?location.hash.split('/')[1]:null;
  const apply=get('assign');
  let bank=new Map();
  const feedback=value=>{
    get('hint').textContent=value;
    if(dub)q('dub-hint').textContent=stale.has(reply())?'The words changed. This recording is muted and will be omitted on save.':value;
  };
  const monitor=actionMonitor(root,async id=>{
    const file=bank.get(id);
    if(!file?.url||file.size>5760044)throw new Error('Sound missing');
    const response=await fetch(file.url,{redirect:'error'});
    if(!response.ok||Number(response.headers.get('content-length'))!==file.size)throw new Error('Check the mix.');
    return response.arrayBuffer();
  },feedback,(id,bytes)=>lineMotion(bytes,bank.get(id)?.timing));
  function recording(){
    if(!dub)return;
    const line=assigned.get(reply());
    q('mix').value=line?.version??'';
    const source=bank.get(line?.version)?.source;
    if(q('source-note')){
      q('source-note').hidden=!source;
      q('source-note').textContent=source?'From '+source.title+' · '+(source.start/48000).toFixed(2)+'–'+(source.end/48000).toFixed(2)+' s. Open the project voice to adjust the selection.':'';
    }
    q('audition').disabled=!bank.get(line?.version)?.url;
    q('match').hidden=!stale.has(reply())||!singleLine(game,q('cue').value);
    const warning=get('stale');
    warning.hidden=!stale.size;
    warning.textContent=stale.size?'Changed dialogue · recordings omitted on save for '+[...stale].map(k=>titles.get(k)).join(', ')+'. Review under Direct a reply.':'';
  }
  function display(){
    recording();
    const row=assigned.get(events.value);
    choice.value=row?.version??'';
    text.value=row?.caption??'';
    text.placeholder=titles.get(events.value);
    text.disabled=!row;preview.disabled=!bank.get(row?.version)?.url;
    apply.hidden=!bank.get(requested)?.url||row?.version===requested;
    if(!apply.hidden)apply.textContent='Use '+bank.get(requested).title+' for '+titles.get(events.value);
    get('count').textContent=rows().length?' · '+rows().length+' assigned':' · Set a sound on a move or choice';
    for(const option of events.options)option.textContent=(assigned.has(option.value)?'✓ ':'')+titles.get(option.value);
    const missing=rows().filter(r=>!bank.get(r.version)?.url).map(r=>titles.get(r.event));
    feedback(missing.length?'Replace or restore missing sounds for '+missing.join(', ')+'.':
      !bank.size?'Pin a stereo mix, then refresh this list.':'');
  }
  function update(){
    root.toggleAttribute('data-sounds-changed',key(rows())!==original);
    monitor.assign(rows().map(r=>({event:r.event,clip:r.version,caption:r.caption||titles.get(r.event)})));
  }
  function catalog(list){
    bank=new Map(list.map(v=>[v.id,v]));
    for(const {version} of assigned.values())if(!bank.has(version))bank.set(version,{id:version,title:'Missing pin · '+version.slice(0,6)});
    choice.options.length=1;
    if(dub)q('mix').replaceChildren(new Option('No recording',''));
    for(const v of bank.values()){
      const option=new Option(v.title,v.id);option.disabled=!v.url;choice.add(option);
      if(dub)q('mix').add(option.cloneNode(true));
    }
    display();update();
  }
  async function refresh(){
    const res=await fetch(root.dataset.project+'/levels?mixes=1',{headers:{accept:'application/json'},redirect:'error'});
    if(!res.ok)throw new Error();
    catalog((await res.json()).catalog);
  }
  function commit(){
    const event=events.value,version=choice.value;
    // Include muted assignments. Restoring their words can revive them at any time.
    const other=[...assigned.values()].filter(r=>r.event!==event);
    if(version){
      if(isLine(event)&&!singleLine(game,event.slice(4))){display();feedback(priceHint);return;}
      const ids=new Set([...other.map(r=>r.version),version]);
      const total=[...ids].reduce((n,id)=>n+(bank.get(id)?.size??44)-44,0);
      if((!isLine(event)&&other.filter(row=>!isLine(row.event)).length>=8)||total>5760000){
        display();feedback('Use up to 8 actions and 30 seconds of unique mixes. Clear one or reuse a shorter sound.');return;
      }
      if(isLine(event))originals.set(event,script(event));
      assigned.set(event,{event,version,caption:text.value.trim()});
    }else{assigned.delete(event);originals.delete(event);}
    stale.delete(event);
    display();update();changed();
  }
  if(dub){
    dub.hidden=false;
    const link=()=>{
      events.value=reply();display();
    };
    if(q('company'))castRoom({root,q,game,pause,monitor,feedback,
      has:key=>assigned.has('say-'+key),
      remaining(keys){
        const skip=new Set(keys.map(k=>'say-'+k));
        const ids=new Set([...assigned.values()].filter(r=>!skip.has(r.event)).map(r=>r.version));
        return 5760000-[...ids].reduce((n,id)=>n+(bank.get(id)?.size??44)-44,0);
      },
      async place(lines,same){
        await refresh();
        if(!same()||lines.some(l=>!bank.get(l.version)?.url))return false;
        const total=lines.reduce((n,l)=>n+bank.get(l.version).size-44,0);
        if(total>this.remaining(lines.map(l=>l.key)))return false;
        for(const {key,version} of lines){
          const event='say-'+key,caption=assigned.get(event)?.caption??'';
          originals.set(event,script(event));assigned.set(event,{event,version,caption});stale.delete(event);
        }
        display();update();changed();
        return true;
      }
    });
    replyBooth({root,q,game,monitor,feedback,pause,
      origin:()=>bank.get(assigned.get(reply())?.version)?.source,
      budget(){
        const ids=new Set([...assigned.values()].filter(r=>r.event!==reply()).map(r=>r.version));
        const reserved=[...ids].reduce((n,id)=>n+(bank.get(id)?.size??44)-44,0);
        return Math.max(0,(5760000-reserved)/4);
      },
      async assign(version,same){
        await refresh();
        if(!bank.get(version)?.url||!same())return false;
        link();choice.value=version;commit();
        return assigned.get(reply())?.version===version&&!stale.has(reply());
      }
    });
    q('cue').addEventListener('change',()=>{monitor.endRehearsal();link();});
    q('direct').addEventListener('toggle',()=>{if(!q('direct').open)monitor.endRehearsal();});
    q('preview-reply').addEventListener('click',monitor.endRehearsal);
    q('mix').onchange=()=>{
      const version=q('mix').value;
      link();choice.value=version;commit();
    };
    q('match').onclick=()=>{link();commit();};
    q('audio').onclick=()=>{
      link();get('edit').open=true;
      choice.focus({preventScroll:true});
      get('edit').scrollIntoView({block:'center'});
    };
    q('audition').onclick=()=>{
      link();
      if(choice.value)void monitor.preview(choice.value,reply());
    };
    root.addEventListener('gb-quest-words',()=>{
      monitor.endRehearsal();
      let dirty=false;
      for(const [event,old] of originals){
        const mismatch=script(event)!==old||!singleLine(game,event.slice(4));
        if(mismatch===stale.has(event))continue;
        if(mismatch)stale.add(event);else stale.delete(event);
        dirty=true;
      }
      if(dirty){display();update();changed();}else recording();
    });
  }
  events.onchange=display;
  choice.onchange=commit;
  apply.onclick=()=>{
    if(!bank.get(requested)?.url)return;
    choice.value=requested;commit();
    if(apply.hidden)text.focus();
  };
  text.oninput=()=>{
    const row=assigned.get(events.value);
    if(row){row.caption=text.value.trim();update();changed();}
  };
  preview.onclick=()=>void monitor.preview(choice.value);
  reload.onclick=async()=>{
    reload.disabled=true;
    try{
      await refresh();
    }catch{feedback('Could not refresh sounds. Your selections are unchanged.');}
    finally{reload.disabled=false;}
  };
  if(initial.cues.length)events.value=initial.cues[0].event;
  catalog(initial.catalog);
  if(location.hash.startsWith('#action-sounds')){
    get('edit').open=true;
    requestAnimationFrame(()=>get('edit').scrollIntoView({block:'center'}));
  }
  return rows;
}
