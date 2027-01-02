import {decisions,stages} from '../register/takes.mjs';
import {required,choice,StudioError} from '../studio-fields.mjs';
import {inspectAssembly} from './plan.mjs';
import {collectedTakes,collectedOrder,linkCollectedClip} from './clip-source.mjs';
import {projectVideos} from './footage.mjs';
import {alternatives,combineShots} from './combine.mjs';
import {draftDiscussion} from './draft-review.mjs';
import {differences} from './differences.mjs';
import {listDrafts,readDraft,recordDraft,startingEdit} from './drafts.mjs';
import {footageBins} from './bins.mjs';

const expired=()=>new StudioError('These shots changed. Check the saved cut before starting another.',409);
const requestId=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;

export function assemblyStore(db,write,{project,library,limits,formats,create,clips,insertClip}){
  function view(projectId){
    project(projectId);
    const files=db.prepare(`SELECT v.id,v.asset_id,v.label,v.size,a.title
      FROM project_library_version p JOIN library_version v ON v.id=p.version_id
      JOIN library_asset a ON a.id=v.asset_id WHERE p.project_id=? AND v.preview IN ('video/mp4','video/webm')
      ORDER BY p.created_at DESC,p.rowid DESC`).all(projectId);
    return {limits,files};
  }

  async function verifyShots(projectId,input,checkFootage,current){
    let shots;
    try{shots=JSON.parse(input.shots);}catch{throw new StudioError('Review the shots before saving.');}
    const index=model=>new Map(model.files.map(file=>[file.id,file]));
    const files=index(view(projectId)),plan=inspectAssembly(shots,files,limits);
    if(plan.error)throw new StudioError(plan.error);
    const takes=collectedTakes(db,projectId,shots);
    const verified=[];
    for(const [id,end] of plan.ends){
      current();
      const file=library.version(files.get(id).asset_id,id);
      await checkFootage(file,end,true);
      verified.push(file);
    }
    function confirm(){
      current();
      const model=view(projectId),pinned=index(model);
      for(const file of verified){
        if(pinned.get(file.id)?.asset_id!==file.asset_id||library.version(file.asset_id,file.id).sha256!==file.sha256)
          throw new StudioError('A source is no longer pinned. Review your shots before saving.',409);
      }
      return model;
    }
    return {shots,confirm,takes};
  }

  // The selection is a draft in the new tab. Recheck the current pins
  // and media again when the creator chooses to save a cut.
  async function draft(projectId,input,checkFootage,current){
    const {shots,confirm,takes}=await verifyShots(projectId,input,checkFootage,current);
    return prepared(confirm(),shots,takes);
  }
  function prepared(model,shots,takes){
    const labels=Object.fromEntries(takes.flatMap((t,i)=>{
      if(!t)return [];
      const kind=stages[t.stage];
      const choice=t.revision?'Decision '+t.revision+' · '+decisions[t.decision]:'Unreviewed';
      const label=t.slate+' · '+kind+' · '+choice+(t.latest>t.revision?' · Newer review available':'');
      return [[shots[i].slice(3).join('/'),{label,start:t.start,end:t.end}]];
    }));
    return {...model,draft:shots,labels,first:shots[0][0]};
  }

  async function saveDraft(p,input,checkFootage,current){
    const {request,title,format}=cutFields(input);
    if(typeof input.parent!=='string'||input.parent!==''&&!requestId.test(input.parent))throw expired();
    const {shots,confirm}=await verifyShots(p,input,checkFootage,current);
    return write(()=>{
      confirm();
      let origin;
      if(input.origin!==undefined){
        if(!input.parent||typeof input.origin!=='string')throw expired();
        const [other,...keys]=input.origin.split('.');
        if(!keys.length||keys.length>limits.maxClips+1||!requestId.test(other))throw expired();
        const base=compare(p,input.parent+'.'+other,null,null,keys);
        origin={other,use:base.combined.use,initial:base.draft};
      }
      return recordDraft(db,p,request,input.parent||null,title,format,shots,origin);
    });
  }
  function history(p,before,against=null){
    project(p);
    const history=listDrafts(db,p,before);
    if(against!==null){
      if(!requestId.test(against))throw new StudioError('Choose the first draft.');
      const {id,title,number}=readDraft(db,p,against);
      history.held={id,title,number};
    }
    return {history};
  }
  function reopenStart(p,id){
    const {parent,other,use,initial}=startingEdit(db,p,id);
    const model=compare(p,parent+'.'+other,null,null,use.map(item=>item.key));
    if(JSON.stringify(model.draft)!==JSON.stringify(initial)||JSON.stringify(model.combined.use)!==JSON.stringify(use))
      throw new StudioError('The original combination could not be matched. Your saved draft is unchanged.',409);
    return model;
  }
  function compare(p,pair,at=null,token=null,take=[]){
    const ids=typeof pair==='string'?pair.split('.'):[];
    if(ids.length!==2||ids[0]===ids[1])throw new StudioError('Choose two different drafts.');
    const drafts=ids.map(id=>resume(p,id));
    const changes=differences(drafts[0].draft,drafts[1].draft);
    const [a,b]=drafts;
    const choices=alternatives(a.draft,b.draft,changes);
    if(take.length){
      if(at!==null||token!==null)throw new StudioError('Open the comparison before combining shots.');
      const {shots,use}=combineShots(a.draft,b.draft,choices,take);
      const plan=inspectAssembly(shots,new Map(a.files.map(file=>[file.id,file])),limits);
      if(plan.error)throw new StudioError(plan.error);
      return {...prepared({files:a.files,limits},shots,collectedTakes(db,p,shots)),
        saved:{...a.saved,title:'Draft '+a.saved.number+' + '+b.saved.number},
        combined:{pair,other:b.saved.number,use,origin:[b.saved.id,...use.map(item=>item.key)].join('.')}};
    }
    const sides=drafts.map(({saved,draft,files,labels})=>{
      const index=new Map(files.map(f=>[f.id,f]));
      const shots=draft.map(([version_id,start_ms,end_ms,...take])=>{
        const file=index.get(version_id),entry=take.length&&labels[take.join('/')];
        const title=file.title+' · '+file.label+(entry?' · '+entry.label:'');
        return {version_id,asset_id:file.asset_id,start_ms,end_ms,title};
      });
      return {...saved,shots};
    });
    const comparison={sides,changes,choices};
    draftDiscussion(db,p,pair,comparison,at,token,project(p).media==='game');
    return {comparison};
  }
  function resume(p,id){
    project(p);
    if(typeof id!=='string'||!requestId.test(id))throw new StudioError('Choose a saved draft.');
    const {shots:json,...saved}=readDraft(db,p,id);
    const shots=JSON.parse(json),model=view(p);
    const plan=inspectAssembly(shots,new Map(model.files.map(file=>[file.id,file])),limits);
    if(plan.error)throw new StudioError(plan.error+' The draft is still saved.',409);
    return {...prepared(model,shots,collectedTakes(db,p,shots)),saved};
  }
  function cutFields(input){
    const {request}=input;
    if(typeof request!=='string'||!requestId.test(request))throw expired();
    const title=required(input.title,'Cut title',100),format=choice(input.format,formats,'cut format');
    if(!title.isWellFormed()||/[\p{Cc}\u2028\u2029]/u.test(title))throw new StudioError('Give this cut a one-line title.');
    return {request,title,format};
  }
  async function assemble(projectId,input,checkFootage,current){
    const {request,title,format}=cutFields(input);
    const {shots,confirm,takes}=await verifyShots(projectId,input,checkFootage,current);
    return write(()=>{
      confirm();
      // A retried response cannot create a second cut or silently replace
      // footage that the creator has since changed in the timeline.
      const saved=db.prepare('SELECT project_id,title,format FROM content_cut WHERE id=?').get(request);
      if(saved){
        if(saved.project_id!==projectId||saved.title!==title||saved.format!==format)throw expired();
        const stored=collectedOrder(db,request,clips(request));
        if(JSON.stringify(shots)!==JSON.stringify(stored))throw expired();
        return request;
      }
      create(projectId,{title,format},request);
      for(const [i,[versionId,start,end]] of shots.entries()){
        const clip=insertClip(request,versionId,i+1,start,end);
        if(takes[i])linkCollectedClip(db,request,clip,shots[i],takes[i]);
      }
      return request;
    });
  }
  // Container duration may include a few extra samples of AAC. Measure
  // the picture independently so Whole clip never extends the out point.
  async function measure(projectId,id,checkFootage,current){
    const pinned=db.prepare(`SELECT v.asset_id FROM project_library_version p JOIN library_version v ON v.id=p.version_id
      WHERE p.project_id=? AND v.id=? AND v.preview IN ('video/mp4','video/webm')`);
    const asset=pinned.get(projectId,id);
    if(!asset)throw new StudioError('Pin this video in the project to use it.',409);
    const file=library.version(asset.asset_id,id);
    if(file.size>limits.maxSourceBytes)throw new StudioError('Choose a pinned source up to 512 MiB.',409);
    const report=await checkFootage(file,0,true);
    current();
    if(!pinned.get(projectId,id))throw new StudioError('Pin the original video again.',409);
    const video=report?.streams.find(v=>v.type==='video');
    const duration=Math.min(3600000,Math.round((video?.durationSeconds??report?.durationSeconds)*1000));
    if(!video||!Number.isInteger(duration)||duration<100)throw new StudioError('Choose a picture at least 0.1 seconds long.',409);
    const [n,d]=(video.frameRate??'').split('/').map(Number);
    const fps=n/d;
    return {duration,...(fps>0&&fps<=240&&{fps:+fps.toFixed(3)})};
  }
  return {view,assemble,measure,draft,saveDraft,history,resume,compare,reopenStart,bins:footageBins(db,write,project),limits:{...limits},footage(p){project(p);return projectVideos(db,p)}};
}
