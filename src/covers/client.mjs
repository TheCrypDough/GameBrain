import {formats,validChoices,shuffle,neat,kept,cropWindow} from './model.mjs';
import {subject,letter,contactSheet} from './picture.mjs';

const panel=document.querySelector('[data-cover-trials]');
if(panel)start(panel);

function start(panel){
  const {root,path,trial,next,images}=JSON.parse(panel.dataset.coverTrials);
  const q=name=>panel.querySelector('[data-ct-'+name+']');
  const menu=q('history');
  if(menu)menu.onchange=()=>location.assign(path+(menu.value?'/'+menu.value:''));
  const work=q('work');
  if(!work)return;
  const info=new Map(images.map(i=>[i.id,i])),sources=new Map();
  const field=q('format'),error=text=>{q('warning').textContent=text;};
  const status=text=>{q('status').textContent=text;};
  const editable=()=>mode==='build';
  let mode=trial?'saved':'build',cards=trial?.cards??[],pick=trial?.pick,paint=[],dirty=false,waiting=false;
  const mark=()=>{dirty=true;};
  const node=(tag,value)=>Object.assign(document.createElement(tag),value===undefined?{}:{textContent:value});
  const button=(title,click)=>{
    const b=node('button',title);b.type='button';b.className='quiet';b.onclick=click;return b;
  };
  function guard(on){
    waiting=on;
    work.inert=on;
    work.setAttribute('aria-busy',String(on));
  }
  async function load(id){
    if(sources.has(id))return;
    const file=info.get(id),image=new Image();
    image.src='/studio/library/assets/'+file.asset_id+'/versions/'+file.id+'/preview';
    try{await image.decode();}catch{throw Error('This version could not be opened. Check the picture and its Library pin.');}
    if(!image.naturalWidth||!image.naturalHeight)throw Error('Use a supported image.');
    sources.set(id,image);
  }
  function validate(){
    const valid=validChoices(cards);
    q('shuffle').disabled=!valid;
    q('add').disabled=cards.length===4;
    status(!editable()||valid?'':cards.length<2?'Add '+(cards.length?'one more option.':'two options to begin.'):
      'Give each option a title and make each picture and title combination distinct.');
  }
  function build(){
    const group=q('cards');
    group.replaceChildren();paint=[];
    for(const [i,card] of cards.entries()){
      const file=info.get(card.version),item=node('div');
      item.className='ct-option';
      const name=node('strong',file.title+' · '+file.label);
      const remove=button('Remove',()=>{
        cards.splice(i,1);mark();
        if(!cards.some(c=>c.version===card.version))sources.delete(card.version);
        render();q('add').focus();
      });
      remove.setAttribute('aria-label','Remove option '+(i+1));
      const label=node('label','Title '+(i+1)),title=node('input');
      title.dataset.ctTitle='';title.type='text';title.maxLength=100;
      title.value=card.title;title.autocomplete='off';label.append(title);
      title.oninput=()=>{
        card.title=title.value;
        q('tiles').querySelectorAll('[data-ct-caption]')[i].textContent=neat(title.value);
        mark();validate();
      };
      const slot=node('div'),canvas=node('canvas');
      slot.className='ct-source';slot.append(canvas);
      canvas.dataset.ctPoint='';canvas.tabIndex=0;canvas.setAttribute('role','img');
      const hints=node('div'),hint=node('span');
      hint.setAttribute('role','status');hints.className='ct-hints';
      const clear=button('Clear point',()=>{card.point=null;repaint();clear.disabled=true;mark();});
      clear.disabled=!card.point;
      const repaint=subject(canvas,sources.get(card.version),card,hint,()=>field.value,()=>{clear.disabled=!card.point;mark();});
      paint.push(repaint);
      hints.append(hint,clear);
      item.append(name,remove,slot,hints,label);
      group.append(item);
    }
  }
  function tiles(){
    const blind=mode==='blind',size=formats[field.value];
    const shelf=q('tiles');
    shelf.replaceChildren();
    for(const [i,card] of cards.entries()){
      const tile=node('div'),image=node('div'),picture=sources.get(card.version).cloneNode();
      tile.className='ct-tile';tile.style.width=size.width+'px';
      image.dataset.ctTile='';image.className='ct-image';
      image.style.aspectRatio=size.width+' / '+size.height;
      picture.alt='Cover '+letter(i);
      image.append(picture);
      const label=node('p',neat(card.title));label.dir='auto';label.dataset.ctCaption='';
      tile.append(image,label);
      if(blind){
        const choose=button('Choose '+letter(i),()=>decide(i));
        choose.dataset.ctPick='';tile.append(choose);
      }else if(editable())tile.append(node('small','Option '+(i+1)));
      else{
        const chosen=i===pick;
        const file=info.get(card.version);
        const meta=node('span',letter(i)+(chosen?' · Your pick':'')+' · '+file.title+' · '+file.label);
        meta.className='ct-meta';tile.toggleAttribute('data-chosen',chosen);tile.append(meta);
        if(card.point){
          const {naturalWidth:w,naturalHeight:h}=sources.get(card.version);
          const visible=kept(cropWindow(w,h,field.value),card.point);
          tile.append(node('small',visible?'Subject in view':'Subject outside this crop'));
        }
      }
      shelf.append(tile);
    }
  }
  function clearBlur(){
    q('glance').setAttribute('aria-pressed','false');
    q('tiles').removeAttribute('data-ct-blur');
  }
  function render(){
    const setup=editable(),blind=mode==='blind',saved=mode==='saved',result=saved||mode==='picked';
    q('heading').textContent=saved?'Cover test '+trial.version:'Compare covers';
    q('nav').hidden=blind;
    q('setup').hidden=q('shuffle').hidden=!setup;
    q('stage').hidden=!cards.length;
    q('intro').textContent=blind?'Read the image and title together. Choose the one you would open first.':
      saved?'Revisit the exact pictures and titles you compared.':'What would make you stop scrolling? Compare two to four covers at reading size.';
    q('back').hidden=setup||saved;
    q('result').hidden=!result;
    q('verdict').hidden=saved;
    field.disabled=!setup;
    q('glance').hidden=!cards.length;
    q('prompt').textContent=blind?'Which would you open?':result?'Your comparison':'At a glance';
    if(q('saved'))q('saved').hidden=!saved;
    if(result){
      q('reason').removeAttribute('aria-invalid');
      q('answer').textContent='You chose '+letter(pick);
      q('winner').textContent=cards[pick].title;
    }
    clearBlur();error('');validate();
    if(setup)build();
    tiles();
  }
  function focus(key){
    q(key).focus({preventScroll:true});
    q(key).scrollIntoView({block:'nearest'});
  }
  function decide(i){
    pick=i;mode='picked';mark();render();focus('answer');
  }
  function deal(){
    if(!validChoices(cards))return;
    cards=shuffle(cards);pick=undefined;mode='blind';mark();
    q('reason').value='';render();focus('prompt');
  }
  function revise(){
    mode='build';pick=undefined;mark();
    q('reason').value='';
    render();q('image').focus();
  }
  const option=id=>({version:id,sha256:info.get(id).sha256,title:panel.dataset.projectName.slice(0,100),point:null});
  q('add').onclick=async()=>{
    if(waiting||cards.length>=4)return;
    const id=q('image').value;
    guard(true);status('Opening the pinned image…');error('');
    try{
      await load(id);
      cards.push(option(id));
      mark();render();guard(false);
      const title=[...panel.querySelectorAll('[data-ct-title]')].at(-1);
      title.focus();title.select();
    }catch(e){error(e.message);status('');}
    finally{guard(false);}
  };
  field.onchange=()=>{
    for(const repaint of paint)repaint();
    tiles();
  };
  q('glance').onclick=()=>{
    const blurred=q('tiles').toggleAttribute('data-ct-blur');
    q('glance').setAttribute('aria-pressed',String(blurred));
  };
  q('shuffle').onclick=q('retry').onclick=deal;
  q('back').onclick=revise;
  q('reason').oninput=()=>{error('');q('reason').removeAttribute('aria-invalid');mark();};
  q('save').onclick=async()=>{
    if(waiting||mode!=='picked')return;
    const note=q('reason').value.trim();
    if(!note){
      q('reason').setAttribute('aria-invalid','true');q('reason').focus();
      error('Describe what made this cover stand out.');return;
    }
    const payload={id:next,cards,pick,format:field.value,note};
    guard(true);error('');status('Saving your comparison…');
    try{
      const res=await fetch(path,{method:'POST',redirect:'error',body:new URLSearchParams({data:JSON.stringify(payload)}),
        headers:{accept:'application/json'}});
      if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Check this Studio session and try again.');
      const data=await res.json();
      if(!res.ok||data.id!==next)throw Error(data.error||'Could not confirm this test.');
      dirty=false;waiting=false;location.replace(path+'/'+next);
    }catch(e){guard(false);status('');error(e.message);}
  };
  window.addEventListener('beforeunload',e=>{if(dirty||waiting){e.preventDefault();e.returnValue='';}});
  work.hidden=false;
  if(trial){
    q('again').onclick=()=>{cards=structuredClone(trial.cards);revise();};
    q('sheet').onclick=async()=>{
      if(mode!=='saved')return;
      q('sheet').disabled=true;
      try{await contactSheet(trial,sources);}
      catch(e){error(e.message);}
      finally{q('sheet').disabled=false;}
    };
    field.value=trial.format;
    guard(true);status('Checking the saved pictures…');
    Promise.all(cards.map(c=>load(c.version))).then(()=>{render();guard(false);}).catch(e=>{
      status('');error(e.message);
      for(const child of work.children)if(child!==q('warning'))child.hidden=true;
      guard(false);
    });
  }else{
    render();
    if(location.hash.startsWith('#art-')){
      const ids=location.hash.slice(5).split(',');
      if(ids.length>4||ids.some(id=>!info.has(id))||new Set(ids).size!==ids.length){
        error('Check the original project pins before comparing these stills.');return;
      }
      guard(true);status('Opening your chosen stills…');
      Promise.all(ids.map(load)).then(()=>{
        cards=ids.map(id=>option(id));
        render();
      }).catch(e=>{error(e.message);status('');}).finally(()=>guard(false));
    }
  }
}
