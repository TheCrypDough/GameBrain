import {readingSections,linesPerRead} from './reading-lines.mjs';

const key=row=>row.start+'-'+row.end;
const seconds=ms=>(ms/1000).toFixed(2)+' s';
const node=(tag,copy)=>{const el=document.createElement(tag);if(copy)el.textContent=copy;return el;};
const limit=240;

export function arrangement({get,spec,message,run,range,direct}){
  const area=get('arrange'),first=get('first'),last=get('last'),play=get('preview'),mix=get('mix');
  const {body,base}=spec,track=get('track'),actors=get('actors'),chosen=new Map();
  const all=readingSections(body).flat();
  const subset=range&&readingSections(body,...range).flat();
  const init=subset&&range[1]-range[0]<body.trim().length?subset:null;
  let pool=init||all,rows=[],at=-1,start=0,stop=0,save,picks,editing=false;
  const missing=get('missing'),reload=get('reload');
  const ready=row=>row.takes.find(t=>t.job===chosen.get(key(row)));

  function unload(){
    at=-1;
    track.hidden=true;track.pause();track.removeAttribute('src');track.load();
    actors.querySelector('[aria-current]')?.removeAttribute('aria-current');
  }
  function source(row){
    get('source').href=base+'#words-'+key(row);
  }
  async function hear(i){
    const row=rows[i],take=row&&ready(row);
    if(!take||area.hidden||mix.hidden)return;
    unload();
    at=i;track.hidden=false;source(row);
    actors.children[i].setAttribute('aria-current','true');
    track.src=spec.root+'/content/voice/'+take.job+'/preview';
    try{await track.play();}
    catch(e){if(at===i&&e.name!=='AbortError')message('Refresh the takes or try Play again.');}
  }
  play.onclick=()=>hear(0);
  track.onended=()=>{if(at>=0&&!document.hidden)void hear(at+1);};
  window.addEventListener('pagehide',()=>track.pause());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)track.pause();});

  function bounds(){
    get('span').textContent=' · '+(start+1)+'–'+stop+' of '+pool.length+(pool===all?' in chapter':' selected');
    first.max=last.max=pool.length;
    first.value=start+1;last.value=stop;
    get('edition').textContent=(pool===all?'Whole chapter':'Initial selection')+' · '+pool.length+
      (pool.length===1?' line':' lines')+'. Choose up to '+limit+' at a time.';
    get('entire').hidden=pool===all;
    get('area').hidden=!init||pool===init;
    get('more').hidden=stop>=pool.length;
  }
  function update(){
    const takes=rows.map(ready),done=takes.filter(Boolean);
    const speech=done.reduce((total,t)=>total+t.ms,0);
    const finished=done.length===rows.length;
    const ms=speech+(save?Number(save.elements.gap.value)*(rows.length-1):0);
    get('coverage').textContent=done.length+' / '+rows.length+' ready';
    get('duration').textContent=finished?
      (ms>=1200000?'Over the 20 minute limit. Choose a shorter range.':
        seconds(speech)+' of speech'+(save?' · '+seconds(ms)+' with pauses in file':'')+'.'):
      'The first gap is at line '+(start+takes.findIndex(t=>!t)+1)+'.';
    play.disabled=!finished;play.hidden=!finished;
    missing.hidden=finished||!get('add');
    if(!save)return;
    get('combine').hidden=!finished;
    save.elements.gap.closest('label').hidden=rows.length===1;
    save.querySelector('button').disabled=!finished||ms>=1200000;
    picks.value=finished?JSON.stringify(takes.map(t=>[t.id,t.slot,t.job])):'';
  }
  function openForm(){
    if(save||!spec.canJoin)return;
    save=get('file').cloneNode(true);
    save.reset();
    delete save.dataset.naFile;delete save.dataset.reading;
    save.dataset.naCompiled='';
    save.elements.gap.value='160';
    save.elements.title.value='';
    save.onsubmit=event=>{if(mix.hidden||area.hidden||!picks.value)event.preventDefault();};
    save.action=base+'/listen?assemble=1';
    save.querySelector('button').textContent='Download selected lines';
    save.elements.gap.onchange=update;
    picks=node('input');picks.type='hidden';picks.name='picks';
    save.append(picks);
    get('combine').append(save);
  }

  function showRow(row,i){
    const label=start+i+1,li=node('li'),by=node('div'),text=node('p',body.slice(row.start,row.end));
    by.className='na-by';text.className='na-text';text.dir='auto';
    by.append(node('span',String(label).padStart(2,'0')));
    const options=row.takes;
    if(options.length){
      const select=node('select'),button=node('button','Play');
      select.setAttribute('aria-label','Take for line '+label);
      if(!chosen.has(key(row)))chosen.set(key(row),options[0].job);
      if(!ready(row))select.add(new Option('Choose a replacement',''));
      for(const [n,t] of options.entries()){
        const order=options.length===1?'':n?'#'+(options.length-n)+' · ':'Newest · ';
        select.add(new Option(order+t.who+' · '+t.voice+' · '+t.pace+' · '+seconds(t.ms),t.job));
      }
      select.value=ready(row)?.job||'';
      button.disabled=!ready(row);button.type='button';
      button.setAttribute('aria-label','Play chosen take for line '+label);
      button.onclick=()=>hear(i);
      select.onchange=()=>{
        unload();chosen.set(key(row),select.value);button.disabled=!ready(row);
        source(row);update();
      };
      by.append(select,button);
    }else{
      li.className='na-need';
      by.append(node('span','Needs a voice'));
    }
    if(get('add')){
      const directOne=node('button',options.length?'New take':'Direct line');
      directOne.type='button';directOne.setAttribute('aria-label','Direct line '+label);
      directOne.onclick=()=>direct([row],ready(row));
      by.append(directOne);
    }
    li.append(by,text);
    return li;
  }
  missing.onclick=()=>{
    const gap=rows.findIndex(r=>!ready(r));
    if(gap<0)return;
    let end=gap+1;
    while(end<rows.length&&end-gap<linesPerRead&&!ready(rows[end]))end++;
    direct(rows.slice(gap,end));
  };

  async function show(focus=false){
    if(!stop){start=0;stop=Math.min(pool.length,limit);}
    bounds();
    editing=false;unload();mix.hidden=true;
    const group=pool.slice(start,stop);
    if(!group.length){message('Select words in the chapter to begin.',true);return;}
    const span=group[0].start+'-'+group.at(-1).end;
    get('source').href=base+'#words-'+span;
    message('Finding recordings for these lines…');
    const res=await fetch(base+'/listen?matches='+span,{redirect:'error',headers:{accept:'application/json'}});
    if(!res.ok||!res.headers.get('content-type')?.includes('application/json'))
      throw Error('Check your Studio connection and show these lines again.');
    const matches=await res.json();
    rows=group.map(row=>({...row,takes:matches[key(row)]??[]}));
    message('');
    openForm();
    actors.replaceChildren(...rows.map(showRow));
    const heading=get('sequence');
    heading.textContent='Lines '+(start+1)+'–'+stop+(pool===all?' of chapter':' of selection');
    mix.hidden=false;update();
    get('window').open=false;
    if(focus)requestAnimationFrame(()=>heading.focus({preventScroll:true}));
  }
  function change(to,from){
    return run(async()=>{
      pool=to;start=from;stop=Math.min(start+limit,pool.length);
      await show(true);
    });
  }
  get('entire').onclick=()=>change(all,0);
  get('area').onclick=()=>change(init,0);
  get('more').onclick=()=>change(pool,stop);
  get('window').ontoggle=()=>{
    if(!editing||get('window').open||area.hidden||!mix.hidden||!rows.length)return;
    if(rows[0].start!==pool[start]?.start||rows.at(-1).end!==pool[stop-1]?.end)return;
    bounds();mix.hidden=false;message('');
  };
  get('bounds').oninput=()=>{
    editing=true;mix.hidden=true;unload();
    get('more').hidden=true;
    message('Choose Show lines to check this range.');
  };
  get('bounds').onsubmit=event=>{
    event.preventDefault();
    const a=Number(first.value)-1,b=Number(last.value);
    if(a<0||a>=b||b>pool.length||b-a>limit||!Number.isInteger(a)||!Number.isInteger(b)){
      message('Choose a range of 1 to '+limit+' lines, in order.',true);return;
    }
    void run(async()=>{start=a;stop=b;await show(true);});
  };
  reload.onclick=()=>run(()=>show());
  return {show,unload};
}
