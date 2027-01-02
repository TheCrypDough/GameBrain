import {recordings} from './stage-cues.mjs';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {StudioError,required} from '../studio-fields.mjs';
import {artwork} from '../motion/artwork.mjs';
import {stageSources,movementFor} from './stage-glb.mjs';
import {stageAudio} from './stage-audio.mjs';
import {verifyLines,packLines} from './inside-line-audio.mjs';
import {stageStory,audienceCues} from './stage-story.mjs';
import {followsStory} from './inside-story.mjs';
import {actorSettings,plateSettings,pieceSettings,stageTime,sceneModels} from './stage.mjs';
import {publicStyle,publicShot} from './stage-style.mjs';
import {publicActing} from './stage-acting.mjs';
import {publicSite} from './stage-site.mjs';
import {perFrame} from './stage-voice.mjs';
import {readLines} from './inside-voice.mjs';
import {firstPlay,readPlay,readRehearsal,clockFor,sides} from './inside-rules.mjs';
import {portableModel,pictureBytes,packMedia} from './inside-media.mjs';
import {castCredits} from './inside-crew.mjs';
import {front} from './inside-markup.mjs';
import {playerScript} from './portable.mjs';

const digest=body=>"'sha256-"+createHash('sha256').update(body).digest('base64')+"'";
const text=raw=>raw.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const source=async path=>(await readFile(new URL(path,import.meta.url),'utf8')).replace(/\r\n?/gu,'\n');

export function sceneMaterials({plan},lines,full=false){
  const mix=full?' in the full performance':' heard on either path';
  const media=[];
  if(lines)media.push('selected recordings of the playable conversation');
  if(plan.site)media.push('landscape settings, weather and position');
  if(plan.plate)media.push('background image');
  if(plan.dressing)media.push('stage objects and their placement');
  if(plan.cues)media.push('mixed sound cues'+mix);
  if(plan.sound)media.push('mixed dialogue'+mix);
  if(sceneModels(plan).length)media.push('full 3D models with embedded textures and animation');
  return media;
}

function publicPicture(record,settings){
  const {plan,cast}=record;
  const {format,set,light,marks,gap,shots,plate,style,piece}=plan;
  const picture={format,set,light,marks,gap,...publicActing(plan,cast.length===2),shots:shots.map(publicShot),a:actorSettings(plan.a),b:actorSettings(plan.b),
    ...(plan.dressing&&{dressing:plan.dressing}),...(plan.site&&{site:publicSite(plan.site)}),
    ...(plate&&{plate:plateSettings(plate)}),...(piece&&{piece:pieceSettings(piece)}),...(style&&{style:publicStyle(style)})};
  return {settings,figures:cast.map(({data})=>({...data,name:''})),plan:picture};
}

export function audibleFrames(record,play){
  const keep=new Uint8Array(record.frames);
  keep.fill(1,0,play.at+1);
  for(const side of sides){
    const part=clockFor(play[side],record);
    if(part)keep.fill(1,part.start,part.end);
  }
  return keep;
}

async function mediaFor(store,p,record,spec,files,check,lines){
  const {plan,frames}=record;
  const media=packMedia();
  if(plan.sound||plan.cues){
    const {mouths,pcm}=await stageAudio(store.filmStage,p,files,plan.sound,frames,plan.balance,plan.cues);
    const keep=spec.settings&&audibleFrames(record,spec.settings);
    for(let i=0;keep&&i<frames;i++){
      if(keep[i])continue;
      pcm.fill(0,i*perFrame,(i+1)*perFrame);
      for(const poses of Object.values(mouths))poses[i]=[0,100];
    }
    spec.mouths=mouths;
    media.put(['audio'],'audio/pcm',Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength));
    check();
  }
  await packLines(store,p,files,lines,spec,media,check);
  if(plan.plate){
    const image=await artwork(store.motion,p,files,plan.plate.version);
    media.put(['plate'],'image/png',await pictureBytes(image.bytes,image.type));
    check();
  }
  const models=await stageSources(store.filmStage,p,files,plan);
  for(const [model,slots] of Map.groupBy([...models.keys()],key=>models.get(key))){
    check();
    if(spec.settings)for(const key of slots)if(key!=='piece')movementFor(spec.plan[key].avatar,model);
    media.put(slots,'model/gltf-binary',await portableModel(model.bytes,media.remaining()));
  }
  return media;
}

