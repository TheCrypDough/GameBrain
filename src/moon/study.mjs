import {isDeepStrictEqual} from 'node:util';
import {fileURLToPath} from 'node:url';
import {harbor,endingSet} from './lantern.mjs';
import {StudioError} from '../studio-fields.mjs';

export const moonBrief={
  requestId:'9fbd8796-4073-4ce7-be9f-1491deccad4e',media:'film',title:'Thread of Hope',
  description:'A paper moon hangs from a single thread. Its shadow keeps rising.',
  brief:'A child cuts the thread. Hold the shadow still at the window. Compare the sound of paper and scissors with the snip alone.'
};

// An original exercise derived from a saved six-specialist proposal. The
// writing and timing remain usable on a computer with no models installed.
export const moonBoard={
  id:'1106de57-2c81-45cc-979f-5c989f95d69c',title:moonBrief.title,format:'portrait',
  intent:'Feel the bittersweet release, as new beginnings await after loss.',
  name1:'Paper Moon',name2:'Child Cuts',name3:'Shadow Waits',
  picture1:'Paper moon hanging by thread.',
  picture2:'Child snips thread, holding shadow still at window frame.',
  picture3:'The shadow waits at the window. The paper moon lies on the floor.',
  notes1:'Thread rustles gently',notes2:'Snip! Shadow quiets abruptly',notes3:'Silence, shadow still',
  frames1:'30',frames2:'75',frames3:'60'
};

const sources=[
  {filename:'moon.mp4',title:'Paper moon',label:'Picture · 165 frames',size:3540721,
    sha256:'0d9462091ae8f80daa8bca28737600ddaf942d838601226b81cf40be19996303'},
  {filename:'thread.wav',title:'Cotton and paper',label:'Thread · Rustle',size:159106,
    sha256:'e3191a69b4a4bbfdac36306f8f3e8ccdcf4a15f8c671ff3f603dc857323d48f1'},
  {filename:'scissors.wav',title:'Scissors',label:'Blades · Contact',size:29478,
    sha256:'be32b6785d5fa7feb473e2366d02f75261b934f7a077e50c93e5996743d2d7dc'}
];
const tool='GameBrain · Thread of Hope · Original tour';
const missing=()=>{throw new StudioError('Pin the original paper moon, thread, scissors and both movies again in the Library.',409)};
const missingEnding=()=>{throw new StudioError('Pin the original ending and all three sounds in the Library.',409)};
const matches=(file,spec)=>file?.filename===spec.filename&&file.size===spec.size&&file.sha256===spec.sha256;

export function moonLibrary(db,write,saveVersion,pinVersion){
  // The original exercise and each of the endings are independent
  // groups. Rehearsing a sound mix never installs the other two films.
  const main=group(sources,tool,missing);
  const branches=harbor.map(({files,board})=>group(files,tool+' · '+board.id,missingEnding));
  return {...main,branches};

  function group(sources,tool,missing){
    function existing(p){
      if(!db.prepare('SELECT 1 FROM project_brief WHERE project_id=? AND id=?').get(p,moonBrief.requestId))return;
      const rows=db.prepare(`SELECT v.id AS versionId,v.asset_id AS assetId,v.filename,v.size,v.sha256,
        EXISTS(SELECT 1 FROM project_library_version l WHERE l.project_id=? AND l.version_id=v.id) AS pinned
        FROM library_version v WHERE v.tool=? LIMIT 5`).all(p,tool);
      if(!rows.length)return [];
      if(rows.length!==sources.length)return;
      const pins=sources.map(spec=>rows.find(file=>file.pinned&&matches(file,spec)));
      if(pins.every(Boolean))return pins;
    }
    return {existing,save(p,files){
      return write(()=>{
        const prior=existing(p);
        if(!prior)missing();
        if(prior.length)return prior;
        if(files.length!==sources.length||files.some((f,i)=>!matches(f,sources[i])))
          throw new StudioError('Check the bundled picture and sound effects for Thread of Hope.',409);
        return files.map((file,i)=>{
          const {title,label,credit}=sources[i];
          const pin=saveVersion(null,{title,label,tool,credit:credit??(i?'GameBrain · Earshot and FFmpeg':'GameBrain · Blender'),
            rights:'Original tour material for private editing and review.'},file);
          pinVersion(p,pin.versionId);
          return {...pin,size:file.size,sha256:file.sha256};
        });
      });
    }};
  }
}

