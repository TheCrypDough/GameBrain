import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {clipPlan} from '../manuscript/reel-clip.mjs';

export const openingLimit=4320;
const invalid=()=>{throw new StudioError('Select a pinned picture for every part of the opening. Check each source frame and sound choice.');};
const stale=()=>{throw new StudioError('The approval, timing or pinned footage changed. Reopen this frame and review the cut again.',409);};
const exact=(item,keys)=>item&&typeof item==='object'&&!Array.isArray(item)&&
  Object.keys(item).length===keys.length&&keys.every(k=>Object.hasOwn(item,k));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Director supplies timing only. A selected still or clip belongs to this
// GameBrain project. The saved revision holds private version IDs so a cut
// can be reopened without a second writer or an editable timeline in Director.
export function createDirectorMovies(db,write,cues,library,images,insertRevision){
  const versions=db.prepare(`SELECT r.id,r.label,
      json_extract(w.build,'$.playableFilm.directorCut') AS edit,
      json_extract(w.build,'$.playableFilm.storyReview') AS stamp
    FROM revision r JOIN revision_web_build w ON r.id=w.revision_id
    WHERE r.project_id=? AND json_extract(w.build,'$.playableFilm.directorCut.cue')=?
    ORDER BY r.rowid DESC`);
  const previous=db.prepare(`SELECT r.id FROM revision r JOIN revision_web_build w ON r.id=w.revision_id
    WHERE r.project_id=? AND json_extract(w.build,'$.playableFilm.storyReview')=?`);
  const used=db.prepare('SELECT 1 FROM revision WHERE project_id=? AND label=?');
  function media(p){
    const clips=library.videoSources(p).map(({version_id:id,asset_id:assetId,title,label})=>({id,assetId,title,label,video:true}));
    const art=images(p).map(({id,assetId,title,label})=>({id,assetId,title,label,video:false}));
    return [...clips,...art];
  }
  function prepare(p,id,input){
    const link=cues.open(p,id);
    const {frame,index,source,take,review}=link;
    if(!link.current)stale();
    if(frame>=openingLimit)throw new StudioError('Choose a frame within the first three minutes.',409);
    if(!exact(input,['mode','choices'])||!['one','shots'].includes(input.mode)||!Array.isArray(input.choices))invalid();
    const {mode,choices}=input;
    const placements=source.shots.slice(0,index+1).map(({placement,shot,start,end})=>({
      placement,shot,start,end:Math.min(end,frame+1)
    }));
    const windows=mode==='one'?[{placement:null,start:0,end:frame+1}]:placements;
    if(choices.length!==windows.length)invalid();
    const pins=images(p),assets=new Map(),selected=[];
    const shots=windows.map(({placement,start,end},i)=>{
      const choice=choices[i];
      if(!exact(choice,['placement','picture'])||choice.placement!==placement)invalid();
      const picture=choice.picture;
      if(exact(picture,['clip','from','sound'])){
        const clip=clipPlan(picture,p,library);
        assets.set(clip.id,clip);
        selected.push({placement,picture:{clip:clip.id,from:clip.from,sound:clip.sound}});
        return {start,end,clip};
      }
      if(mode==='one'||typeof picture!=='string')invalid();
      const still=pins.find(x=>x.id===picture);
      if(!still)stale();
      const {id,sha256,size}=still;
      assets.set(id,{id,sha256,size});
      selected.push({placement,picture:id});
      return {start,end,image:{id,sha256}};
    });
    const plan={version:1,format:source.seq.format==='9:16'?'portrait':'landscape',fps:24,frames:frame+1,shots};
    const stamp=hash(['director.movie/1',id,take.id,review,source.seq.revision,source.sha256,placements,mode,plan]);
    const edit={cue:id,mode,choices:selected};
    return {take,edit,frame,job:{source:'director',stamp,plan},assets:[...assets.values()],
      existing:previous.get(p,stamp)?.id};
  }
  function reopen(p,id,row){
    const {mode,choices}=JSON.parse(row.edit);
    const selection={mode,choices};
    try{
      if(prepare(p,id,selection).job.stamp===row.stamp)return selection;
    }catch(error){
      if(!(error instanceof StudioError))throw error;
    }
  }
  function history(p,id){
    return versions.all(p,id).map(row=>({id:row.id,label:row.label,selection:reopen(p,id,row)}));
  }
  function desk(p,revision,subject,stamp){
    const id=subject.slice('director.'.length);
    const row=versions.all(p,id).find(v=>v.id===revision&&v.stamp===stamp);
    if(!row)return;
    const {frame,take,current}=cues.open(p,id);
    const changed=!current?'take':!reopen(p,id,row)?'film':undefined;
    return {path:'/story-lab/'+id+'/director-cue#movie',version:take.version,frame,changed};
  }
  function save(p,id,input,stamp,build){
    return write(()=>{
      const {job,take,edit,frame,existing}=prepare(p,id,input);
      if(job.stamp!==stamp||existing)stale();
      const name='Director cut · '+take.scene.title.slice(0,42).toWellFormed()+' · F'+frame;
      let label=name,n=1;
      while(used.get(p,label))label=name+' ('+(++n)+')';
      const playableFilm={...build.playableFilm,sourceRenders:[],storyReview:stamp,
        studioSource:'director.'+id,directorCut:edit};
      return insertRevision(p,{label,destination:'browser',
        notes:'Director opening through frame '+frame+' · Take '+take.version+'. Watch, skip and try both choices.'},
        null,null,{...build,playableFilm});
    });
  }
  return {prepare,media,history,desk,save};
}
