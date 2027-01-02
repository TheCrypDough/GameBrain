import {contactSheet} from './contact-sheet.mjs';
import {compare} from './compare.js';
import {filing} from './bins.js';
import {selects} from './selects.mjs';

// Search only the current project's index in this tab. Fetch a video
// when the creator asks to see it, and release it on selection changes.
const root=document.querySelector('[data-fp-files]');
const get=name=>root.querySelector('[data-fp-'+name+']');
const files=JSON.parse(root.dataset.fpFiles),base=root.dataset.base;
root.dataset.fpFiles='';
const media='media' in root.dataset,edit='edit' in root.dataset,direct='direct' in root.dataset;
const search=get('search'),filter=get('filter'),tool=get('tool'),list=get('list'),panel=get('panel');
const small=matchMedia('(max-width:760px)');
const sheet=contactSheet(root,get,list,small);
const size=10,limits=JSON.parse(root.dataset.limits);
let matches=[],page=0,selected,video;
const add=selects(root,get,base,files,limits);
const bins=filing({root,get,base,files,current:()=>selected,results:()=>matches,
  filter:()=>update(),changed:()=>update(page,true)});
const offer=compare(get,bins,()=>preview(selected),small);
const source=f=>f.tool||'Unspecified';
const normalize=value=>value.normalize('NFKC').toLowerCase().trim();
const index=new Map(files.map(f=>[f,normalize([f.title,f.label,source(f),f.filename,f.pinned,
  ...f.cuts.map(c=>c.title),...f.takes.map(t=>t.slate+' '+t.status+' '+t.shotTitle+' '+t.sequence),
  ...f.variants.map(v=>v.code+' '+v.name)].join(' '))]));
