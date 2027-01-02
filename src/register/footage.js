import {readView,viewLabel} from './look.mjs';
import {inspect} from './inspect.js';

// Preview the two placements, not the reference plan or the newest take.
// A time is a position inside that shot's trim, even for a reused file.
export function footage(dialog){
  const el=key=>dialog.querySelector('[data-'+key+']');
  const stamp=el('stamp'),status=el('ready'),lens=inspect(dialog);
  const tracks=Array.from(dialog.querySelectorAll('.tk-screen'),(side,i)=>({
    letter:i?'B':'A',pick:side.querySelector('select'),time:side.querySelector('input'),
    output:side.querySelector('output'),image:side.querySelector('.tk-picture')
  }));
  const [a,b]=tracks;
  let target,original;
  const cue=el('crew-cue'),next=el('next-cue');
  let steps=[],index=0;
  function instruction(){
    cue.hidden=!steps.length||pair()!==original;
    if(cue.hidden)return;
    cue.querySelector('b').textContent=steps[index].role;
    cue.querySelector('span').textContent=steps[index].check;
    next.hidden=steps.length<2;
    next.textContent='Next check · '+(index+1)+'/'+steps.length;
  }
  next.onclick=()=>{index=(index+1)%steps.length;instruction()};
  const pair=()=>[a.pick.value,b.pick.value].join(',');
  const seconds=ms=>(ms/1000).toFixed(3)+' s';
  const usable=()=>tracks.every(t=>t.ready);
  function update(){
    const failed=tracks.some(t=>t.failed);
    stamp.hidden=!target||pair()!==original;
    stamp.disabled=!usable();
    el('boundary').disabled=tracks.some(t=>t.time.disabled);
    dialog.toggleAttribute('data-loaded',usable());
    status.textContent=failed?'A clip could not open at this trim. Check the pinned file and its duration.':
      !usable()?'Finding the pictures…':'';
  }
  function release(t){
    t.ready=t.failed=false;
    t.time.disabled=true;
    if(!t.video)return;
    const video=t.video;
    t.video=null;
    video.removeAttribute('src');
    video.load();
    video.remove();
  }
  function seek(t){
    if(t.time.disabled)return;
    const ms=t.time.valueAsNumber;
    t.time.setAttribute('aria-valuetext',seconds(ms)+' from the start of the trim');
    t.output.textContent=seconds(ms)+' / '+seconds(t.length);
    t.ready=false;
    t.image.dataset.busy='loading';
    update();
    t.video.currentTime=(t.start+ms)/1000;
    t.confirm();
  }
  function load(t,ms){
    t.number=t.pick.value;
    release(t);
    const option=t.pick.selectedOptions[0];
    const video=document.createElement('video');
    t.video=video;
    t.image.dataset.busy='loading';
    t.image.replaceChildren(video);
    t.start=Number(option.dataset.start);
    t.length=Number(option.dataset.end)-t.start;
    t.time.max=t.length-1;
    t.time.value=ms??(t===a?t.time.max:'0');
    t.output.textContent='…';
    video.muted=video.playsInline=true;
    video.preload='auto';
    video.setAttribute('aria-label',t.letter+' · '+option.textContent);
    const fail=()=>{
      if(t.video!==video)return;
      t.failed=t.time.disabled=true;
      t.ready=false;
      t.image.dataset.busy='error';
      t.output.textContent='Check trim';
      update();
    };
    t.confirm=()=>{
      if(t.video!==video||t.failed||t.time.disabled||video.seeking||video.readyState<2)return;
      if(Math.abs(video.currentTime*1000-t.start-t.time.valueAsNumber)>1)return fail();
      t.ready=true;
      delete t.image.dataset.busy;
      update();
    };
    video.onloadedmetadata=()=>{
      if(t.video!==video||t.failed)return;
      if(!Number.isFinite(video.duration)||video.duration*1000+.5<t.start+t.length)return fail();
      t.time.disabled=false;
      seek(t);
    };
    video.onseeked=video.onloadeddata=video.oncanplay=t.confirm;
    video.onerror=fail;
    video.src=option.dataset.clip;
    update();
  }
  for(const t of tracks){
    t.time.oninput=()=>seek(t);
    t.pick.onchange=()=>{
      const other=t===a?b:a;
      if(t.pick.value===other.pick.value){
        // Selecting the other shot swaps both views and their positions.
        const ms=other.time.value;
        other.pick.value=t.number;
        load(other,t.time.value);
        load(t,ms);
        instruction();
        return;
      }
      load(t);
      instruction();
    };
  }
  el('boundary').onclick=()=>{
    a.time.value=a.time.max;
    b.time.value='0';
    for(const t of tracks)seek(t);
  };
  el('close').onclick=()=>dialog.close();
  stamp.onclick=()=>{
    if(!target||!usable()||original!==pair())return;
    const note=target.querySelector('[name=reason]');
    if(!target.isConnected||note.disabled||note.readOnly||note.closest('[inert]')){
      status.textContent='The decision changed. Reopen it before adding these times.';
      return;
    }
    const field=target.querySelector('[name=watch]');
    const token=[a.pick.value,b.pick.value,a.time.value,b.time.value,...lens.capture()].join('/');
    const v=readView(token);
    if(!v||!field)return;
    field.value=token;
    target.querySelector('[data-attachment]').textContent=viewLabel(v);
    target.querySelector('[data-draft-view]').hidden=false;
    target.open=true;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    dialog.close();
    note.focus();
  };
  dialog.onclose=()=>{
    if(dialog.open)return;
    for(const t of tracks)release(t);
    dialog.removeAttribute('data-loaded');
    target=null;
  };
  return button=>{
    target=button.closest('.mc-change')?.querySelector('[data-mc-form]');
    const token=button.dataset.recall??(button.hasAttribute('data-review-draft')?target.querySelector('[name=watch]').value:null);
    const v=readView(token);
    const choices=v?[v.a,v.b]:button.dataset.checkFootage?button.dataset.checkFootage.split(','):null;
    const positions=v?[v.t,v.u]:[];
    if(token!=null&&!v||choices&&!tracks.every((t,i)=>{
      const option=Array.from(t.pick.options).find(o=>o.value===choices[i]);
      return option&&(!v||positions[i]<option.dataset.end-option.dataset.start);
    })){
      button.textContent='Reload the page and check both pins';
      return;
    }
    if(choices)[a.pick.value,b.pick.value]=choices;
    else{a.pick.selectedIndex=0;b.pick.selectedIndex=1}
    original=pair();
    // Take a text snapshot. Later refreshes cannot change the exercise
    // while the creator is scrubbing or comparing frames.
    steps=Array.from(button.closest('.mc-proposal')?.querySelectorAll('article')||[],item=>({
      role:item.querySelector('b').textContent,check:item.querySelector('p').textContent
    }));
    index=0;
    instruction();
    lens.reset(true);
    if(v)lens.restore(...v.lens);
    dialog.showModal();
    dialog.scrollTop=0;
    for(const [i,t] of tracks.entries())load(t,positions[i]);
  };
}
