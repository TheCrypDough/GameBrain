import {lightMeters,lightValues} from '../look/light-meters.mjs';
import {movieNote} from './movie-note.mjs';
import {nameOf,description} from './reel-choices.mjs';

const error=()=>Error('Could not read B from every movie. Check playback and try again.');

// Seek inside the selected frame, clear the decoder after each read and
// retain only small thumbnails and numbers for the presentation.
async function sample(url,offset,fps,signal){
  signal.throwIfAborted();
  const video=document.createElement('video');
  const point=(offset+.25)/fps;
  try{
    await new Promise((resolve,reject)=>{
      const fail=()=>{end();reject(error());};
      const timer=setTimeout(fail,10000);
      const end=()=>{
        clearTimeout(timer);
        signal.removeEventListener('abort',fail);
        video.onerror=video.onseeked=video.onloadedmetadata=null;
      };
      signal.addEventListener('abort',fail,{once:true});
      video.muted=true;
      video.playsInline=true;
      video.preload='auto';
      video.onerror=fail;
      video.onloadedmetadata=()=>{
        if(!(video.duration>point))return fail();
        try{video.currentTime=point;}catch{fail();}
      };
      video.onseeked=()=>{
        if(video.readyState<2||Math.abs(video.currentTime-point)>.1/fps)return fail();
        end();resolve();
      };
      video.src=url;
    });
    signal.throwIfAborted();
    const width=video.videoWidth,height=video.videoHeight;
    if(!((width===1280&&height===720)||(width===720&&height===1280)))throw error();
    const picture=document.createElement('canvas');
    picture.width=width;picture.height=height;
    const context=picture.getContext('2d');
    context.drawImage(video,0,0);
    const data=context.getImageData(0,0,width,height);
    const thumb=document.createElement('canvas');
    thumb.width=width/4;thumb.height=height/4;
    thumb.getContext('2d').drawImage(picture,0,0,thumb.width,thumb.height);
    picture.width=picture.height=1;
    return {data,thumb};
  }finally{
    video.removeAttribute('src');video.load();
  }
}

function mark(thumb,area,cols){
  const canvas=document.createElement('canvas');
  canvas.width=thumb.width;canvas.height=thumb.height;
  canvas.setAttribute('aria-hidden','true');
  const pen=canvas.getContext('2d');
  pen.drawImage(thumb,0,0);
  if(area>=0){
    const w=thumb.width/cols,h=thumb.height*cols/12;
    const x=area%cols*w,y=Math.floor(area/cols)*h;
    for(const [color,size] of [['#14171d',5],['#ffcb69',2]]){
      pen.strokeStyle=color;pen.lineWidth=size;
      pen.strokeRect(x+3,y+3,w-6,h-6);
    }
  }
  return canvas;
}

export function movieStudy(get,movies,watch){
  const panel=get('meter'),line=get('meter-status'),choices=get('area');
  const list=get('readings'),role=get('expert'),ask=get('consult');
  let job,records,baseline,current,choice,index=0,spot=-1,offset,fps,shot,frame,cols,blocked;
  function reset(){
    job?.abort();job=records=baseline=null;
    line.textContent='';
    get('meter-tools').hidden=true;
    list.replaceChildren();
    ask.removeAttribute('href');
    get('finding').textContent='';
    panel.open=false;
    panel.hidden=!movies.has('base');
  }
  function offer(){
    const {key,value}=records[index];
    const row=spot<0?0:1+Math.floor(spot/cols),col=spot<0?0:1+spot%cols;
    const {before,after,change,low,high}=value;
    const hash='#bloodshot-g-'+[fps,shot,frame,cols,row,col,before,after,change,Math.round(low*10),Math.round(high*10)].join('-');
    const sentence=movieNote(hash);
    const label=description(movies.get(key).scene);
    get('examining').textContent='Ask about '+label;
    get('finding').textContent=sentence??'Check this frame again.';
    if(sentence)ask.href=get('ask').dataset.team+role.value+hash;
    else ask.removeAttribute('href');
  }
  function show(){
    list.replaceChildren();
    const original=document.createElement('button');
    original.className='quiet';original.type='button';
    original.disabled=blocked;
    const title=document.createElement('strong');
    title.textContent='Original';
    original.append(mark(baseline,spot,cols),title,document.createTextNode('Same frame · no adjustment'));
    original.setAttribute('aria-pressed',String(current==='base'));
    original.onclick=()=>{
      if(blocked)return;
      watch('base',offset/fps);
      get('movie').scrollIntoView({block:'nearest'});
    };
    list.append(original);
    for(const item of records){
      const {key,thumb,report}=item;
      const v=item.value=lightValues(spot<0?report.all:report.areas[spot]);
      const button=document.createElement('button');
      const name=document.createElement('strong'),info=document.createElement('span');
      name.textContent=nameOf(movies.get(key).scene);
      info.textContent='Brightness '+v.before+' → '+v.after+' · New clipping '+v.clipped+'%';
      button.type='button';button.className='quiet';
      button.title=description(movies.get(key).scene);
      button.disabled=blocked;
      button.setAttribute('aria-pressed',String(current===key));
      button.append(mark(thumb,spot,cols),name,info);
      button.onclick=()=>{
        if(blocked)return;
        watch(key,offset/fps);
        get('movie').scrollIntoView({block:'nearest'});
      };
      list.append(button);
    }
    offer();
  }
  function select(key,lock){
    blocked=lock;
    if(!records)return;
    const n=records.findIndex(item=>item.key===key);
    if(n>=0)index=n;
    for(const [i,button] of [...list.children].entries()){
      button.disabled=lock;
      button.setAttribute('aria-pressed',String(i===n+1));
    }
    offer();
  }
  async function check(){
    if(!panel.open||panel.hidden||job||records)return;
    const controller=job=new AbortController();
    const read=url=>sample(url,offset,fps,controller.signal);
    line.textContent='Reading frame '+frame+' from the rendered movies on this device…';
    try{
      const {data,thumb:base}=await read(movies.get('base').url);
      const result=[];
      for(const [key,take] of movies)if(take.scene){
        const other=await read(take.url);
        controller.signal.throwIfAborted();
        if(other.data.width!==data.width||other.data.height!==data.height)throw error();
        const report=lightMeters(data,other.data.data);
        result.push({key,report,thumb:other.thumb});
      }
      if(job!==controller)return;
      records=result;
      baseline=base;
      cols=records[0].report.cols;
      choices.replaceChildren(new Option('Whole frame','-1'));
      for(let i=0;i<12;i++)choices.add(new Option('Row '+(1+Math.floor(i/cols))+' · Column '+(1+i%cols),String(i)));
      choices.value=String(spot);
      index=Math.max(0,records.findIndex(i=>i.key===choice));
      show();
      get('meter-tools').hidden=false;
      line.textContent='Compared with the original at f'+frame+'. Choose a result to see B in the player.';
    }catch{
      if(job===controller){records=null;line.textContent=error().message+' Close and reopen this check to retry.';}
    }finally{if(job===controller)job=null;}
  }
  panel.ontoggle=()=>{if(panel.open)check();else if(job){job.abort();job=null;}};
  choices.onchange=()=>{if(records){spot=Number(choices.value);show();}};
  role.onchange=()=>{if(records)offer();};
  return {reset,
    sync(key,busy,last){current=key;choice=last;select(key,busy);},
    update(scene,range){
      reset();
      if(panel.hidden)return;
      ({frame,fps,number:shot}=scene);
      offset=frame-range.first;
      spot=[...get('grid').children].findIndex(el=>el.getAttribute('aria-pressed')==='true');
    }
  };
}
