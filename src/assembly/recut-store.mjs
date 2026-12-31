import {randomUUID} from 'node:crypto';
import {StudioError,required} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {editClock} from '../joins/timing.mjs';
import {verifyCaptions} from '../captions.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {purposes,alternates} from './recut-options.mjs';
import {recutAsks,recutPick} from './recut-exercise.mjs';

const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value);
function ensure(ok,text='Choose an order on the original cut.',code=400){
  if(!ok)throw new StudioError(text,code);
}
function parse(subject){
  ensure(typeof subject==='string'&&subject.length<140);
  const [kind,id,stamp,fps,aim,index,...rest]=subject.split('.');
  ensure(kind==='recut'&&uuid(id)&&/^[a-f0-9]{64}$/u.test(stamp)&&['24','30'].includes(fps)&&
    Object.hasOwn(purposes,aim)&&/^(?:[0-9]|[12][0-9]|3[01])$/u.test(index)&&!rest.length);
  return {id,stamp,rate:+fps,aim,focus:+index};
}

export function recutPath(subject,token){
  const {id}=parse(subject);
  const params=new URLSearchParams({trial:subject});
  if(token)params.set('discussion',token);
  return '/content/cuts/'+id+'/recut?'+params+(token?'#sequence-team':'');
}

export function recutStore(db,write,{read,copyTimeline,maxSourceBytes,maxDuration}){
  function trial(p,id,subject){
    const {id:source,stamp,rate,aim,focus}=parse(subject);
    ensure(source===id);
    const live=read(p,id);
    ensure(live.stamp===stamp,'This order belongs to an earlier cut. Check the current timeline first.',409);
    const {clips}=live.data;
    ensure(focus<clips.length-(aim==='control'?1:0)&&clips.length<=32);
    const menu=alternates(clips,focus,aim);
    return {...live,rate,menu,aim,focus,subject};
  }
  function open(p,id,{subject,token=null,aim='reveal',shot,from,fps}={}){
    if(!subject){
      ensure(token===null&&Object.hasOwn(purposes,aim));
      ensure(fps===undefined||['24','30'].includes(fps),'Choose 24 or 30 fps.');
      const current=from===undefined?read(p,id):trial(p,id,from);
      const {stamp,data,savedRate}=current;
      // Raw imports may not carry a Studio render rate. Prefer an exact
      // edit grid when only 24 fits. Do not infer the camera frame rate.
      const rate=fps??(from?current.rate:savedRate)??(
        editClock(data.clips,24).exact&&!editClock(data.clips,30).exact?24:30);
      const count=data.clips.length-(aim==='control'?1:0);
      ensure(shot===undefined||/^(?:[1-9]|[12][0-9]|3[0-2])$/u.test(shot)&&+shot<=data.clips.length);
      const focus=Math.min((shot??2)-1,count-1);
      subject=['recut',id,stamp,rate,aim,focus].join('.');
    }
    const key=parse(subject);
    ensure(key.id===id);
    const post=discussionFor(db,p,subject,1,token);
    let live;
    try{live=trial(p,id,subject);}
    catch(error){
      if(!post||!(error instanceof StudioError)||error.status!==409)throw error;
      return {historical:true,subject,warning:error.message,post,...key};
    }
    const {title,rate,focus:index,tracks,menu,data}=live;
    if(post)for(const row of post.replies)row.pick=recutPick(menu,row);
    return {title,rate,focus:index,aim:live.aim,tracks,menu,post,subject,request:randomUUID(),
      clips:data.clips.map(({title,asset_id,version_id,start_ms,end_ms})=>({title,asset_id,version_id,start_ms,end_ms}))};
  }
  function resolve(p,subject,source){
    const {id}=parse(subject);
    ensure(source===undefined||source===id);
    return trial(p,id,subject);
  }
  function save(p,id,input){
    const {subject,choice,tracks,request,discussion}=input;
    const key=parse(subject);
    ensure(uuid(request)&&key.id===id&&['keep','omit'].includes(tracks)&&typeof choice==='string'&&
      (!discussion||typeof discussion==='string'&&discussion.length<50));
    const title=required(input.title,'Alternate title',100);
    ensure(title.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(title),'Give the alternate a one-line title.');
    const copyTracks=tracks==='keep';
    return write(()=>{
      const prior=db.prepare(`SELECT t.cut,t.settings,s.project_id FROM cut_trim t
        JOIN content_cut s ON s.id=t.source WHERE t.request=?`).get(request);
      if(prior){
        const saved=JSON.parse(prior.settings);
        ensure(prior.project_id===p&&saved.title===title&&saved.copyTracks===copyTracks&&
          saved.sequence?.subject===subject&&saved.sequence.choice===choice&&saved.sequence.discussion===(discussion||null),
          'This request already saved a different edit. Reopen the original.',409);
        return prior.cut;
      }
      const {menu,stamp,rate,data}=trial(p,id,subject);
      if(discussion)discussionFor(db,p,subject,1,discussion);
      const picked=menu.find(m=>m.key===choice&&m.key!=='keep');
      ensure(picked,'Choose a different shot order for the alternate.');
      const clips=picked.order.map(i=>data.clips[i]);
      const duration=clips.reduce((n,c)=>n+c.end_ms-c.start_ms,0);
      ensure(duration<=maxDuration,'Keep the sequence within twenty minutes.');
      const recipe={format:data.format,clips};
      if(copyTracks){
        ensure(data.narration||data.audioCues.length||data.captions,'There are no extra tracks to keep.');
        ensure(data.audioCues.every(c=>c.at_ms+c.end_ms-c.start_ms<=duration),'A cue goes past the cut. Check its time before keeping extra tracks.',409);
        if(data.captions)verifyCaptions(data.captions,duration);
        recipe.narration=data.narration;
        recipe.audioCues=data.audioCues;
      }
      const sources=[...clips,...(recipe.audioCues??[]),...(recipe.narration?[recipe.narration]:[])];
      const sizes=new Map(sources.map(s=>[s.version_id,s.size]));
      ensure([...sizes.values()].reduce((n,v)=>n+v,0)<=maxSourceBytes,'The source versions exceed 512 MiB.');
      const next=copyTimeline(p,recipe,copyTracks&&data.captions?JSON.stringify(data.captions):null,undefined,title);
      const original=data.clips.map(({id,version_id,start_ms,end_ms})=>({id,version_id,start_ms,end_ms}));
      const settings={rate,copyTracks,title,sequence:{subject,order:picked.order,choice,discussion:discussion||null}};
      db.prepare('INSERT INTO cut_trim VALUES (?,?,?,?,?,?)').run(request,id,next,stamp,JSON.stringify(settings),JSON.stringify(original));
      return next;
    });
  }
  return {open,resolve,save};
}

export const recutReview={
  label:'Shot order',
  reference(content,p,subject){
    content.joins.recut.resolve(p,subject);
    return {version:1};
  },
  view(store,p,subject){
    const {aim,focus,menu,data}=store.content.joins.recut.resolve(p,subject);
    const title=purposes[aim]+' · Shot '+(focus+1);
    const lengths=data.clips.map(c=>c.end_ms-c.start_ms);
    const assembly=[title+'. Original shot lengths in milliseconds, in order · '+lengths.join(', ')+'.',
      'Move only shot '+(focus+1)+'. Keep each trim and its sound.'+(aim==='control'?' Keep shot '+lengths.length+' last for the player.':'')];
    const choices=Object.fromEntries(menu.map(m=>[m.key,m.name]));
    const basic=reviewQuestions([...assembly,'Try one order and one check. No media is attached.',
      'Available · '+Object.values(choices).join(' / ')+'.'],recutAsks(aim));
    basic.parts.recut=choices;
    return {title,version:1,assembly,...basic,link:recutPath(subject),reopen:'Compare shot orders',
      disclosure:'The team gets the purpose, shot numbers, lengths and allowed moves. No pictures, sound, captions or file names are attached.'};
  }
};
