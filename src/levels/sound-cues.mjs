import {replies} from '../quest/replies.mjs';
import {lineMotion} from '../figure/stage-voice.mjs';
import {StudioError} from '../studio-fields.mjs';
import {hz,maxTime} from '../sound-edit/mix.mjs';
import {inspectMix} from '../sound-edit/pcm.mjs';
import {levelEvents,questFootage} from './events.mjs';

// Sound is independent of the one-time cinematic triggers. A failed jump
// or a blocked shot makes no noise. A later successful attempt still can.
export function soundEvents(genre){
  switch(genre){
    case 'scroll':return [['jump','Jump'],['land','Land'],['collect','Collect a spark'],...levelEvents.scroll.slice(1)];
    case 'stealth':return [['pickup','Pick up a key'],['spotted','Patrol alert'],...levelEvents.stealth.slice(2)];
    case 'shooter':return [['fire','Fire a pulse'],['beacon','Light a beacon'],...levelEvents.shooter.slice(2)];
    case 'quest':return questFootage;
    case 'life':case 'voxel':return levelEvents[genre];
    default:throw new StudioError('Choose a Level Studio game.');
  }
}

// Speech follows dialogue state. It is never a film trigger or an action hint.
export function cueEvents(genre){
  const actions=soundEvents(genre);
  if(genre!=='quest')return actions;
  return [...actions,...Object.entries(replies).map(([cue,[role,label]])=>
    ['say-'+cue,(role==='keeper'?'Keeper':'Ally')+' voice · '+label])];
}

function expect(value){
  if(!value)throw new StudioError('Match each game event to one pinned sound and a short caption.');
}
export function readCues(genre,rows){
  const labels=new Map(cueEvents(genre)),seen=new Set();
  expect(Array.isArray(rows)&&rows.length<=(genre==='quest'?17:8));
  let effects=0;
  return rows.map(row=>{
    expect(row&&typeof row==='object'&&Object.keys(row).length===3);
    const {event,version,caption}=row;
    expect(labels.has(event)&&!seen.has(event)&&typeof version==='string'&&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(version)&&
      typeof caption==='string'&&caption.length<=80&&caption.isWellFormed()&&!/\p{Cc}/u.test(caption));
    if(!event.startsWith('say-'))expect(++effects<=8);
    seen.add(event);
    return {event,version,caption:caption.trim()};
  }).sort((a,b)=>a.event<b.event?-1:1);
}

// An older level can be reopened to repair an unpinned mix. New saves,
// downloads and builds must point to the exact versions in this project.
export function checkCues(db,p,cues){
  if(!cues.length)return;
  const get=db.prepare(`SELECT v.size FROM project_library_version p JOIN library_version v ON p.version_id=v.id
    WHERE p.project_id=? AND v.id=? AND v.preview='audio/wav' AND v.tool='GameBrain · Sound edit'`);
  let bytes=0;
  for(const id of new Set(cues.map(c=>c.version))){
    const asset=get.get(p,id);
    if(!asset)throw new StudioError('Restore or replace the missing sound pin in this project.',409);
    bytes+=asset.size-44;
  }
  if(bytes>maxTime*hz*4)throw new StudioError('Use up to 30 seconds across distinct sound edits. Reuse a cue or shorten one in Sound edit.');
}

export function cueChoices(store,p,take){
  const origins=store.library.voiceExcerpts.sources(p);
  const source=store.library.soundEditCatalog(p),seen=new Set(),repeated=new Set();
  for(const row of source){
    if(seen.has(row.title))repeated.add(row.title);
    seen.add(row.title);
  }
  const catalog=source.map(v=>({
    ...(origins.has(v.version_id)&&{source:origins.get(v.version_id)}),
    timing:store.content.voiceTiming(p,v),
    id:v.version_id,title:v.title+' · '+v.label.split(' · ').at(-1)+(repeated.has(v.title)?' · '+v.version_id.slice(0,6):''),
    url:'/studio/library/assets/'+v.asset_id+'/versions/'+v.version_id+'/preview',size:v.size
  }));
  const cues=take?.sounds??[];
  for(const {version} of cues){
    if(!catalog.some(v=>v.id===version))catalog.push({id:version,title:'Missing pin · '+version.slice(0,6)});
  }
  return {catalog,cues};
}

export async function gameSounds(store,p,take,libraryFiles,check){
  if(!take.sounds?.length)return null;
  if(!libraryFiles)throw new StudioError('Enable the Library to include these sounds.',409);
  const cues=readCues(take.genre,take.sounds),labels=new Map(cueEvents(take.genre));
  const ids=[...new Set(cues.map(c=>c.version))],clips=[],lips={};
  let left=maxTime*hz*4;
  for(const id of ids){
    check();
    const row=store.library.soundEditSource(p,id);
    if(row.size>left+44)throw new StudioError('Use up to 30 seconds of sound edits.');
    left-=row.size-44;
    const parts=[];
    for await(const chunk of libraryFiles.archiveChunks({...row,id}))parts.push(chunk);
    const bytes=Buffer.concat(parts);
    inspectMix(bytes);
    if(cues.some(c=>c.version===id&&c.event.startsWith('say-'))){
      const timing=store.content.voiceTiming(p,row);
      if(timing)lips[clips.length]=lineMotion(new DataView(bytes.buffer,bytes.byteOffset,bytes.length),timing);
    }
    clips.push(bytes.toString('base64'));
  }
  check();
  for(const id of ids)store.library.soundEditSource(p,id);
  return {clips,...(Object.keys(lips).length&&{lips}),actions:cues.map(c=>({event:c.event,clip:ids.indexOf(c.version),caption:c.caption||labels.get(c.event)}))};
}
