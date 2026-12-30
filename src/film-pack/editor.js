(() => {
  'use strict';
  const el=key=>document.getElementById('gbset-'+key);
  const data=JSON.parse(el('desk').dataset.state);
  const {entries,edit,base,options,limit}=data;
  const clips=new Map(options.map(item=>[item.source,item]));
  const film=el('film'),audio=new Audio(),form=el('form');
  let index=0,active='',steps=0,dirty=false;
  const item=()=>entries[index];
  const report=text=>el('result').textContent=text;
  const names=new Map();
  const identity=clip=>JSON.stringify([clip.title,clip.info]);
  for(const clip of options)names.set(identity(clip),(names.get(identity(clip))||0)+1);
  const display=clip=>[clip.title,clip.info,clip.language&&('CC '+clip.language),
    names.get(identity(clip))>1&&clip.id.slice(0,7)].filter(Boolean).join(' · ');
  const missing='A source is missing. Re-pin its original version or edit the set and choose a different clip.';
  const count=n=>String(n).padStart(2,'0');
  const label=ref=>ref?ref.title:'Choose a clip';
  const tag=kind=>kind==='landmark'?'Marker':kind==='sound'?'Sound and text':'No hint';

  function clear(){
    el('marker').hidden=true;
    el('step').hidden=true;
    audio.pause();
  }

  function finish(skipped){
    if(!clips.has(item().source))return;
    film.pause();
    clear();
    const cue=item().returnCue;
    const result=skipped?'Skipped':'Ended';
    el('step').hidden=false;
    report(result+' · Control returned');
    if(!cue?.label.trim())return;
    el('marker').dataset.anchor=cue.anchor||'bottom-center';
    el('marker').textContent=cue.label;
    el('marker').hidden=false;
    if(cue.kind==='sound'&&!film.muted&&film.volume>0){
      audio.volume=film.volume;
      audio.src=base+'/sound/'+encodeURIComponent(cue.sound);
      audio.play().catch(error=>{
        if(error.name!=='AbortError')report(result+' · Sound unavailable. Check the text hint.');
      });
    }
  }
  film.addEventListener('volumechange',()=>{
    audio.volume=film.volume;
    audio.muted=film.muted;
  });
  film.addEventListener('play',()=>{clear();report('Watching · '+item().event);});
  film.addEventListener('ended',()=>finish(false));
  film.addEventListener('error',()=>{
    if(film.hasAttribute('src'))report('Cannot preview this video. Check the file and browser codec.');
  });
  el('play').onclick=()=>{
    film.currentTime=0;
    film.play().catch(error=>{if(error.name!=='AbortError')report('Press Play in the video to start.');});
  };
  el('skip').onclick=()=>finish(true);
  el('step').onclick=()=>{
    clear();
    report('Step '+(++steps)+' accepted after '+item().event+'.');
    el('play').focus({preventScroll:true});
  };

  function picture(){
    const source=item().source;
    const ref=clips.get(source);
    clear();
    if(active!==source){
      active=source;
      film.pause();
      film.replaceChildren();
      film.removeAttribute('src');
      if(ref){
        film.src=ref.url;
        if(ref.language){
          const track=document.createElement('track');
          track.kind='captions';
          track.srclang=ref.language;
          track.label=ref.language;
          track.src=ref.url.replace(/\/preview$/u,'/captions');
          track.default=true;
          film.append(track);
        }
      }
      film.load();
    }else{
      film.pause();
      if(ref)film.currentTime=0;
    }
    film.hidden=!ref;
    el('empty').hidden=!!ref;
    el('empty').textContent=source?missing:'Choose a clip to preview it';
    el('play').disabled=el('skip').disabled=!ref;
    report(ref?(ref.language?'CC '+ref.language+' · ':'')+'Watch to the end or skip.':'Select a clip.');
  }

  function order(){
    const list=el('list');
    const unique=new Set(entries.map(row=>row.source).filter(Boolean));
    const bytes=[...unique].reduce((sum,key)=>sum+(clips.get(key)?.size||0),0);
    el('count').textContent='Scene '+count(index+1)+' / '+count(entries.length);
    el('size').textContent=bytes?(bytes/(1024*1024)).toFixed(1)+' MiB of footage':'';
    el('total').textContent=entries.length+' of '+limit;
    list.replaceChildren();
    entries.forEach((row,i)=>{
      const li=document.createElement('li');
      const select=document.createElement('button');
      select.type='button';
      select.setAttribute('aria-current',i===index?'true':'false');
      const n=document.createElement('span'),line=document.createElement('b'),meta=document.createElement('small');
      n.textContent=count(i+1);
      line.textContent=row.event||'Name the event';
      meta.textContent=(row.source&&!clips.has(row.source)?'Missing clip':label(clips.get(row.source)))+
        ' · '+tag(row.returnCue?.kind);
      select.append(n,line,meta);
      select.onclick=()=>{
        index=i;
        show();
        list.children[index].firstChild.focus({preventScroll:true});
      };
      li.append(select);
      list.append(li);
    });
    const selected=list.children[index];
    if(list.scrollWidth>list.clientWidth){
      const offset=selected.getBoundingClientRect().left-list.getBoundingClientRect().left;
      list.scrollLeft+=offset;
    }
    if(edit){
      el('up').disabled=index===0;
      el('down').disabled=index===entries.length-1;
      el('remove').disabled=entries.length===1;
      el('add').disabled=entries.length>=limit;
    }
  }

  function hint(kind){
    el('wording').hidden=kind==='none';
    el('label').required=kind!=='none';
    el('wording').firstElementChild.textContent=kind==='sound'?'Caption for the sound':'Next action';
    el('where').hidden=kind!=='landmark';
    el('effect').hidden=kind!=='sound';
  }

  const notes=new Map();
  function discussion(row){
    const form=el('ask'),fields=form.elements;
    const original=fields.slot.value;
    const names=['scene','a','alternate','b','fact'];
    if(original!=='')notes.set(original,Object.fromEntries(names.map(name=>[name,fields[name].value])));
    fields.slot.value=String(index);
    fields.original.value=row.event;
    el('first').textContent=row.event;
    for(const name of names)fields[name].value=notes.get(String(index))?.[name]||'';
    const link=el('origin');
    link.hidden=!row.discussion;
    if(row.discussion){
      link.href=data.room+row.discussion.id;
      link.textContent='Why moment '+row.discussion.choice+'?';
    }
    for(const discussion of document.querySelectorAll('[data-discussion]'))
      discussion.hidden=discussion.dataset.discussion!==String(index);
  }

  function show(){
    const row=item(),cue=row.returnCue;
    order();
    picture();
    if(!edit){
      el('event').textContent=row.event;
      discussion(row);
      el('return').textContent=cue?tag(cue.kind)+' · '+cue.label:'Control returns without a hint.';
      el('edit').href=base+'/'+data.previous+'/edit#scene-'+(index+1);
      return;
    }
    el('source').value=row.source;
    el('event').value=row.event;
    const kind=cue?.kind||'none';
    form.elements.hint.value=kind;
    el('label').value=cue?.label||'';
    el('anchor').value=cue?.anchor||'bottom-center';
    el('sound').value=cue?.sound||'knock';
    hint(kind);
  }
  function flag(){
    dirty=true;
    el('error').hidden=true;
  }
  function message(text){
    el('error').textContent=text;
    el('error').hidden=false;
  }
  function move(by){
    const next=index+by;
    if(!entries[next])return;
    [entries[index],entries[next]]=[entries[next],entries[index]];
    index=next;
    flag();
    order();
  }
  function configure(){
    el('title').value=data.title;
    for(const [kind,title] of [['render','Finished cuts'],['pin','Pinned videos']]){
      const group=document.createElement('optgroup');
      group.label=title;
      for(const clip of options)if(clip.kind===kind)group.append(new Option(display(clip),clip.source));
      if(group.children.length)el('source').append(group);
    }
    el('save').disabled=false;
    if(data.previous)el('save').textContent='Save new version';
    el('up').onclick=()=>move(-1);
    el('down').onclick=()=>move(1);
    el('add').onclick=()=>{
      if(entries.length>=limit)return;
      let n=entries.length+1;
      while(entries.some(row=>row.event==='Scene.'+n))n++;
      entries.push({source:'',event:'Scene.'+n});
      index=entries.length-1;
      flag();
      show();
      el('source').focus();
    };
    el('remove').onclick=()=>{
      if(entries.length<2)return;
      entries.splice(index,1);
      index=Math.min(index,entries.length-1);
      flag();
      show();
      el('event').focus();
    };
    form.addEventListener('input',event=>{
      flag();
      if(event.target===el('title'))return;
      const row=item(),kind=form.elements.hint.value;
      row.event=el('event').value;
      if(event.target===el('source')){
        row.source=el('source').value;
        picture();
      }
      if(kind==='none')delete row.returnCue;
      else row.returnCue={kind,label:el('label').value,...(kind==='sound'?{sound:el('sound').value}:{anchor:el('anchor').value})};
      hint(kind);
      clear();
      order();
    });
    form.onsubmit=async event=>{
      event.preventDefault();
      if(el('save').disabled)return;
      for(let i=0;i<entries.length;i++){
        const row=entries[i];
        const issue=!clips.has(row.source)?['source','Choose a clip.']:
          !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u.test(row.event)?
            ['event','Start with a letter. Use letters, numbers, dots, underscores and hyphens.']:
          entries.findIndex(r=>r.event===row.event)!==i?['event','Choose a different event name.']:
          row.returnCue&&!row.returnCue.label.trim()?['label','Describe the next action.']:null;
        if(issue){
          index=i;
          show();
          message('Scene '+(i+1)+' · '+issue[1]);
          el(issue[0]).focus();
          return;
        }
      }
      const body=new URLSearchParams({data:JSON.stringify({entries,title:el('title').value})});
      form.inert=true;
      el('save').disabled=true;
      try{
        const response=await fetch(location.pathname+location.search,{method:'POST',headers:{Accept:'application/json'},body});
        const result=await response.json();
        if(!response.ok||!result.location){message(result.error||'Check this set and save again.');return;}
        dirty=false;
        location.assign(result.location+'#scene-'+(index+1));
      }catch{message('Could not confirm the save. Check your connection and Studio sign-in, then retry.');}
      finally{form.inert=false;el('save').disabled=false;}
    };
    window.addEventListener('beforeunload',event=>{
      if(dirty){event.preventDefault();event.returnValue=true;}
    });
  }

  function delivery(){
    const formats={
      'film-pack':'Run the offline player or copy the folder into your web game. Includes original videos and a Three.js example.',
      'godot-scenes':'Open project.godot or copy GameBrainFilm into a Godot 4 project.',
      'unity-scenes':'Add the project in Unity Hub. Try GameBrain → Open Film Player, then check playback in your Editor.',
      'unreal-scenes':'Build FilmDemoEditor with your C++ toolchain. The plugin exposes controls to Blueprints.'
    };
    const update=()=>{
      const choice=el('format').value;
      const unavailable=entries.some(row=>!clips.has(row.source));
      el('download').disabled=unavailable;
      el('format-info').textContent=unavailable?missing:formats[choice]+
        (choice==='film-pack'?'':' Conversion uses local FFmpeg. Up to five minutes of distinct footage.');
    };
    el('format').onchange=update;
    update();
  }

  const focus=Number(location.hash.match(/^#scene-(\d+)$/u)?.[1])-1;
  if(entries[data.trial])index=data.trial;
  else if(entries[focus])index=focus;
  if(edit)configure();
  else delivery();
  show();
})();