for(const key of [...new Set(files.map(source))].sort((a,b)=>a.localeCompare(b)))tool.add(new Option(key,key));
const uses={
  all:()=>true,new:f=>!f.cuts.length,cut:f=>f.cuts.length,many:f=>f.cuts.length>1,mark:f=>f.mark,
  review:f=>f.review,take:f=>f.takes.length,keep:f=>f.takes.some(t=>t.decision==='keep'),
  fix:f=>f.takes.some(t=>t.decision==='fix'),asset:f=>f.variants.length
};
function node(tag,text){
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  return el;
}
function button(text,run){
  const el=node('button',text);
  el.type='button';
  el.onclick=run;
  return el;
}
function link(text,url){
  const el=node('a',text);
  el.href=url;
  return el;
}
function release(){
  if(!video)return;
  const old=video;video=null;
  old.pause();
  old.removeAttribute('src');
  old.load();
}
function inspect(file,marked){
  root.dataset.show='';
  release();
  const movie=video=node('video');
  const message=get('status');
  movie.playsInline=true;
  movie.controls=true;
  movie.setAttribute('aria-label',file.title);
  movie.onerror=()=>{
    if(video===movie)message.textContent='Cannot preview this copy. Check the version in the Library.';
  };
  const {frame,frames,fps}=file.mark??{};
  message.textContent='';
  if(file.mark){
    const recall=get('recall');
    recall.hidden=false;
    recall.textContent='Return to frame '+(frame+1);
    recall.onclick=()=>inspect(file,true);
  }
  if(marked){
    message.textContent='Finding the marked frame…';
    movie.onloadedmetadata=()=>{
      if(video!==movie)return;
      if(!(movie.duration>frame/fps)||Math.abs(movie.duration-frames/fps)>.11){
        message.textContent='The saved timing does not match this copy. Check the Library.';
        return;
      }
      movie.addEventListener('seeked',()=>{
        if(video===movie&&movie.paused&&Math.floor(movie.currentTime*fps)===frame)
          message.textContent='Marked frame '+(frame+1)+' of '+frames+' · '+fps+' fps';
      },{once:true});
      movie.currentTime=(frame+.25)/fps;
    };
    for(const name of ['play','seeking'])movie.addEventListener(name,()=>{if(video===movie)message.textContent=''});
  }
  get('screen').replaceChildren(movie);
  movie.src='/studio/library/assets/'+file.asset+'/versions/'+file.id+'/preview';
  movie.focus({preventScroll:true});
  if(!marked)movie.play().catch(()=>{if(video===movie&&!movie.error)message.textContent='Use the video controls to play this clip.'});
}
function where(file){
  const uses=get('uses');
  uses.replaceChildren();
  const range=v=>v.start/1000+' – '+v.end/1000+' s';
  function group(title,items,entry,clip=false){
    if(!items.length)return;
    const section=node('section');
    section.append(node('h3',title+' · '+items.length));
    const list=node('ul');
    for(const item of items){
      const [name,href,detail]=entry(item);
      const row=node('li');
      row.append(link(name,href),node('span',detail));
      if(clip&&add&&file.size<=limits.maxSourceBytes)row.append(add(file,item,name+' · '+detail));
      list.append(row);
    }
    section.append(list);
    uses.append(section);
  }
  group('Cut placements',file.cuts,c=>[c.title,base+'/cuts/'+c.id,'Shot '+c.position+' · '+range(c)],true);
  group('Logged takes',file.takes,t=>[t.slate+' · '+t.shotTitle,base+'/takes/'+t.board+'/'+t.version+'/'+t.shot+'#take-'+t.id,(t.stage==='test'?'Motion test':'Full take')+' · '+t.status+' · '+range(t)],true);
  group('Asset register',file.variants,v=>[v.code,base+'/register/'+v.id+'#selected',v.name]);
  if(!uses.childElementCount)uses.append(node('p','This version has no rough cut placements, take entries or asset codes in this project.'));
}
function preview(file){
  release();
  get('file-note').textContent='';
  selected=file;
  bins.show(file);
  offer(file);
  get('screen').replaceChildren();
  get('recall').hidden=true;
  get('recall').onclick=null;
  get('work').replaceChildren();
  get('status').textContent='';
  panel.hidden=!file;
  if(!file)return;
  const {id,asset,title,label,pinned,mark,review}=file;
  const receipt='/studio/library/assets/'+asset;
  get('title').textContent=title;
  get('meta').textContent=source(file)+' · Pinned '+pinned;
  get('label').textContent=label+' · '+file.filename+' · '+(file.size/1048576).toFixed(2)+' MiB';
  const screen=get('screen');
  if(media){
    screen.append(button('▶  Play clip',()=>inspect(file,false)));
    if(mark)screen.append(button('See frame '+(mark.frame+1),()=>inspect(file,true)));
  }else screen.append(node('p','Connect the Library on your Studio host to preview this file.'));
  get('notice').textContent='';
  const work=get('work');
  const short=mark&&mark.frames*10<mark.fps;
  const large=file.size>limits.maxSourceBytes;
  if(edit&&(short||large)){
    get('status').textContent=short?'A rough cut needs at least 0.1 seconds.':
      'For a rough cut, use a video up to '+limits.maxSourceBytes/1048576+' MiB.';
  }else if(edit){
    const cut=link('Start a cut',base+'/assembly?clip='+id);
    cut.className='action';
    work.append(cut,add(file,null,title));
  }
  if(mark){
    const {frame,fps,frames}=mark;
    if(edit&&frames*10>=fps)work.append(link('Log a take',base+'/takes?from='+[id,frame,fps,frames].join('.')));
    if(direct&&frames>=2&&[24,30].includes(fps)){
      const at='?clip='+id+'&at='+frame+'&fps='+fps;
      work.append(link('Reframe',base+'/reframe'+at),link('Follow a detail',base+'/details/new'+at));
    }
  }
  if(media)work.append(link(review?'Frame notes v'+review.version:'Frame notes',base+'/frame-notes/'+id+(review?'/'+review.id:'')));
  work.append(link('Library',receipt+'#version-'+id));
  where(file);
}
function choose(file,item){
  for(const el of list.children)el.removeAttribute('aria-current');
  item.setAttribute('aria-current','true');
  if(selected!==file)preview(file);
  root.dataset.show='';
  if(small.matches){
    get('title').focus({preventScroll:true});
    panel.scrollIntoView({block:'start'});
  }
}
function paint(){
  bins.count(matches.length);
  const from=page*size,entries=matches.slice(from,from+size);
  list.replaceChildren();
  get('pages').hidden=matches.length<=size;
  get('prev').disabled=!page;
  get('next').disabled=from+size>=matches.length;
  get('empty').hidden=!!entries.length;
  get('count').textContent=(matches.length>size?(from+1)+'–'+(from+entries.length)+' of ':'')+matches.length+
    (matches.length===1?' clip':' clips');
  for(const file of entries){
    const el=button(null,()=>choose(file,el));
    el.setAttribute('aria-label',[file.title,file.label,source(file),file.pinned].join(' · '));
    const use=file.cuts.length?file.cuts.length+(file.cuts.length===1?' placement':' placements'):'Outside cuts';
    el.append(node('strong',file.title),node('span',file.label),node('small',use+
      (file.takes.length?' · '+file.takes[0].slate:'')+(file.mark?' · Frame '+(file.mark.frame+1):'')));
    if(selected===file)el.setAttribute('aria-current','true');
    list.append(el);
  }
  sheet(entries);
}
function update(at=0,filing=false){
  const words=normalize(search.value).split(/\s+/u);
  page=at;
  const shown=filing&&root.hasAttribute('data-show');
  get('reset').hidden=!words[0]&&!tool.value&&filter.value==='all'&&!get('bin').value;
  matches=files.filter(f=>bins.matches(f)&&(!tool.value||source(f)===tool.value)&&uses[filter.value](f)&&words.every(w=>index.get(f).includes(w)));
  if(filing){
    const position=matches.indexOf(selected);
    page=position<0?Math.min(page,Math.max(0,Math.ceil(matches.length/size)-1)):Math.floor(position/size);
    if(position<0||!shown)delete root.dataset.show;
    bins.show(selected);
  }else delete root.dataset.show;
  const entry=matches[page*size];
  if(!matches.slice(page*size,page*size+size).includes(selected))preview(entry);
  paint();
}
search.oninput=()=>update();
filter.onchange=tool.onchange=()=>update();
get('reset').onclick=()=>{
  search.value=tool.value=get('bin').value='';
  filter.value='all';
  update();
  search.focus();
};
get('prev').onclick=get('next').onclick=e=>{
  update(page+(e.currentTarget===get('prev')?-1:1));
  list.firstElementChild?.focus();
};
get('back').onclick=()=>{
  preview(selected);
  delete root.dataset.show;
  list.querySelector('[aria-current]')?.focus();
};
window.addEventListener('pagehide',release);
window.addEventListener('pageshow',e=>{if(e.persisted)preview(selected)});
update();
