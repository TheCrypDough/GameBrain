import {reviewLimit,screenplayLimits} from './format.mjs';

export function scriptCrew({get,current,body,studio,marks,review,active,go}){
  const link=get('crew'),root=get('discuss'),range=get('range');
  const panel=get('replies'),draft=get('preview'),words=get('replacement');
  const point=review?.mark,original=current.scenes.find(s=>s.key===point?.key);
  const atMark=()=>point&&point.key===active().key;
  const exact=()=>atMark()&&body.value===original.body;
  const dirty=()=>Boolean(draft&&!draft.hidden);
  const notify=text=>{get('result').textContent=text};
  let visible=false,after=null;

  // New questions always point to the saved scene. A draft can only
  // borrow words from the exact saved copy that the crew reviewed.
  function update(){
    if(!visible)return;
    const scene=active(),{key}=scene;
    const saved=current.scenes.find(s=>s.key===key);
    const same=saved&&saved.body===scene.body&&saved.heading===scene.heading;
    const marked=body.selectionEnd>body.selectionStart;
    const start=marked?body.selectionStart:0,end=marked?body.selectionEnd:body.value.length;
    const text=body.value.slice(start,end);
    link.hidden=true;
    link.removeAttribute('href');
    if(!same)range.textContent='Save this scene before inviting readers.';
    else if(!text.trim()||!text.isWellFormed()||text.length>reviewLimit)
      range.textContent='Select up to '+reviewLimit+' characters to ask the screenplay team.';
    else{
      range.textContent=(marked?'Characters '+(start+1)+'–'+end:'Entire scene')+' · Review what to share in Canvas.';
      link.href=studio+'/canvas?studioWork='+['script',current.id,key,start,end].join('.');
      link.hidden=false;
    }
    if(panel&&atMark()){
      if(after&&body.value!==after)after=null;
      get('backout').hidden=!after;
      get('adopt').disabled=!exact();
      for(const button of panel.querySelectorAll('[data-sc-borrow]'))button.disabled=!exact()||dirty();
      if(!exact()&&!after)notify('The scene text changed. The notes still belong to the saved version.');
    }
  }
  function show(edit){
    visible=edit;
    root.hidden=!edit;
    if(panel)panel.hidden=!edit||!atMark();
    const list=get('marks');
    list.replaceChildren();
    for(const mark of marks)if(mark.key===active().key){
      const a=document.createElement('a');
      a.textContent='Characters '+(mark.start+1)+'–'+mark.end+' · '+mark.total+(mark.total===1?' discussion':' discussions');
      a.href=studio+mark.path;
      list.append(a);
    }
    get('earlier').hidden=!list.childElementCount;
    update();
  }
  function open(){
    if(!panel)return;
    if(panel.hidden)go();
    if(exact())body.setSelectionRange(point.start,point.end);
    panel.scrollIntoView({block:'start'});
  }
  if(panel){
    const room=get('practice'),clock=get('time'),card=get('prompt-card');
    const cover=get('cover'),measure=get('measures');
    let start=null,times=[];
    get('close').onclick=()=>room.close();
    cover.onclick=()=>{
      card.hidden=!card.hidden;
      cover.textContent=card.hidden?'Read it again':'Cover the text';
    };
    const duration=n=>n.toFixed(1)+' s';
    clock.onclick=()=>{
      if(times.length===2){
        times=[];
        measure.textContent='';
        clock.textContent='Start first read';
      }else if(start===null){
        start=performance.now();
        clock.textContent='Stop';
        measure.textContent='Timing '+(times.length?'the second':'the first')+' read…';
      }else{
        times.push((performance.now()-start)/1000);
        start=null;
        clock.textContent=times.length===1?'Start second read':'Clear times';
        measure.textContent=times.length===1?'First read · '+duration(times[0]):
          'First · '+duration(times[0])+'   Second · '+duration(times[1])+'   Difference · '+duration(Math.abs(times[1]-times[0]));
      }
    };
    room.onclose=()=>{
      start=null;
      times=[];
      measure.textContent='';
      card.replaceChildren();
    };
    for(const box of panel.querySelectorAll('[data-sc-exercise]')){
      box.querySelector('[data-sc-read]').onclick=()=>{
        get('reader').textContent=box.closest('details').querySelector('summary').textContent;
        get('task').textContent=box.querySelector('[data-sc-instruction]').textContent;
        card.replaceChildren(box.querySelector('.sc-focus').cloneNode(true));
        card.hidden=false;
        cover.textContent='Cover the text';
        clock.textContent='Start first read';
        room.showModal();
      };
      const keep=box.querySelector('[data-sc-to-notes]');
      keep.onclick=()=>{
        if(!atMark())return;
        const notes=get('notes'),author=box.closest('details').querySelector('summary').textContent;
        const item='v'+current.version+' · '+author+' · '+box.querySelector('[data-sc-instruction]').textContent;
        if(notes.value.split('\n').includes(item)){
          notify('This reading test is already in the scene notes.');
          return;
        }
        const next=notes.value+(notes.value?'\n':'')+item;
        if(next.length>notes.maxLength){
          notify('Shorten the private notes before adding this test.');
          return;
        }
        notes.value=next;
        notes.dispatchEvent(new Event('input'));
        notify('Added to private direction. Save a new draft or alternative to keep it.');
      };
    }
    for(const button of panel.querySelectorAll('[data-sc-borrow]')){
      button.onclick=()=>{
        if(!exact()||dirty())return;
        const note=button.closest('details').querySelector('textarea');
        const text=button.dataset.scBorrow==='all'?note.value:note.value.slice(note.selectionStart,note.selectionEnd).trim();
        if(!text||text.length>words.maxLength||!text.isWellFormed()){
          notify('Select up to '+words.maxLength+' characters in this reply first.');
          return;
        }
        words.value=text;
        draft.hidden=false;
        update();
        notify('Compare the request and the outcome. A rewrite may change what the speaker means.');
        words.focus();
      };
    }
    get('drop').onclick=()=>{
      words.value='';
      draft.hidden=true;
      notify('No wording applied.');
      update();
    };
    get('adopt').onclick=()=>{
      if(!exact()||!dirty())return;
      const value=words.value;
      const result=original.body.slice(0,point.start)+value+original.body.slice(point.end);
      if(!value.trim()||!result.isWellFormed()||result.length>screenplayLimits.body){
        notify('Check the replacement and keep the whole scene within '+screenplayLimits.body+' characters.');
        return;
      }
      if(original.body===result){
        notify('These words are already on the page.');
        return;
      }
      draft.hidden=true;
      words.value='';
      body.setRangeText(value,point.start,point.end,'select');
      after=result;
      body.dispatchEvent(new Event('input'));
      notify('Replaced the marked words in the draft. Preview the scene or undo.');
      body.focus();
    };
    get('backout').onclick=()=>{
      if(!atMark()||!after||after!==body.value)return;
      after=null;
      body.value=original.body;
      body.setSelectionRange(point.start,point.end);
      body.dispatchEvent(new Event('input'));
      notify('Restored the original words.');
    };
  }
  for(const type of ['select','selectionchange'])body.addEventListener(type,update);
  return {show,open,update,dirty,ready(){
    if(!dirty())return true;
    open();
    notify('Replace the marked words or discard this wording before saving.');
    words.focus();
    return false;
  }};
}
