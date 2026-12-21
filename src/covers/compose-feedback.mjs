import {drawing} from '../frame-notes/draw.mjs';
import {letter,topics,coverNoteLimit} from './feedback.mjs';

const hints={
  subject:'What catches your eye first? Mark the subject if it gets lost.',
  text:'Read the smallest word at a glance. Which letter disappears?',
  contrast:'Where does the subject blend into the background?',
  clutter:'What could you remove without losing the idea?',
  curiosity:'What question would make you open this game or film?',
  deadzone:'Which detail would disappear in a tall crop or under a duration badge?',
  title_sync:'What does the title tell you that the picture leaves open?',
  other:'Name one change and the difference a viewer should notice.'
};

export function composeFeedback(root,{cards,say,error,persist,path}){
  const panel=root.querySelector('[data-cf-compose]'),launch=root.querySelector('[data-cf-write]');
  const inbox=root.querySelector('.cf-inbox'),q=k=>panel.querySelector('[data-cw-'+k+']');
  const card=q('card'),image=q('image'),topic=q('topic'),text=q('text'),add=q('add'),finish=q('finish');
  const list=q('list'),items=[];
  let editing=null,ready=false,after;
  const pad=drawing(panel,{enabled:()=>ready&&!panel.hidden,visible:()=>true,say,alert:error,change:sync},1);
  const draft=()=>editing!==null||!!text.value.trim()||pad.active||pad.value.length>0;
  const dirty=()=>!panel.hidden&&(items.length>0||draft());

  function sync(){
    pad.paint();
    const pending=draft(),full=!editing&&items.length>=coverNoteLimit;
    card.disabled=pending;
    q('hint').textContent=full?'This review is full. Save it before you start another note.':hints[topic.value];
    q('exit').disabled=dirty();
    q('discard').hidden=!pending;
    q('discard').textContent=editing?'Cancel edit':'Discard draft';
    add.disabled=!ready||pad.active||!text.value.trim()||full;
    add.textContent=editing?'Update note':'Add to review';
    for(const button of list.querySelectorAll('button'))button.disabled=pending;
    finish.disabled=!items.length||pending;
    q('empty').hidden=!!items.length;
    q('batch').textContent=items.length?'Review draft · '+items.length:'Review draft';
  }
  function show(){
    const entry=cards[Number(card.value)];
    image.alt='Original picture for '+entry.title;
    if(image.getAttribute('src')!==entry.url||!image.naturalWidth){
      ready=false;
      image.src=entry.url;
    }
    sync();
  }
  image.onload=()=>{ready=true;sync();};
  image.onerror=()=>{ready=false;sync();error('Check the original image before adding a note.');};
  function fresh(){
    editing=null;text.value='';pad.set([]);error('');sync();
  }
  function edit(item){
    editing=item;card.value=String(item.index);
    topic.value=item.category;text.value=item.text;
    pad.set(item.marks);show();text.focus();
  }
  function render(){
    list.replaceChildren();
    items.forEach((item,i)=>{
      const row=document.createElement('li'),title=document.createElement('strong');
      title.textContent=letter(item.index)+' · '+cards[item.index].title;
      const detail=document.createElement('small'),body=document.createElement('p');
      detail.textContent=topics[item.category]+(item.marks.length?' · '+item.marks[0].kind:'');
      body.textContent=item.text;body.dir='auto';
      const actions=document.createElement('div');actions.className='ct-bar';
      function action(name,fn){
        const button=document.createElement('button');
        button.type='button';button.className='quiet';button.textContent=name;
        button.setAttribute('aria-label',name+' note '+(i+1));
        button.onclick=fn;actions.append(button);
      }
      action('Edit',()=>edit(item));
      action('Remove',()=>{
        items.splice(i,1);render();sync();say('Removed note '+(i+1)+' from the draft.');
        (list.children[i]?.querySelector('button')||list.lastChild?.querySelector('button')||text).focus();
      });
      row.append(title,detail,body,actions);list.append(row);
    });
  }
  launch.onclick=()=>{
    inbox.hidden=true;panel.hidden=false;
    error('');say('');show();card.focus();
  };
  q('exit').onclick=()=>{
    if(dirty())return;
    panel.hidden=true;inbox.hidden=false;
    error('');say('');launch.focus();
  };
  card.onchange=()=>{error('');pad.set([]);show();};
  topic.onchange=text.oninput=sync;
  q('discard').onclick=()=>{
    const note=editing?'Original note kept.':'Draft change discarded.';
    fresh();say(note);card.focus();
  };
  add.onclick=()=>{
    if(add.disabled)return;
    const item={index:Number(card.value),category:topic.value,text:text.value.trim(),marks:pad.value};
    if(/[\x00-\x08\x0b-\x1f\x7f]/u.test(item.text)){
      error('Remove hidden control characters from this note.');text.focus();return;
    }
    const action=editing?'Updated':'Added';
    if(editing)items[items.indexOf(editing)]=item;
    else items.push(item);
    render();fresh();
    say(action+' a note on '+letter(item.index)+'. Check the draft and save when ready.');
    finish.focus();
  };
  finish.onclick=()=>{
    const groups=cards.map(({digest},index)=>({
      index,digest,label:letter(index),authored:true,
      notes:items.filter(n=>n.index===index).map(({category,text,marks},i)=>({
        id:'draft-'+index+'-'+i,category,text,marks,resolved:false
      }))
    })).filter(g=>g.notes.length);
    persist(groups,'write',finish,after);
  };
  function conflict({id,version}){
    after=id;
    q('latest').href=path+'/'+id;
    q('latest').textContent='Open review '+version+' in a new tab';
    q('conflict').hidden=false;
    finish.textContent='Save as review '+(version+1);
    q('latest').focus();
  }
  return {dirty,conflict};
}