// An ordinary saved performance has no player or branch. Its mix spans
// the full cut. Reuse the same audience-only models, picture and voice
// processing without requiring a web revision or generating a web page.
export async function stagePacket(store,p,record,files,check){
  const scene=publicPicture(record);
  const media=await mediaFor(store,p,record,scene,files,check);
  return {scene,assets:media.assets()};
}

async function movie(store,p,record,settings,files,check,lines,story){
  const spec=publicPicture(record,settings);
  if(story)spec.cues=story.cues;
  const media=await mediaFor(store,p,record,spec,files,check,lines);
  return packageMovie(spec,settings.name,media);
}

export async function branchMovie(store,p,rows,title,targets,files,check,compiled){
  const scenes=[],collection=[];
  let room=packMedia().remaining();
  for(const {record,settings,lines,cues} of rows){
    const spec=publicPicture(record,settings);
    if(cues)spec.cues=cues;
    const pack=await mediaFor(store,p,record,spec,files,check,lines);
    room-=pack.size();
    if(room<0)throw new StudioError('Keep the film under 48 MiB of media. Shorten the branch or use smaller models and pictures.',413);
    scenes.push(spec);
    collection.push(pack);
    check();
  }
  return packageMovie({scenes,targets,compiled},title,{
    *parts(){for(const [index,media] of collection.entries())yield* media.parts(index);}
  });
}

// A pitch rehearsal can contain only Studio stand-ins and stock settings.
export function starterMovie(stage,{plan,a,b}){
  if(plan.plate||plan.site||plan.piece||plan.sound||plan.cues||sceneModels(plan).length)
    throw new StudioError('Use a stand-in scene with no imported media.');
  const cast=[stage.standIn('a',a)];
  if(b)cast.push(stage.standIn('b',b));
  const settings=readPlay(firstPlay(plan),plan,!!b);
  return packageMovie(publicPicture({plan,cast},settings),settings.name,packMedia());
}

