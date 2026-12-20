import { defaults,compileSheet } from './spec.mjs';
import { illustrate,sheetStage } from './stage.js';

const root=document.querySelector('[data-sheet-room]');
if(root)start(root);
function start(root){
  const q=s=>root.querySelector(s),many=s=>root.querySelectorAll(s);
  const form=q('[data-sheet]'),config=JSON.parse(form.dataset.sheet);
  const {base,pins,canBuild,plan,parent,next,example}=config;
  const source=q('[data-source]'),mode=form.elements.namedItem('mode'),status=q('[data-status]'),loading=q('[data-loading]');
  const image=q('[data-image]'),video=q('[data-clip]'),stage=sheetStage(form);
  let file,media,compiled,dirty=false,ticket=0,busy=false,reviewDirty=false;
  const field=k=>form.elements.namedItem(k),number=k=>field(k).valueAsNumber;
  const count=()=>number('columns')*number('rows');
  const clock=()=>Number(field('fps').value);
  const show=(selector,display)=>{
    for(const el of many(selector)){
      el.hidden=!display;
      for(const n of el.querySelectorAll('input,select,button'))n.disabled=!display;
    }
  };
  const note=(text,bad=false)=>{status.textContent=text;status.toggleAttribute('data-error',bad)};
  const persist=()=>{
    for(const b of many('#results form button'))b.disabled=busy||dirty||(reviewDirty&&b.closest('[data-download],[data-film-cut]'));
    if(q('[data-stale]'))q('[data-stale]').hidden=!dirty;
    for(const n of many('[data-rating] [data-vote],[data-rating] [data-why]'))n.disabled=busy||dirty;
    form.inert=busy||reviewDirty;
    if(q('[data-save]'))q('[data-save]').disabled=!compiled||busy||reviewDirty;
  };
  async function post(url,fields){
    const response=await fetch(url,{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams(fields)});
    if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Sign in and reopen this project.');
    const data=await response.json();
    if(!response.ok)throw new Error(data.error||'Check your selection.');
    return data;
  }
  function input(row,type,key,label,value,max=64){
    const wrap=document.createElement('label'),el=document.createElement('input');
    el.type=type;
    if(type==='checkbox'){el.checked=value;wrap.append(el,document.createTextNode(label))}
    else{
      if(type==='number'){el.min=key==='from'?0:1;el.max=max;el.step=1}
      else el.maxLength=max;
      el.value=value;el.required=true;
      wrap.append(document.createTextNode(label),el);
    }
    el.dataset[key]='';
    row.append(wrap);return el;
  }
  function state(data){
    const parent=q('[data-states]'),row=document.createElement('div');
    row.className='fs-state';
    input(row,'text','name','State',data.name,24);
    input(row,'number','speed','FPS',data.speed,60);
    input(row,'number','first','First',data.first);
    input(row,'number','last','Last',data.last);
    input(row,'checkbox','loop','Loop',data.loop);
    const remove=document.createElement('button');
    remove.type='button';remove.className='quiet';remove.textContent='Remove';
    remove.onclick=()=>{
      if(parent.children.length<=1)return note('Keep one action for the sheet.',true);
      row.remove();dirty=true;refresh();
    };
    row.append(remove);parent.append(row);
  }
  function states(){
    return [...q('[data-states]').children].map(row=>{
      const el=k=>row.querySelector('[data-'+k+']');
      return {name:el('name').value.trim(),first:el('first').valueAsNumber,last:el('last').valueAsNumber,
        speed:el('speed').valueAsNumber,loop:el('loop').checked};
    });
  }
  function shots(includeUnchecked=false){
    return [...q('[data-shots]').children].map(row=>{
      const el=k=>row.querySelector('[data-'+k+']');
      const include=el('keep').checked;
      for(const n of row.querySelectorAll('input:not([type=checkbox])'))n.disabled=!include;
      return {cell:Number(row.dataset.cellRow),from:el('from').valueAsNumber,to:el('to').valueAsNumber,
        label:el('label').value,include};
    }).filter(p=>includeUnchecked||p.include);
  }
  function writeShots(list){
    const n=count();
    if(!Number.isInteger(n)||n<2||n>9)return;
    q('[data-shots]').replaceChildren();
    const cells=new Set([...(list??[]).map(p=>p.cell),...Array.from({length:n},(_,i)=>i+1)]);
    for(const cell of cells){
      if(cell>n)continue;
      const shot=list?.find(s=>s.cell===cell);
      const row=document.createElement('div'),line=document.createElement('div');
      row.dataset.cellRow=String(cell);row.className='fs-shot';line.className='fs-where';
      input(line,'checkbox','keep','Cell '+cell,shot?shot.include!==false:!list);
      input(line,'text','label','Name',shot?.label??'Shot '+cell,52);
      row.append(line);
      input(row,'number','from','First frame',shot?.from??0,216000);
      input(row,'number','to','End (excluded)',shot?.to??Math.floor(Math.min(media.seconds,5)*clock()+.01),216000);
      for(const [direction,text] of [[-1,'Move up'],[1,'Move down']]){
        const button=document.createElement('button');
        button.type='button';button.textContent=text;button.className='quiet';
        button.dataset.move=String(direction);
        button.setAttribute('aria-label',text+' · Cell '+cell);
        button.onclick=()=>{
          const next=direction===1?row.nextElementSibling:row.previousElementSibling;
          if(!next)return;
          if(direction===1)next.after(row);else next.before(row);
          dirty=true;refresh();
          (button.disabled?row.querySelector('[data-move]:enabled'):button)?.focus();
        };
        row.append(button);
      }
      row.addEventListener('focusin',()=>{
        if(compiled?.parts.some(p=>p.cell===cell))stage.select(cell);
      });
      q('[data-shots]').append(row);
    }
  }
  function payload(){
    const data={title:field('title').value.trim(),source:file.id,mode:mode.value,media};
    for(const k of ['columns','rows','borderX','borderY','gapX','gapY','pivotX','pivotY','first','stride'])data[k]=number(k);
    data.size=Number(field('size').value);data.fps=clock();
    if(mode.value==='panels'){
      data.shots=shots();
      for(const k of ['spent','separate'])data[k]=field(k).value?number(k):null;
    }else{
      data.states=states();
      data.key=field('key').value;
      data.expected=field('expected').value.split(/[\s,]+/u).filter(Boolean);
    }
    return data;
  }
  function refresh(){
    for(const b of many('[data-move]')){
      const r=b.closest('[data-cell-row]');
      b.disabled=!(b.dataset.move==='1'?r.nextElementSibling:r.previousElementSibling);
    }
    compiled=null;
    let info='';
    try{
      compiled=compileSheet(payload(),media);
      if(compiled.atlas){
        const {atlas,unused,missing}=compiled;
        info=(missing.length?'Missing actions · '+missing.join(', ')+'. ':'')+(unused.length?'Unused cells · '+unused.join(', '):'');
        note(`${atlas.width} × ${atlas.height} atlas · ${compiled.plan.states.length} actions`);
      }else{
        const [c]=compiled.parts;
        note(`${compiled.parts.length} silent clips · ${c.rect.w} × ${c.rect.h} each`);
      }
    }catch(error){note(error.message,true)}
    q('[data-coverage]').textContent=info;
    stage.update(compiled);persist();
  }
  function setup(initial){
    const spec={...defaults(mode.value),...initial};
    const film=mode.value==='panels',sample=mode.value==='flipbook';
    show('[data-panels]',film);show('[data-animation]',!film);show('[data-video]',file.kind==='video');
    show('[data-motion]',sample);show('[data-gaps]',!sample);
    for(const k of ['title','columns','rows','borderX','borderY','gapX','gapY','fps','size','first','stride','pivotX','pivotY','key','spent','separate'])
      field(k).value=spec[k]??'';
    field('columns').max=field('rows').max=film?9:8;
    field('expected').value=spec.expected.join(' ');
    q('[data-states]').replaceChildren();q('[data-shots]').replaceChildren();
    if(film)writeShots(spec.shots);
    else for(const data of spec.states??[{name:sample?'burst':'idle',first:1,last:count(),speed:sample?12:8,loop:!sample}])state(data);
    q('[data-repeat]').checked=false;
    q('[data-hint]').textContent=film?'Each panel keeps its original pixel size. Check the edge of every crop. Shared audio is excluded.':
      sample?'A frame step of 2 at 24 fps samples 12 poses per second. Check every cell before using it as an effect.':
      'Set the gold pivot where the pose should stay anchored. Scroll one cell to look for jumps at the join.';
    form.hidden=false;
    refresh();
  }
  function prepareVideo(){
    video.removeAttribute('src');video.load();image.removeAttribute('src');
    if(!file)return;
    if(file.kind==='video'){video.src=file.preview;video.load()}else image.src=file.preview;
  }
  async function inspect(){
    const turn=++ticket;
    stage.reset();
    form.hidden=true;
    file=pins.find(f=>f.id===source.value);
    prepareVideo();
    q('[data-demo]').hidden=!!file;
    if(!file){loading.textContent='';return}
    loading.textContent='Reading the source size…';
    try{
      let info=config.media;
      if(!info){
        if(canBuild)info=await post(base+'/inspect',{source:file.id});
        else if(file.kind==='image'){
          await image.decode();
          info={kind:'image',width:image.naturalWidth,height:image.naturalHeight};
        }else{
          if(!video.readyState)await new Promise((resolve,reject)=>{
            const clear=()=>{
              video.removeEventListener('loadedmetadata',done);
              video.removeEventListener('error',fail);
              clearTimeout(timer);
            };
            const done=()=>{clear();resolve()};
            const fail=()=>{clear();reject(new Error('Choose video this browser can play or enable local FFmpeg.'))};
            const timer=setTimeout(fail,15000);
            if(video.error)return fail();
            video.addEventListener('loadedmetadata',done);
            video.addEventListener('error',fail);
          });
          info={kind:'video',width:video.videoWidth,height:video.videoHeight,seconds:video.duration};
        }
      }
      if(turn!==ticket)return;
      media=info;
      if(info.kind==='image')await image.decode();
      if(turn!==ticket)return;
      for(const option of mode.options)option.hidden=(option.value==='sprites')!==(file.kind==='image');
      mode.value=plan?.mode??(file.kind==='image'?'sprites':'panels');
      mode.disabled=!!parent||file.kind==='image';
      const initial=plan??(file.sample?example:{title:file.title.slice(0,84)});
      loading.textContent='';
      setup(initial);
      if(location.hash==='#results'&&parent)q('#results')?.scrollIntoView({block:'start'});
    }catch(error){
      if(turn===ticket)loading.textContent=error.message;
    }
  }
  source.onchange=()=>{
    if(dirty&&!window.confirm('Discard this unsaved sheet and open another source?')){source.value=file.id;return}
    dirty=false;inspect();
  };
  function resizeGrid(){
    if(mode.value==='panels'){
      const old=shots(true);
      if(!Number.isInteger(count())||count()<2||count()>9)return;
      const list=old.filter(s=>s.cell<=count());
      for(let cell=1;cell<=count();cell++)if(!list.some(s=>s.cell===cell))list.push({cell,include:true});
      writeShots(list);
    }else if(Number.isInteger(count())&&count()>=1&&count()<=64&&q('[data-states]').children.length===1){
      const last=q('[data-states] [data-last]');
      if(q('[data-states] [data-first]').value==='1')last.value=String(count());
    }
  }
  form.addEventListener('input',e=>{
    const n=e.target;
    if(n.matches('[data-scrub],[data-action],[data-repeat]'))return;
    dirty=true;
    if(n===mode){
      setup({title:field('title').value});
      return;
    }
    if(['columns','rows'].includes(n.name))resizeGrid();
    if(n.name==='fps'&&mode.value==='panels'){
      const last=compiled?.plan.fps;
      if(last)for(const item of many('[data-shots] [data-from], [data-shots] [data-to]'))
        item.value=String(Math.round(item.valueAsNumber*clock()/last));
    }
    refresh();
  });
  for(const b of many('[data-grid-count]'))b.onclick=()=>{
    field('columns').value=field('rows').value=b.dataset.gridCount;
    dirty=true;resizeGrid();refresh();
  };
  q('[data-add]').onclick=()=>{
    const n=q('[data-states]').children.length;
    if(n>=32)return note('Use up to 32 animation states.',true);
    state({name:'action_'+(n+1),first:1,last:Math.max(1,count()||1),speed:8,loop:true});
    dirty=true;refresh();
    q('[data-states]').lastChild.querySelector('input').focus();
  };
  form.onsubmit=async e=>{
    e.preventDefault();if(!compiled||busy||reviewDirty)return;
    busy=true;form.inert=true;source.disabled=true;persist();
    try{
      const data={id:next,parent,...compiled.plan,media};
      const result=await post(base,{data:JSON.stringify(data)});
      dirty=false;location.assign(base+'/'+result.id+'#results');
    }catch(error){note(error.message,true);busy=false;form.inert=false;source.disabled=!!parent;persist()}
  };
  const build=q('[data-build]');
  if(build)build.onsubmit=e=>{
    if(busy||dirty){e.preventDefault();return}
    build.querySelector('[role=status]').textContent='Processing on the Studio host…';
    busy=true;form.inert=true;persist();
  };
  const rating=q('[data-rating]');
  if(rating){
    rating.oninput=()=>{
      reviewDirty=true;persist();
      rating.querySelector('[role=status]').textContent='Save this review or reset before changing the layout.';
    };
    rating.onreset=()=>{
      reviewDirty=false;persist();
      rating.querySelector('[role=status]').textContent='';
    };
    rating.onsubmit=e=>{
      if(busy||dirty){e.preventDefault();return}
      const data=[...many('[data-item]')].map(row=>({cell:Number(row.dataset.item),status:row.querySelector('[data-vote]').value,
        note:row.querySelector('[data-why]').value}));
      let input=rating.querySelector('[name=data]');
      if(!input){
        input=document.createElement('input');input.name='data';input.type='hidden';rating.append(input);
      }
      input.value=JSON.stringify(data);
      reviewDirty=false;
    };
  }
  window.addEventListener('beforeunload',e=>{
    if(dirty||reviewDirty){e.preventDefault();e.returnValue=''}
  });
  const movieNote=q('[data-movie] small')?.textContent;
  window.addEventListener('pageshow',e=>{
    if(e.persisted){
      busy=false;form.inert=false;source.disabled=!!parent;persist();
      if(movieNote){q('[data-movie] button').disabled=false;q('[data-movie] small').textContent=movieNote}
    }
  });
  if(q('[data-movie]'))q('[data-movie]').onsubmit=()=>{
    q('[data-movie] button').disabled=true;
    q('[data-movie] small').textContent='Animating all four shots on the Studio host…';
  };
  if(!parent)illustrate(root,base);
  inspect();
}
