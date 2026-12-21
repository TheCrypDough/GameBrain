import {topics,letter,readPackage,cleanPackage,exportPackage} from './feedback.mjs';
import {composeFeedback} from './compose-feedback.mjs';
import {trace} from '../frame-notes/draw.mjs';

const root=document.querySelector('[data-cover-feedback]');
if(root)start(root);

function start(root){
  const {cards,path,groups:saved,archived,parent,chosen}=JSON.parse(root.dataset.coverFeedback);
  const digests=cards.map(c=>c.digest),q=k=>root.querySelector('[data-cf-'+k+']');
  const file=q('file'),note=q('note'),image=q('image'),canvas=q('mark');
  const save=q('save'),target=q('target'),include=q('include'),all=q('all');
  const say=text=>{q('status').textContent=text;};
  const error=text=>{q('error').textContent=text;};
  let groups=[],rows=[],held=0,at=0,busy=false,visible=true;
  const selected=new Set(),changes=new Set();
  const writer=!saved&&composeFeedback(root,{cards,say,error,persist,path});
  const dirty=()=>busy||changes.size>0||!saved&&(selected.size>0||writer.dirty());
  const leave=e=>{if(dirty()){e.preventDefault();e.returnValue='';}};
  window.addEventListener('beforeunload',leave);
  if(q('history'))q('history').onchange=e=>location.assign(path+(e.target.value?'/'+e.target.value:''));

  function paint(){
    const mark=rows[at]?.item.marks[0];
    const w=image.clientWidth,h=image.clientHeight;
    canvas.hidden=!mark||!visible||!image.naturalWidth;
    if(canvas.hidden||!w||!h)return;
    const scale=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale);
    const context=canvas.getContext('2d');
    context.scale(scale,scale);trace(context,mark,w,h);
  }
  new ResizeObserver(paint).observe(image);
  image.onload=paint;
  image.onerror=()=>{error('Check the pinned picture and reopen this review.');canvas.hidden=true;};
  q('toggle').onclick=()=>{
    const toggle=q('toggle');
    visible=!visible;
    toggle.textContent=visible?'Hide mark':'Show mark';paint();
  };
  function matched(){
    return rows.filter(r=>r.group.index!==null);
  }
  function refresh(){
    const count=selected.size,ready=matched().length;
    const totals=[rows.length+(rows.length===1?' note':' notes')];
    if(saved)totals.push(rows.filter(r=>!r.item.resolved).length+' open');
    if(changes.size)totals.push(changes.size+' unsaved');
    if(count||!saved)totals.push(count+(saved?' for download':' selected'));
    const missing=rows.length-ready;
    if(missing)totals.push(missing+(missing===1?' needs':' need')+' a title match');
    if(held)totals.push(held+' held back because the picture, ID or note could not be verified');
    say(totals.join(' · '));
    for(const [i,{group,item}] of rows.entries()){
      note.options[i].textContent=(i+1)+'. '+group.label+' · '+topics[item.category]+
        (item.resolved?' · Done':'')+(group.index===null?' · Match title':'')+(selected.has(item)?' ✓':'');
    }
    all.disabled=ready===0;all.textContent=count&&count===ready?'Clear selection':'Select all matched';
    if(save)save.disabled=saved?!changes.size:!count;
    if(saved){
      q('download').disabled=!count;
      q('crew').hidden=!!changes.size;
      q('disclosure').hidden=!!changes.size;
    }
    if(rows.length)include.checked=selected.has(rows[at].item);
  }
  function show(){
    const {item,group}=rows[at],index=group.index,matched=index!==null;
    const preview=matched?index:group.matches[0];
    note.selectedIndex=at;
    q('prev').disabled=at===0;q('next').disabled=at===rows.length-1;
    q('position').textContent=(at+1)+' of '+rows.length;
    q('text').textContent=item.text;q('text').scrollTop=0;
    q('text').tabIndex=q('text').scrollHeight>q('text').clientHeight?0:-1;
    q('topic').textContent=topics[item.category]+(item.resolved?' · Done':' · Open');
    if(q('resolve'))q('resolve').textContent=item.resolved?'Reopen':'Mark done';
    include.disabled=!matched;
    q('title').textContent=group.authored?'Cover '+group.label:'Their '+group.label+' → '+(matched?'Your '+letter(index):'Choose a title');
    const mark=item.marks[0],point=mark?.points[0];
    const alt=point?mark.kind+' starting at '+Math.round(point.x*100)+'% across and '+Math.round(point.y*100)+'% down':'No mark';
    visible=true;q('toggle').textContent='Hide mark';q('toggle').hidden=!mark;
    q('match').hidden=!!saved||!group.manual;
    if(group.manual){
      target.replaceChildren(new Option('Check the title…',''));
      for(const i of group.matches){
        const opt=new Option(letter(i)+' · '+cards[i].title,String(i));
        opt.disabled=groups.some(g=>g!==group&&g.index===i);
        target.append(opt);
      }
      target.value=matched?String(index):'';
    }
    q('caption').textContent=matched?cards[index].title+(index===chosen?' · Your pick':''):
      'Identical image files. Match this reviewer’s letter to the intended title first.';
    image.alt='Original picture for '+group.label+'. '+alt+'.';
    if(image.getAttribute('src')!==cards[preview].url){canvas.hidden=true;image.src=cards[preview].url;}
    else paint();
    refresh();
  }
  function open(items){
    groups=items;
    rows=groups.flatMap(group=>{
      if(!saved)group.manual=group.index===null;
      return group.notes.map(item=>({group,item}));
    });
    at=0;selected.clear();changes.clear();
    q('desk').hidden=!rows.length;
    note.replaceChildren(...rows.map(()=>new Option()));
    if(rows.length)show();
    else say(held?'No matching notes. '+held+' held back. Use the original image files and a review with fingerprints.':
      'This file contains no notes.');
  }
  q('prev').onclick=()=>{if(at>0){at--;show();}};
  q('next').onclick=()=>{if(at+1<rows.length){at++;show();}};
  note.onchange=()=>{at=note.selectedIndex;show();};
  target.onchange=()=>{
    const group=rows[at].group;
    for(const item of group.notes)selected.delete(item);
    group.index=target.value===''?null:Number(target.value);show();
  };
  include.onchange=()=>{
    const {group,item}=rows[at];
    if(include.checked&&group.index!==null)selected.add(item);else selected.delete(item);
    refresh();
  };
  all.onclick=()=>{
    const ready=matched();
    if(ready.length===selected.size)selected.clear();else for(const row of ready)selected.add(row.item);
    refresh();
  };
  if(q('resolve'))q('resolve').onclick=()=>{
    const {item}=rows[at];
    item.resolved=!item.resolved;
    if(changes.has(item))changes.delete(item);else changes.add(item);
    show();
  };
  function selection(){
    return groups.map(g=>({...g,notes:g.notes.filter(n=>selected.has(n))})).filter(g=>g.notes.length);
  }
  if(save)save.onclick=()=>persist(saved?groups:selection(),saved?'progress':'import',save);
  async function persist(items,mode,trigger,after=parent){
    if(busy||trigger.disabled||archived)return;
    error('');
    try{
      const data=JSON.stringify({mode,parent:after,groups:cleanPackage(items,digests)});
      busy=true;root.inert=true;
      const result=await fetch(path,{method:'POST',redirect:'error',body:new URLSearchParams({data}),
        headers:{accept:'application/json'}});
      const answer=await result.json().catch(()=>null);
      if(result.status===409&&mode==='write'&&answer?.latest){
        busy=false;root.inert=false;
        writer.conflict(answer.latest);
        return;
      }
      if(!result.ok||!answer?.id)throw Error(answer?.error||'Check your session before saving again.');
      window.removeEventListener('beforeunload',leave);
      location.assign(path+'/'+answer.id);
    }catch(e){
      busy=false;root.inert=false;error(e.message);trigger.focus();
    }
  }
  if(saved){
    open(saved);
    q('download').onclick=()=>{
      try{
        const data=exportPackage(selection());
        const file=new Blob([JSON.stringify(data)],{type:'application/json'});
        const url=URL.createObjectURL(file),a=document.createElement('a');
        a.href=url;a.download='cover-notes.json';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),30000);
      }catch(e){error(e.message);}
    };
  }else{
    q('clear').onclick=()=>{
      file.value='';file.disabled=false;held=0;open([]);error('');say('');file.focus();
    };
    file.onchange=async()=>{
      const input=file.files[0];
      if(!input||busy)return;
      error('');say('Checking the original pictures…');
      busy=true;file.disabled=true;
      try{
        if(input.size>12*1024*1024)throw Error('Choose a JSON file up to 12 MiB.');
        const review=readPackage(JSON.parse(await input.text()),digests);
        held=review.held;open(review.groups);
      }catch(e){
        say('');error(e instanceof SyntaxError?'Choose a valid review JSON file.':e.message);
      }finally{
        busy=false;
        if(!rows.length){file.value='';file.disabled=false;}
        else note.focus({preventScroll:true});
      }
    };
  }
}