async function packageMovie(spec,title,media){
  const branches=Array.isArray(spec.scenes);
  const top=branches?`<div class="ip-path">
    <span data-ip-route aria-live="polite"></span>
    <button data-ip-previous hidden>Previous choice</button>
    <button data-ip-first hidden>From the start</button>
  </div>`:'';
  const next=branches?`<div class="ip-path">
    <button data-ip-next class="ip-main" hidden>Continue →</button>
    <span data-ip-end hidden role="status">End of this path</span>
  </div>`:'';
  const [code,css]=await Promise.all([playerScript('inside'),source('inside.css')]);
  const style=css+`
    html{color-scheme:dark;background:#080c0c}
    body{margin:0 auto;max-width:1280px}
    .ip-front{border:none;border-radius:0}
    .ip-title{padding:14px 14px 0}
    .ip-path{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}
    .ip-path:has(> :not([hidden])){padding:0 14px}
    .ip-path [data-ip-route]{font-size:.96rem;color:var(--dim);overflow-wrap:anywhere;flex:1 0 min(100%,230px)}
    .ip-path [data-ip-end]{color:var(--sea)}
    .ip-title h1{margin:0;font-size:clamp(1.14rem,2vw,1.5rem);letter-spacing:-.03em}
    .ip canvas{max-height:70svh}
    [data-ip-mode=move] canvas{max-height:52svh}
    @media(max-height:560px) and (min-width:670px){
      [data-ip-mode=move] .ip-front{display:grid;grid-template-columns:minmax(0,1fr) minmax(268px,34%);gap:8px}
      [data-ip-mode=move] .ip-meta,[data-ip-mode=move] .ip-screen,[data-ip-mode=move] .ip-bar{grid-column:1}
      [data-ip-mode=move] .ip-screen{margin:0}
      [data-ip-mode=move] .ip-turn{grid-area:1 / 2 / 4 / 3;border:none}
    }`;
  const policy=`default-src 'none'; script-src ${digest(code)}; style-src ${digest(style)}; img-src blob:; connect-src blob:; base-uri 'none'; form-action 'none'`;
  const data=JSON.stringify(spec).replaceAll('<','\\u003c');
  const page=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${text(title)}</title><style>${style}</style></head>
<body><main class="ip" data-ip><header class="ip-title"><h1>${text(title)}</h1></header>${top}${front()}${next}</main>
<script type="application/json" id="picture">${data}</script>`;
  return Buffer.concat([Buffer.from(page),...media.parts(),Buffer.from(`<script type="module">${code}</script></body></html>`)]);
}

export function playRecord(store,p,record,id){
  const {build,label}=store.revisionWebBuild(p,id);
  const item=build.inside;
  if(!item||item.take!==record.take||item.scene!==record.id||build.provenance?.source!=='interactive-scene')
    throw new StudioError('Open this revision from its saved scene.',404);
  const settings=readPlay(item.settings,record.plan,record.cast.length===2);
  if(item.speaker!==undefined)store.workflowOutputs.speaker(p,item.speaker,settings.talk??null);
  return {id,label,crew:item.crew,speaker:item.speaker,settings,lines:readLines(settings,item.lines),decision:item.decision};
}

function reference(crew){
  if(!crew)return;
  return {id:crew.id,mission:crew.mission,items:crew.items.map(({task,key})=>({task,key})),...(crew.basis&&{basis:crew.basis})};
}

export function creditedRehearsal(draft){
  return draft&&{id:'rehearsal.'+draft.id,settings:draft.settings,crew:draft.crew};
}

function checkedCredits(store,p,record,settings,receipt){
  const basis=receipt?.basis;
  if(basis!==undefined&&(typeof basis!=='string'||!basis))throw new StudioError('Reopen the credited revision.');
  let source;
  if(basis)source=basis.startsWith('rehearsal.')?
    creditedRehearsal(store.filmStage.rehearsals.open(p,record.id,basis.slice(10))):
    playRecord(store,p,record,basis);
  return castCredits(store,p,record,settings,receipt,source);
}

export async function saveRehearsal(tools,p,record){
  const {store,formData,request,response,reply}=tools;
  const {data}=await formData(request,98304,['data']);
  let body,settings,parked,incomplete=false;
  const pair=record.cast.length===2;
  try{
    body=JSON.parse(data);
    settings=readRehearsal(body.settings,record.plan,pair);
    if(body.parked!==undefined){
      if(settings.talk)throw Error('Keep only one conversation in this rehearsal.');
      parked=readRehearsal({...settings,talk:body.parked},record.plan,pair).talk;
    }
  }catch(e){throw new StudioError(e instanceof SyntaxError?'Check this rehearsal.':e.message);}
  try{readPlay(settings,record.plan,pair);}catch{incomplete=true;}
  const {note,department}=body;
  if(typeof note!=='string'||note.length>190||!note.isWellFormed()||/\p{Cc}/u.test(note.replace(/[\t\n]/gu,''))||
     !(department==='film'||department==='meeting'&&pair))
    throw new StudioError('Check the crew and keep your note within 190 characters.');
  tools.check();
  const result=store.filmStage.rehearsals.keep(p,record.id,body.id,body.parent,()=>{
    const speaker=body.speaker===undefined?undefined:store.workflowOutputs.speaker(p,body.speaker,settings.talk??null).id;
    const lines=verifyLines(store,p,parked?{...settings,talk:parked}:settings,body.lines);
    const crew=checkedCredits(store,p,record,settings,body.crew);
    let decision;
    if(body.fromRevision!==undefined){
      if(body.parent!==null)throw new StudioError('Choose a single starting point for this rehearsal.');
      decision=playRecord(store,p,record,body.fromRevision).decision;
      if(!decision)throw new StudioError('Open a revision with a story track.',409);
    }
    return {settings,parked,note,department,speaker,lines,crew,incomplete,decision};
  });
  return reply(response,{...result,incomplete},201);
}

let packing=false;
// A captioned build has its own consent. A source is always a saved
// rehearsal or an earlier playable revision of this exact performance.
function confirmCaptions(store,p,record,settings,body){
  if(body.captions===undefined){
    if(body.includeCaptions)throw new StudioError('Choose a saved story rehearsal first.');
    return;
  }
  const {source,decision}=body.captions??{};
  if(body.includeCaptions!==true||typeof source!=='string'||typeof decision!=='string')
    throw new StudioError('Review both payoffs before including story captions.');
  const saved=source.startsWith('rehearsal.')?
    store.filmStage.rehearsals.open(p,record.id,source.slice(10)):
    playRecord(store,p,record,source);
  if(saved.decision!==decision)throw new StudioError('Use the review attached to this rehearsal.',409);
  const {cues}=stageStory(store.storyLab,p,decision);
  if(!followsStory(cues,stageTime(record.plan),settings))
    throw new StudioError('The choice or its timing changed. Restore it or leave the story captions out.',409);
  return {decision,cues:audienceCues(cues)};
}

export async function buildInside(tools,p,record){
  const {store,libraryFiles,webBuilds,formData,request,response,reply}=tools;
  if(!webBuilds)throw new StudioError('Enable browser builds on this Studio host.',409);
  const {data}=await formData(request,98304,['data']);
  let body,settings;
  try{
    body=JSON.parse(data);
    settings=readPlay(body.settings,record.plan,record.cast.length===2);
  }catch(err){throw new StudioError(err instanceof SyntaxError?'Check this direction file.':err.message);}
  if(typeof body.label!=='string'||!body.label.isWellFormed()||/\p{Cc}/u.test(body.label)||
    typeof body.request!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(body.request))
    throw new StudioError('Name this playable revision and try again.');
  const label=required(body.label,'Revision label',80);
  if(sceneMaterials(record).length&&body.include!==true)throw new StudioError('Confirm the media to include in this copy.');
  const check=()=>{
    tools.check();
    if(response.destroyed)throw new StudioError('The stage disconnected.',409);
  };
  check();
  const {id:scene,take}=record;
  const verifySpeaker=()=>body.speaker===undefined?undefined:
    store.workflowOutputs.speaker(p,body.speaker,settings.talk??null).id;
  const speaker=verifySpeaker();
  if(body.lines!==undefined&&body.includeLines!==true)
    throw new StudioError('Confirm which conversation recordings to include in this copy.');
  const lines=verifyLines(store,p,settings,body.lines);
  const story=confirmCaptions(store,p,record,settings,body);
  const prior=store.filmStage.built(p,body.request);
  if(prior){
    const saved=playRecord(store,p,record,prior);
    if(saved.decision!==story?.decision||saved.label!==label||saved.speaker!==speaker||JSON.stringify(saved.lines)!==JSON.stringify(lines)||
        JSON.stringify(saved.settings)!==JSON.stringify(settings)||
        JSON.stringify(reference(saved.crew))!==JSON.stringify(body.crew))
      throw new StudioError('This request already saved a different direction.',409);
    await webBuilds.verify(store.revisionWebBuild(p,prior).build);check();
    return reply(response,{id:prior});
  }
  const resolve=()=>checkedCredits(store,p,record,settings,body.crew);
  const crew=resolve();
  return packScene(async()=>{
    const content=await movie(store,p,record,settings,libraryFiles,check,lines,story);
    check();
    const id=await webBuilds.assemble([{path:'index.html',content}],build=>{
      check();
      // Recheck each pin after media conversion and before the SQLite write.
      scenePins(store,p,record);
      if(story)confirmCaptions(store,p,record,settings,body);
      verifySpeaker();
      verifyLines(store,p,settings,lines);
      if(crew&&JSON.stringify(crew)!==JSON.stringify(resolve()))
        throw new StudioError('The crew changed. Review these replies again.',409);
      return store.addRevision(p,{label,destination:'browser',
        notes:`Playable scene ${record.number}. Take control after frame ${settings.at+1} and try both paths. Check each reaction and ending.`},
        null,null,{...build,inside:{scene,take,settings,request:body.request,...(story&&{decision:story.decision}),...(lines&&{lines}),...(speaker&&{speaker}),...(crew&&{crew})},
          provenance:{source:'interactive-scene',engine:'three',version:1,offlineHtml:true}});
    });
    return reply(response,{id},201);
  });
}

export function scenePins(store,p,record){
  for(const [,model] of sceneModels(record.plan))store.filmStage.model(p,model.version);
  for(const voice of recordings(record.plan.sound,record.plan.cues))store.filmStage.voice(p,voice.version);
  if(record.plan.plate&&!store.motion.images(p).some(item=>item.id===record.plan.plate.version))
    throw new StudioError('Reattach the original background first.',409);
}

export async function packScene(run){
  if(packing)throw new StudioError('A scene is being packaged. Try again when it has finished.',409);
  packing=true;
  try{return await run();}finally{packing=false;}
}