export function moonChoices([picture,thread,snip],full){
  const clip=from=>({clip:picture.versionId,from,sound:false});
  return [full?{picture:clip(0),effect:{id:thread.versionId,at:4,level:56}}:clip(0),
    {picture:clip(30),effect:{id:snip.versionId,at:41,level:85}},clip(105)];
}

export async function moonSources(store,p,libraryFiles,check,branch){
  const moon=store.library.moon;
  const library=branch===undefined?moon:moon.branches[branch];
  const manifest=branch===undefined?sources:harbor[branch].files;
  let pins=library.existing(p);
  if(!pins)(branch===undefined?missing:missingEnding)();
  if(!pins.length){
    const files=manifest.map(({filename})=>({filename,path:fileURLToPath(new URL(filename,import.meta.url))}));
    pins=await libraryFiles.retainGeneratedFiles(files,copies=>{
      check();
      return library.save(p,copies);
    });
  }
  for(const {versionId:id,size,sha256} of pins)await libraryFiles.verify({id,size,sha256});
  check();
  return pins;
}

export function matchingMoon({store,p,id,source,selected,history}){
  if(!selected||id!==moonBoard.id||!source.standalone)return;
  const pins=store.library.moon.existing(p);
  if(!pins?.length)return;
  const version=full=>history.find(row=>row.pinned&&row.report.quality==='1080p'&&
    isDeepStrictEqual(row.choices,moonChoices(pins,full)))?.versionId;
  const a=version(true),b=version(false);
  if(a&&b&&a===selected.versionId)return {other:b};
}

// This set has a fixed picture edit. Only timing and gain on its two
// original effects can be carried back into the Blender scene.
export function moonSet(store,p,id,version){
  if(!version)return;
  const branch=harbor.findIndex(item=>item.board.id===id);
  if((id!==moonBoard.id&&branch<0)||!store.chapterFilms.origin(p,id,1)?.standalone)return;
  const library=store.library.moon;
  const sources=(branch<0?library:library.branches[branch]).existing(p);
  if(!sources?.length)return;
  let verified;
  try{verified=store.chapterReels.verified(p,id,version)}
  catch(error){
    if(error instanceof StudioError)return;
    throw error;
  }
  const {film,job:{plan}}=verified;
  if(branch>=0)return endingSet(branch,sources,film,plan);
  const [picture,thread,snip]=sources;
  if(plan.format!=='portrait'||plan.frames!==165||plan.shots.some(({start,clip,effect},i)=>
    start!==[0,30,105][i]||clip?.id!==picture.versionId||clip.from!==start||clip.sound||
    effect&&effect.id!==[thread.versionId,snip.versionId][i]))return;
  const cue=(i,at)=>{
    const {effect}=plan.shots[i];
    return effect?{at:effect.at,level:effect.level}:{at,level:0};
  };
  return {plan:{thread:cue(0,4),snip:cue(1,41)},sources:[film,...sources]};
}

export async function downloadMoon({store,p,id,version,layoutExporter,libraryFiles,response,current}){
  const changed=()=>{throw new StudioError('Open a pinned rehearsal of the original three shots with the original sound effects or silence.',409)};
  current();
  const set=moonSet(store,p,id,version);
  if(!set)changed();
  if(!layoutExporter?.moon||!libraryFiles)throw new StudioError('Open the tour with Blender and the Library enabled.',409);
  function recheck(){
    current();
    if(!isDeepStrictEqual(moonSet(store,p,id,version),set))changed();
  }
  for(const {versionId:id,size,sha256} of set.sources)await libraryFiles.verify({id,size,sha256});
  recheck();
  return layoutExporter.moon({p,key:id,response,plan:set.plan,recheck});
}
